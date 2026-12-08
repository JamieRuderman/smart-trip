/**
 * Durable Object that owns ONE Live Activity's lifecycle on Cloudflare — the
 * native replacement for the Vercel poll-cron, giving **exact-time** transitions
 * instead of up-to-2-min latency.
 *
 * It wakes via the DO Alarms API precisely at the (live, delay-adjusted)
 * departure instant (the departing→arriving flip) and arrival instant (the
 * end/dismissal), and re-checks the feed every `POLL_MS` in between so a
 * newly-appearing delay still lands. All the matching/decision/content logic is
 * pure code shared from `shared/` and `src/lib` — only the APNs transport is
 * Workers-native (`../lib/apns`).
 *
 * The per-tick decision (`planTick`) is a PURE function (no storage/network), so
 * it's unit-tested directly; the class is a thin shell that does the storage I/O
 * and APNs send around it.
 *
 * One DO instance per activity id (`idFromName(reg.id)`), so its storage holds
 * exactly that activity's registration, token, last-sent state, and cached
 * provider JWT — no shared Redis needed.
 */
import {
  ARRIVED_DROP_GRACE_MS,
  computeLiveTripStatus,
  decidePushAction,
  alarmBelievedFireAt,
  liveExitAlarmFireAt,
  liveLeaveAlarmFireAt,
  planAlarmMove,
  vehicleShortOfDestinationForReg,
  type AlarmPushed,
  type FeedTripUpdate,
  type FeedVehiclePositions,
  type LiveTripStatus,
} from "../../../../shared/liveActivityStatus.js";
import {
  buildContentState,
  encodeContentState,
} from "../../../../src/lib/liveActivityContent.js";
import type {
  AlarmRegistration,
  LiveActivityRegistration,
} from "../../../../src/lib/liveActivityPushTypes.js";
import {
  alternateApnsHost,
  buildAlarmMovePayload,
  buildLiveActivityPayload,
  readApnsConfig,
  sendBackgroundPush,
  sendLiveActivityPush,
  signApnsJwt,
  type ApnsConfig,
  type ApnsEnv,
  type ApnsSendResult,
} from "../lib/apns.js";
import {
  getTripUpdates,
  getVehiclePositions,
  type GtfsRtEnv,
} from "../../../web/src/lib/gtfsrt.js";

/** Env visible to the DO (Worker bindings): APNs creds + the native 511/KV feed. */
export interface DoEnv extends ApnsEnv, GtfsRtEnv {}

export interface LastSent {
  delayMinutes: number;
  phase: "pre-departure" | "en-route";
  isEnded: boolean;
  isCanceled: boolean;
  /** Optional: records persisted before stop-skip tracking lack it. */
  isStopSkipped?: boolean;
  /** Arrival instant the widget is currently counting down to (the last value we
   *  pushed). The `end` dismisses to THIS, not the latest feed arrival, so iOS
   *  removes the activity exactly when the on-screen countdown reaches 0:00. */
  arrivalEpochMs: number;
  /** Whether the leave alarm was still pending (ahead of `now`) at the last
   *  push. Tracked so the pending→fired transition forces one update — flipping
   *  the surface "Leave in" → "Departs in" and refreshing staleness — even when
   *  delay/phase are otherwise unchanged. Optional: older persisted records lack
   *  it (treated as not pending, same as a run with no reminder). */
  alarmPending?: boolean;
}

/** Feed re-check cadence BETWEEN the exact boundaries. A Durable Object has one
 *  alarm slot, so each scheduled alarm wakes for whichever independent concern
 *  is next: the boundary timer or this feed-refresh timer. */
export const POLL_MS = 90_000;
/** In the final approach to arrival, poll faster so a late-surfacing delay flips
 *  the countdown to "delayed" BEFORE it bottoms out at 0:00. SMART's real platform
 *  arrival can run ~1 min past the scheduled time, and 511 only reflects that in
 *  the last minute or two — at the 90s cadence the correction lands right as the
 *  countdown hits 0:00. Reads are edge-cache-backed (shared with the public feed),
 *  so the extra ticks add ~no upstream load. */
export const ENDGAME_WINDOW_MS = 3 * 60_000;
export const ENDGAME_POLL_MS = 25_000;
/** Reuse a signed provider JWT this long — APNs throttles provider-token churn
 *  (TooManyProviderTokenUpdates) and rejects tokens older than 1h. */
const JWT_TTL_MS = 40 * 60_000;

/**
 * Next wake: the nearer of the upcoming boundary (departure, then arrival) and
 * a poll tick. These are conceptually separate timers, but the DO Alarms API
 * only stores one timestamp, so the persisted alarm is the one that happens
 * first. Callers pass the LIVE/displayed instants when known, so a slipped
 * departure or arrival still transitions on time. The poll cadence tightens to
 * `ENDGAME_POLL_MS` within `ENDGAME_WINDOW_MS` of arrival (final-approach delays).
 */
export function nextWake(
  departureEpochMs: number,
  arrivalEpochMs: number,
  now: number,
  /** Leave-alarm instant (epoch ms), when a reminder is armed. Before departure
   *  we wake exactly at it so the surface flips "Leave in" → "Departs in" (and
   *  refreshes its staleness target) on time while the phone is locked, rather
   *  than dimming until the next poll. */
  reminderEpochMs: number | null = null,
  /** Instant a SCHEDULED activity is due to appear (iOS 26 future-start), when
   *  the client registered ahead of time. */
  activityStartEpochMs: number | null = null,
): number {
  // Nothing to push to before the activity exists — no activity, no APNs token.
  // Sleep straight through to its start instant instead of polling the feed for
  // the (possibly hours) in between.
  if (activityStartEpochMs != null && now < activityStartEpochMs) {
    return activityStartEpochMs;
  }
  if (now < departureEpochMs) {
    const next = Math.min(departureEpochMs, now + POLL_MS);
    return reminderEpochMs != null && reminderEpochMs > now
      ? Math.min(next, reminderEpochMs)
      : next;
  }
  if (now < arrivalEpochMs) {
    const poll =
      arrivalEpochMs - now <= ENDGAME_WINDOW_MS ? ENDGAME_POLL_MS : POLL_MS;
    return Math.min(arrivalEpochMs, now + poll);
  }
  return now + POLL_MS;
}

/**
 * The wake that keeps one of the rider's alarms current: in the minutes before
 * it is due the feed is re-read at the endgame cadence, so a delay that surfaces
 * late still moves the alarm before it rings. Null outside that window.
 */
export function alarmWake(
  alarm: AlarmRegistration | undefined,
  pushed: AlarmPushed | null,
  now: number,
): number | null {
  const fireAt = alarmBelievedFireAt(alarm, pushed);
  if (fireAt == null || fireAt <= now || fireAt - now > ENDGAME_WINDOW_MS) return null;
  return now + ENDGAME_POLL_MS;
}

/** Storage keys of the last move pushed for each alarm. */
const EXIT_ALARM_PUSHED = "exitAlarmPushed";
const LEAVE_ALARM_PUSHED = "leaveAlarmPushed";

export interface TickInput {
  reg: LiveActivityRegistration;
  token: string | null;
  lastSent: LastSent | null;
  /** Normalized feed, or null when the fetch failed. Past the displayed arrival
   *  grace, null is treated as terminal so the activity can't stick at 0:00. */
  updates: FeedTripUpdate[] | null;
  now: number;
  /** Fresh vehicle-position evidence the train is still short of the rider's
   *  destination (see vehicleShortOfDestinationForReg). Vetoes the terminal
   *  fallbacks — a delayed run whose trip-updates prediction dropped must not
   *  have its lock-screen activity dismissed mid-ride. */
  vehicleShortOfDestination?: boolean;
}

export interface TickPlan {
  /** A push to send, or null when nothing changed / can't push. */
  push: { event: "update" | "end"; payload: Record<string, unknown> } | null;
  /** lastSent to persist AFTER a successful non-end push (null = leave as-is). */
  lastSent: LastSent | null;
  /** Tear down after this tick (ended, or arrived with no token to dismiss). */
  stop: boolean;
  /** Absolute epoch ms to wake next (ignored when `stop`). */
  nextAlarm: number;
  /** The live status derived this tick — alarm-log diagnostics only (not control
   *  flow); null when the run is unlocatable and still pre-arrival. */
  status: LiveTripStatus | null;
}

/**
 * Decide what to do for one tick — PURE (no I/O). Derives the live status, picks
 * the push (flip / delay update / end) via the shared `decidePushAction`, and
 * schedules the next wake against the LIVE instants so transitions stay exact
 * under delay. The DO shell sends `push` and persists `lastSent`/`stop` based on
 * the actual APNs outcome.
 */
export function planTick(input: TickInput): TickPlan {
  const {
    reg,
    token,
    lastSent,
    updates,
    now,
    vehicleShortOfDestination = false,
  } = input;
  const fallbackDelayMs = Math.max(0, lastSent?.delayMinutes ?? 0) * 60_000;
  const fallbackDepartureEpochMs =
    reg.boardingEpochMs ?? reg.departureEpochMs + fallbackDelayMs;
  const displayedArrivalEpochMs = lastSent?.arrivalEpochMs ?? reg.arrivalEpochMs;
  const reminderLeadMs =
    reg.reminderLeadMinutes != null ? reg.reminderLeadMinutes * 60_000 : null;
  const liveStatus = updates
    ? computeLiveTripStatus({ reg, updates, now, vehicleShortOfDestination })
    : !vehicleShortOfDestination &&
        now >= displayedArrivalEpochMs + ARRIVED_DROP_GRACE_MS
      ? {
          departureEpochMs: fallbackDepartureEpochMs,
          arrivalEpochMs: displayedArrivalEpochMs,
          delayMinutes: Math.max(0, lastSent?.delayMinutes ?? 0),
          isCanceled: lastSent?.isCanceled ?? false,
          isStopSkipped: lastSent?.isStopSkipped ?? false,
          isEnded: true,
        }
      : null;
  // The SF ferry has no live data, so until it leaves the train's delay would
  // mislabel its countdown. Mirrored by LiveActivitySync in the app.
  const status =
    liveStatus && reg.boardingEpochMs != null
      ? {
          ...liveStatus,
          departureEpochMs: reg.boardingEpochMs,
          delayMinutes: now < reg.boardingEpochMs ? 0 : liveStatus.delayMinutes,
        }
      : liveStatus;

  // The leave-alarm instant tracks the LIVE departure (delay-adjusted), so it
  // matches the in-app "Leave in" countdown; null when no reminder is armed.
  const scheduleDepartureEpochMs = status?.departureEpochMs ?? fallbackDepartureEpochMs;
  const reminderEpochMs =
    reminderLeadMs != null ? scheduleDepartureEpochMs - reminderLeadMs : null;

  // Schedule against live instants when the feed is available, else the last
  // displayed targets we pushed (falling back to the registration's schedule).
  const nextAlarm = nextWake(
    scheduleDepartureEpochMs,
    status?.arrivalEpochMs ?? displayedArrivalEpochMs,
    now,
    reminderEpochMs,
  );

  if (!status) return { push: null, lastSent: null, stop: false, nextAlarm, status };

  const alarmPending = reminderEpochMs != null && now < reminderEpochMs;
  const { action: baseAction, phase } = decidePushAction({ status, lastSent, now });
  // The pending→fired alarm transition is its own reason to push even when the
  // shared decision sees no delay/phase change — without it the surface would
  // stay marked stale on its spent "Leave in" countdown until the next change.
  const alarmChanged = (lastSent?.alarmPending ?? false) !== alarmPending;
  const action =
    baseAction === "none" && alarmChanged && !status.isEnded ? "update" : baseAction;
  if (action === "none") return { push: null, lastSent: null, stop: false, nextAlarm, status };

  // If the feed says the train arrived a few seconds before the arrival time we
  // last pushed to the widget, wait until the visible countdown reaches 0:00.
  // Sending an ActivityKit `end` with a future dismissal-date can leave iOS in a
  // frozen terminal render; ending at the displayed boundary removes it cleanly.
  const arrivalForView =
    action === "end" ? displayedArrivalEpochMs : status.arrivalEpochMs;
  if (action === "end" && now < arrivalForView) {
    return { push: null, lastSent: null, stop: false, nextAlarm: arrivalForView, status };
  }

  if (!token) {
    // Can't push: if it has ended there's nothing to dismiss → stop; else wait
    // for the token (the /token route reschedules us when it arrives).
    return { push: null, lastSent: null, stop: action === "end", nextAlarm, status };
  }

  // On `end`, dismiss to the arrival the widget is DISPLAYING (last pushed), so
  // iOS removes the activity exactly when the on-screen countdown hits 0:00 —
  // not a few seconds early when the live feed arrival has jittered ahead of
  // what the user last saw. iOS holds the (frozen) activity until this instant.
  const content = buildContentState({
    departureEpochMs: status.departureEpochMs,
    arrivalEpochMs: arrivalForView,
    delayMinutes: status.delayMinutes,
    nextStop: null,
    remainingStops: null,
    isCanceled: status.isCanceled,
    isStopSkipped: status.isStopSkipped,
    isEnded: action === "end",
    reminderSet: reminderEpochMs != null,
    reminderEpochMs,
    now,
  });
  const payload = buildLiveActivityPayload({
    event: action,
    contentState: encodeContentState(content),
    timestampSeconds: Math.floor(now / 1000),
    staleEpochMs: content.staleAfterEpochMs,
    dismissEpochMs: action === "end" ? arrivalForView : undefined,
  });

  if (action === "end") {
    return { push: { event: "end", payload }, lastSent: null, stop: true, nextAlarm, status };
  }
  return {
    push: { event: "update", payload },
    lastSent: {
      delayMinutes: status.delayMinutes,
      phase,
      isEnded: false,
      isCanceled: status.isCanceled,
      isStopSkipped: status.isStopSkipped,
      arrivalEpochMs: status.arrivalEpochMs,
      alarmPending,
    },
    stop: false,
    nextAlarm,
    status,
  };
}

/** Minimal structural types for the DO runtime APIs we use, so this compiles
 *  without pulling in @cloudflare/workers-types. */
interface DurableObjectStorage {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<boolean>;
  deleteAll(): Promise<void>;
  getAlarm(): Promise<number | null>;
  setAlarm(scheduledTime: number): Promise<void>;
  deleteAlarm(): Promise<void>;
}
interface DurableObjectState {
  storage: DurableObjectStorage;
}

export class TripActivityDO {
  private state: DurableObjectState;
  private env: DoEnv;

  constructor(state: DurableObjectState, env: DoEnv) {
    this.state = state;
    this.env = env;
  }

  /** Internal control surface, called by the front Worker via a DO stub. */
  async fetch(req: Request): Promise<Response> {
    const { pathname } = new URL(req.url);
    switch (pathname) {
      case "/register": {
        const reg = (await req.json()) as LiveActivityRegistration;
        await this.state.storage.put("reg", reg);
        await this.ensureScheduled(reg);
        return Response.json({ ok: true });
      }
      case "/token": {
        const { token } = (await req.json()) as { token: string };
        await this.state.storage.put("token", token);
        const reg = await this.state.storage.get<LiveActivityRegistration>("reg");
        if (reg) await this.ensureScheduled(reg);
        return Response.json({ ok: true });
      }
      case "/deregister": {
        await this.stop();
        return Response.json({ ok: true });
      }
      default:
        return new Response("Not found", { status: 404 });
    }
  }

  /** Ensure an alarm is pending no later than the next scheduled-time wake. */
  private async ensureScheduled(reg: LiveActivityRegistration): Promise<void> {
    const departureEpochMs = reg.boardingEpochMs ?? reg.departureEpochMs;
    const reminderEpochMs =
      reg.reminderLeadMinutes != null
        ? departureEpochMs - reg.reminderLeadMinutes * 60_000
        : null;
    const next = nextWake(
      departureEpochMs,
      reg.arrivalEpochMs,
      Date.now(),
      reminderEpochMs,
      reg.activityStartEpochMs ?? null,
    );
    const current = await this.state.storage.getAlarm();
    if (current == null || current > next) await this.state.storage.setAlarm(next);
  }

  /** The alarm tick: plan (pure), send any push, persist, reschedule. */
  async alarm(): Promise<void> {
    const reg = await this.state.storage.get<LiveActivityRegistration>("reg");
    if (!reg) return; // deregistered between scheduling and firing
    const config = readApnsConfig(this.env);
    if (!config) {
      console.warn(`[la] ${reg.id} alarm fired but APNs is not configured`);
      return; // unconfigured → no-op (and no reschedule spin)
    }

    // Registered ahead of a SCHEDULED activity (iOS 26 future-start): no
    // activity exists yet, so iOS has minted no token and there is nothing to
    // push to. Skip the feed fetches entirely and sleep to its start instant —
    // otherwise a trip pinned six hours out burns a 511 poll every 90s for
    // hours before the activity even appears.
    if (reg.activityStartEpochMs != null && Date.now() < reg.activityStartEpochMs) {
      await this.state.storage.setAlarm(reg.activityStartEpochMs);
      return;
    }

    try {
      const now = Date.now();
      const [token, lastSent, updates, vehiclePositions] = await Promise.all([
        this.state.storage.get<string>("token"),
        this.state.storage.get<LastSent>("lastSent"),
        this.fetchUpdates(),
        this.fetchVehiclePositions(),
      ]);
      const alarmWakes = [
        await this.moveAlarm(
          config,
          reg.id,
          LEAVE_ALARM_PUSHED,
          reg.leaveAlarm,
          updates && liveLeaveAlarmFireAt(reg, updates),
          now,
        ),
        await this.moveAlarm(
          config,
          reg.id,
          EXIT_ALARM_PUSHED,
          reg.exitAlarm,
          updates && liveExitAlarmFireAt(reg, updates),
          now,
        ),
      ];

      const plan = planTick({
        reg,
        token: token ?? null,
        lastSent: lastSent ?? null,
        updates,
        now,
        vehicleShortOfDestination: vehicleShortOfDestinationForReg(
          vehiclePositions,
          reg,
          now,
        ),
      });

      const s = plan.status;
      const diag = s
        ? ` delay=${s.delayMinutes}m arrIn=${Math.round((s.arrivalEpochMs - now) / 1000)}s ended=${s.isEnded}`
        : " status=none";
      console.log(
        `[la] ${reg.id} tick action=${plan.push?.event ?? "none"} stop=${plan.stop} hasToken=${!!token}${diag}`,
      );

      if (plan.push && token) {
        const outcome = await this.push(config, token, plan.push.payload);
        console.log(`[la] ${reg.id} push ${plan.push.event} -> ${outcome}`);
        if (outcome === "dead-token") return void (await this.stop());
        if (outcome === "ok") {
          if (plan.stop) return void (await this.stop());
          if (plan.lastSent) await this.state.storage.put("lastSent", plan.lastSent);
        }
        // "retry" → fall through to reschedule; lastSent unchanged.
      } else if (plan.stop) {
        return void (await this.stop());
      }

      await this.state.storage.setAlarm(
        Math.min(plan.nextAlarm, ...alarmWakes.filter((wake) => wake != null)),
      );
    } catch {
      // Never let a transient feed/APNs error permanently stall the loop. (DO
      // alarms auto-retry on throw, but reschedule a poll so the cadence holds.)
      await this.state.storage.setAlarm(Date.now() + POLL_MS);
    }
  }

  /** Normalized trip-updates read IN-PROCESS via the native 511 + edge cache
   *  path (no Vercel round-trip); null on failure (retry next alarm, with a
   *  terminal fallback in `planTick`). The edge Cache API means the DO and the
   *  /api/gtfsrt/tripupdates route share one 511 poll budget. */
  private async fetchUpdates(): Promise<FeedTripUpdate[] | null> {
    try {
      const { updates } = await getTripUpdates(this.env);
      return updates;
    } catch {
      return null;
    }
  }

  /** Normalized vehicle positions (same in-process edge-cache path); null on
   *  failure — the veto simply doesn't apply, and the time-based rules hold. */
  private async fetchVehiclePositions(): Promise<FeedVehiclePositions | null> {
    try {
      return await getVehiclePositions(this.env);
    } catch {
      return null;
    }
  }

  /** Push `alarm`'s new fire time to the phone when the feed has moved it, and
   *  return the wake that keeps it current (see {@link alarmWake}). `pushedKey`
   *  stores the last move the phone was sent for this alarm. */
  private async moveAlarm(
    config: ApnsConfig,
    regId: string,
    pushedKey: string,
    alarm: AlarmRegistration | undefined,
    liveFireAt: number | null,
    now: number,
  ): Promise<number | null> {
    if (!alarm) return null;
    let pushed = (await this.state.storage.get<AlarmPushed>(pushedKey)) ?? null;
    const fireAtEpochMs = planAlarmMove({ alarm, liveFireAt, pushed, now });
    if (fireAtEpochMs != null) {
      const { alarmId, deviceToken } = alarm;
      try {
        const outcome = await this.sendToApns(config, (hostConfig, jwt) =>
          sendBackgroundPush({
            config: hostConfig,
            token: deviceToken,
            jwt,
            payload: buildAlarmMovePayload({ alarmId, fireAtEpochMs }),
            collapseId: alarmId,
            expiresEpochMs: fireAtEpochMs,
          }),
        );
        console.log(
          `[la] ${regId} ${pushedKey} -> ${Math.round((fireAtEpochMs - now) / 1000)}s from now: ${outcome}`,
        );
        if (outcome === "ok") {
          pushed = { alarmId, fireAtEpochMs };
          await this.state.storage.put(pushedKey, pushed);
        }
      } catch {
        // Thrown on, this would skip the tick's Live Activity push in alarm()'s catch.
      }
    }
    return alarmWake(alarm, pushed, now);
  }

  /** Send a Live Activity push to the activity's own token. */
  private push(
    config: ApnsConfig,
    token: string,
    payload: Record<string, unknown>,
  ): Promise<"ok" | "dead-token" | "retry"> {
    return this.sendToApns(config, (hostConfig, jwt) =>
      sendLiveActivityPush({ config: hostConfig, token, jwt, payload }),
    );
  }

  /** Send a push, trying the configured gateway then the other on
   *  BadDeviceToken (sandbox vs production; the provider JWT is valid for both). */
  private async sendToApns(
    config: ApnsConfig,
    send: (hostConfig: ApnsConfig, jwt: string) => Promise<ApnsSendResult>,
  ): Promise<"ok" | "dead-token" | "retry"> {
    const jwt = await this.providerJwt(config);
    let result: ApnsSendResult | undefined;
    for (const host of [config.host, alternateApnsHost(config.host)]) {
      result = await send({ ...config, host }, jwt);
      console.log(`[la] apns ${host} -> ${result.status} ${result.reason ?? ""}`);
      if (result.status < 400 || result.reason !== "BadDeviceToken") break;
    }
    if (!result) return "retry";
    if (result.status === 410 || result.reason === "BadDeviceToken") return "dead-token";
    if (result.status >= 400) {
      // A bad cached JWT fails every push the same way — drop it so the next
      // tick signs fresh (expired = routine; invalid = creds were just fixed).
      if (result.reason === "ExpiredProviderToken" || result.reason === "InvalidProviderToken") {
        await this.state.storage.delete("jwt");
      }
      return "retry";
    }
    return "ok";
  }

  /** Cached provider JWT in the DO's own storage (the Redis-cache equivalent). */
  private async providerJwt(config: ApnsConfig): Promise<string> {
    const cached = await this.state.storage.get<{ jwt: string; iatMs: number }>("jwt");
    if (cached && Date.now() - cached.iatMs < JWT_TTL_MS) return cached.jwt;
    const jwt = await signApnsJwt(config, Math.floor(Date.now() / 1000));
    await this.state.storage.put("jwt", { jwt, iatMs: Date.now() });
    return jwt;
  }

  /** Tear down: cancel the alarm and wipe this activity's state. */
  private async stop(): Promise<void> {
    await this.state.storage.deleteAlarm();
    await this.state.storage.deleteAll();
  }
}
