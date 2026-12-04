import ActivityKit
import SwiftUI
import WidgetKit

/**
 * The focused-trip Live Activity. The lock screen and expanded Dynamic Island
 * share one compact body: brand + active clock time, an alarm → walk → train
 * timeline of system-driven progress segments with milestone icons, then the
 * live countdown beside the destination. All content arrives via
 * `GenericAttributes` from the app/server (see TripActivityModel).
 *
 * The headline countdown advances through three stages (see `CountdownStage`):
 * while a leave alarm is armed and still ahead it counts down to the *alarm*
 * ("Leave in"); once that fires it flips to the *departure* ("Departs in"); and
 * once the train leaves it counts down to *arrival*. On the lock screen and
 * expanded island this uses SwiftUI's self-updating
 * `Text(timerInterval:countsDown:)` (see `RelativeCountdown`). Crucially that
 * timer CLAMPS at 0:00 once the target passes — it never counts *up*. A local
 * (non-push) activity gets no re-render at the stage/arrival boundary while the
 * app is backgrounded, and the earlier `.relative` style kept ticking *upward*
 * past the target there, so the lock screen / expanded island showed an
 * ever-growing "2 min, 30 sec" of elapsed time instead of holding at zero. The
 * compact island pairs the same clamping timer with the current leg's glyph
 * (see `CompactLeadingIcon`).
 */
struct TripActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: GenericAttributes.self) { context in
            let model = TripActivityModel(context: context)
            LockScreenView(model: model, isStale: context.isStale)
                .activityBackgroundTint(statusColor(model))
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            let model = TripActivityModel(context: context)
            let accent = statusColor(model)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    BrandHeader(model: model, delayColor: accent)
                        .padding(.leading, 8)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    ActiveEventClock(model: model, style: .island)
                        .padding(.trailing, 8)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    JourneyProgressAndTiming(model: model, accent: accent, style: .island)
                    .padding(.horizontal, 8)
                    .padding(.top, 2)
                }
            } compactLeading: {
                CompactLeadingIcon(model: model, accent: accent)
            } compactTrailing: {
                CompactCountdown(model: model)
            } minimal: {
                // Same current-leg glyph as the compact leading slot — so a trip
                // pushed to the tiny minimal slot (e.g. another app holds the
                // primary island) re-derives its leg on each system re-render
                // instead of showing a frozen glyph.
                CompactLeadingIcon(model: model, accent: accent)
            }
            .keylineTint(accent)
        }
    }
}

enum Brand {
    /// The app's display name (`CFBundleDisplayName`). Shown as the wordmark on
    /// the lock screen and Dynamic Island.
    static let name = "SMART trip"
    /// The app's "My Trip" blue — keep in sync with `--my-trip-background`
    /// (211 75% 48%) in src/index.css.
    static let blue = Color(red: 0.12, green: 0.47, blue: 0.84)
    /// "Running late" gold — mirrors `--smart-gold` (36 69% 54%) in src/index.css.
    static let gold = Color(red: 216.0 / 255.0, green: 146.0 / 255.0, blue: 63.0 / 255.0)
    /// Cancelled red — mirrors `--destructive` (0 84% 60%) in src/index.css.
    static let red = Color(red: 0.937, green: 0.267, blue: 0.267)
}

/// The three stages the headline countdown moves through before arrival.
private enum CountdownStage { case alarm, departure, arrival }

/// The active stage, derived from the widget's OWN clock against the target
/// instants in the payload — NOT the app-pushed `phase` / `alarmPending` flags.
///
/// A local (non-push) activity receives no content update while the app is
/// backgrounded, so keying the stage purely off the pushed flags froze it: once
/// departure passed with the app not foreground to push the flip, the compact
/// timer sat at 0:00 instead of advancing to the destination countdown. The
/// pushed instants remain the source of truth (realtime delay moves them); the
/// clock just picks which one is active, so the stage self-advances on the next
/// system re-render (screen-on, unlock, periodic refresh) with no push needed.
/// `now` is a parameter so previews/tests can pin it.
private func countdownStage(_ model: TripActivityModel, now: Date = Date()) -> CountdownStage {
    if let reminder = model.armedReminderDate, now < reminder {
        return .alarm
    }
    if let departure = model.departureDate, now < departure {
        return .departure
    }
    return .arrival
}

/// The progress-track milestone that opens the leg in progress: the bell while
/// counting down to the leave alarm, the walker once it fires until departure,
/// the train once rolling, then the destination pin once arrived. Derived from
/// `countdownStage` (not `TripLegs`) so the compact glyph never disagrees with
/// the countdown beside it — even with no usable track (missing or inverted
/// departure → arrival) or an armed alarm at/after departure.
private func activeMilestone(_ model: TripActivityModel, now: Date = Date()) -> TripMilestone {
    if isArrived(model, now: now) { return .arrival }
    switch countdownStage(model, now: now) {
    case .alarm: return .alarm
    case .departure: return model.armedReminderDate != nil ? .walking : .train
    case .arrival: return .train
    }
}

/// The instant the active stage's countdown ticks down to.
private func countdownTarget(_ model: TripActivityModel) -> Date? {
    switch countdownStage(model) {
    case .alarm: return model.reminderDate
    case .departure: return model.departureDate
    case .arrival: return model.arrivalDate
    }
}

/// Whether the trip has concluded — the app's pushed `isEnded`, OR the widget's
/// OWN clock has passed arrival. A local (non-push) activity gets no `isEnded`
/// push while the app is backgrounded, so without the clock fallback the surfaces
/// sat on the destination countdown frozen at 0:00 after arrival until a
/// foreground reconcile (or iOS expiry) finally cleared the activity. Deriving it
/// here renders a clean "Arrived" terminal state in the meantime. `now` is a
/// parameter so previews/tests can pin it.
private func isArrived(_ model: TripActivityModel, now: Date = Date()) -> Bool {
    if model.isEnded { return true }
    guard let arrival = model.arrivalDate else { return false }
    return now >= arrival
}

/// Status-driven accent: blue when on time, the brand delay gold when late,
/// red when cancelled. Drives the lock-screen background tint and every Dynamic
/// Island accent so the status colour reads the same on both surfaces. Mirrors
/// the precedence in `deriveStatusText` (cancelled > ended > delayed).
private func statusColor(_ model: TripActivityModel) -> Color {
    if model.isCanceled { return Brand.red }
    if isRunningLate(model) { return Brand.gold }
    return Brand.blue
}

/// Delayed and still under way; a delay stops mattering once cancelled or arrived.
private func isRunningLate(_ model: TripActivityModel) -> Bool {
    model.delayMinutes > 0 && !model.isCanceled && !isArrived(model)
}

/// The SMART brand train icon (front view), drawn as a vector so the widget
/// needs no asset catalog of its own. The path data is copied verbatim from the
/// web app's `TRIP_ICON_PATH` in src/components/icons/TripIcon.tsx — keep the
/// two in lockstep if the artwork ever changes.
private struct TrainIcon: View {
    /// Rendered square size, in points.
    var size: CGFloat
    /// Stroke weight as a fraction of `size`; ~0.083 mirrors the icon's
    /// lucide-style 2/24 stroke ratio on the web.
    var strokeRatio: CGFloat = 0.083

    var body: some View {
        TrainIconShape()
            .stroke(
                style: StrokeStyle(
                    lineWidth: size * strokeRatio,
                    lineCap: .round,
                    lineJoin: .round
                )
            )
            .frame(width: size, height: size)
    }
}

/// Stroked `Shape` form of `TripIconArt.path`, scaled to fit and centered in
/// whatever rect SwiftUI proposes.
private struct TrainIconShape: Shape {
    private static let viewBox: CGFloat = 512
    private static let base = SVGPath.parse(TripIconArt.path)

    func path(in rect: CGRect) -> Path {
        let scale = min(rect.width, rect.height) / Self.viewBox
        let side = Self.viewBox * scale
        let transform = CGAffineTransform(
            translationX: rect.midX - side / 2,
            y: rect.midY - side / 2
        ).scaledBy(x: scale, y: scale)
        return Self.base.applying(transform)
    }
}

private enum TripIconArt {
    /// 512×512 front-view train. Mirror of `TRIP_ICON_PATH` in
    /// src/components/icons/TripIcon.tsx.
    static let path =
        "M185.985 327.015H162.647M326.015 327.015H349.353M162.647 420.368L115.97 490.383M349.353 420.368L396.03 490.383M69.2939 239.496V303.677C69.2939 369.024 120.638 420.368 185.985 420.368H326.015C391.362 420.368 442.706 369.024 442.706 303.677V239.496M69.2939 239.496V210.324C69.2939 160.806 88.9647 113.317 123.979 78.3024C135.618 66.6635 148.635 56.72 162.647 48.6308M69.2939 239.496H162.647M442.706 239.496V210.324C442.706 160.806 423.035 113.317 388.021 78.3024C376.382 66.6635 363.365 56.72 349.353 48.6308M442.706 239.496H349.353M162.647 239.496V48.6308M162.647 239.496H349.353M162.647 48.6308C190.789 32.3844 222.942 23.6174 256 23.6174C289.058 23.6174 321.212 32.3844 349.353 48.6308M349.353 239.496V48.6308"
}

/// Minimal SVG-path parser for the absolute M/L/H/V/C/Z subset the brand icon
/// uses. Purpose-built for `TripIconArt` — not a general-purpose parser.
private enum SVGPath {
    static func parse(_ string: String) -> Path {
        var path = Path()
        var scanner = PathScanner(string)
        var current = CGPoint.zero
        var start = CGPoint.zero

        while let command = scanner.nextCommand() {
            switch command {
            case "M":
                current = scanner.point()
                start = current
                path.move(to: current)
                while scanner.hasNumber {
                    current = scanner.point()
                    path.addLine(to: current)
                }
            case "L":
                while scanner.hasNumber {
                    current = scanner.point()
                    path.addLine(to: current)
                }
            case "H":
                while scanner.hasNumber {
                    current.x = scanner.number()
                    path.addLine(to: current)
                }
            case "V":
                while scanner.hasNumber {
                    current.y = scanner.number()
                    path.addLine(to: current)
                }
            case "C":
                while scanner.hasNumber {
                    let control1 = scanner.point()
                    let control2 = scanner.point()
                    current = scanner.point()
                    path.addCurve(to: current, control1: control1, control2: control2)
                }
            case "Z", "z":
                path.closeSubpath()
                current = start
            default:
                return path
            }
        }
        return path
    }

    /// Character cursor over the path string; reads commands and numbers.
    private struct PathScanner {
        private let chars: [Character]
        private var index = 0

        init(_ string: String) { chars = Array(string) }

        /// True if the next token (past separators) begins a number.
        var hasNumber: Bool {
            var probe = index
            while probe < chars.count, Self.isSeparator(chars[probe]) { probe += 1 }
            guard probe < chars.count else { return false }
            let c = chars[probe]
            return Self.isDigit(c) || c == "." || c == "-" || c == "+"
        }

        mutating func nextCommand() -> Character? {
            skipSeparators()
            guard index < chars.count else { return nil }
            let c = chars[index]
            guard c.isLetter else { return nil }
            index += 1
            return c
        }

        mutating func point() -> CGPoint {
            CGPoint(x: number(), y: number())
        }

        mutating func number() -> CGFloat {
            skipSeparators()
            var token = ""
            if index < chars.count, chars[index] == "-" || chars[index] == "+" {
                token.append(chars[index]); index += 1
            }
            while index < chars.count {
                let c = chars[index]
                if Self.isDigit(c) || c == "." {
                    token.append(c); index += 1
                } else if c == "e" || c == "E" {
                    token.append(c); index += 1
                    if index < chars.count, chars[index] == "-" || chars[index] == "+" {
                        token.append(chars[index]); index += 1
                    }
                } else {
                    break
                }
            }
            return CGFloat(Double(token) ?? 0)
        }

        private mutating func skipSeparators() {
            while index < chars.count, Self.isSeparator(chars[index]) { index += 1 }
        }

        private static func isSeparator(_ c: Character) -> Bool {
            c == " " || c == "," || c == "\n" || c == "\t" || c == "\r"
        }

        private static func isDigit(_ c: Character) -> Bool {
            c >= "0" && c <= "9"
        }
    }
}

/// The Lucide `bell-ring` glyph — a bell with two ring lines at the top —
/// drawn as a vector so the "reminder armed" badge matches the web app's icon
/// exactly. SF Symbols' bells don't carry the ring lines. Stroked like
/// `TrainIcon`; mirror of lucide-react's `BellRing` (keep in lockstep).
struct BellRingIcon: View {
    var size: CGFloat
    var strokeRatio: CGFloat = 0.083

    var body: some View {
        BellRingIconShape()
            .stroke(
                style: StrokeStyle(
                    lineWidth: size * strokeRatio,
                    lineCap: .round,
                    lineJoin: .round
                )
            )
            .frame(width: size, height: size)
    }
}

/// `bell-ring` outline in lucide's 24×24 viewBox, scaled to fit the proposed
/// rect (same fit math as `TrainIconShape`). Lucide draws it with circular
/// arcs, so `arc(...)` reconstructs each as ≤90° cubic segments.
private struct BellRingIconShape: Shape {
    private static let viewBox: CGFloat = 24

    func path(in rect: CGRect) -> Path {
        let scale = min(rect.width, rect.height) / Self.viewBox
        let side = Self.viewBox * scale
        let dx = rect.midX - side / 2
        let dy = rect.midY - side / 2
        func pt(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
            CGPoint(x: dx + x * scale, y: dy + y * scale)
        }

        var path = Path()

        // Clapper: M10.268 21 a2 2 0 0 0 3.464 0
        path.move(to: pt(10.268, 21))
        appendSVGArc(&path, to: pt(13.732, 21), radius: 2 * scale, largeArc: false, sweep: false)

        // Right ring line: M22 8 c0 -2.3 -.8 -4.3 -2 -6
        path.move(to: pt(22, 8))
        path.addCurve(to: pt(20, 2), control1: pt(22, 5.7), control2: pt(21.2, 3.7))

        // Bell body (base corners + dome)
        path.move(to: pt(3.262, 15.326))
        appendSVGArc(&path, to: pt(4, 17), radius: 1 * scale, largeArc: false, sweep: false)
        path.addLine(to: pt(20, 17))
        appendSVGArc(&path, to: pt(20.74, 15.327), radius: 1 * scale, largeArc: false, sweep: false)
        path.addCurve(to: pt(18, 8), control1: pt(19.41, 13.956), control2: pt(18, 12.499))
        appendSVGArc(&path, to: pt(6, 8), radius: 6 * scale, largeArc: false, sweep: false)
        path.addCurve(to: pt(3.262, 15.326), control1: pt(6, 12.499), control2: pt(4.589, 13.956))

        // Left ring line: M4 2 C2.8 3.7 2 5.7 2 8
        path.move(to: pt(4, 2))
        path.addCurve(to: pt(2, 8), control1: pt(2.8, 3.7), control2: pt(2, 5.7))

        return path
    }

}

/// Append a circular arc (lucide uses rx == ry, no rotation) from the path's
/// current point to `end`, approximated with ≤90° cubic segments. `largeArc` /
/// `sweep` follow SVG arc-flag semantics. Shared by the lucide-derived icon
/// shapes (bell-ring, map-pin).
private func appendSVGArc(_ path: inout Path, to end: CGPoint, radius: CGFloat,
                          largeArc: Bool, sweep: Bool) {
    let start = path.currentPoint ?? end
    let halfDx = (start.x - end.x) / 2
    let halfDy = (start.y - end.y) / 2
    let dist = (halfDx * halfDx + halfDy * halfDy).squareRoot()
    if dist == 0 { return }
    let r = max(radius, dist)
    let h = (r * r - dist * dist).squareRoot()
    let mx = (start.x + end.x) / 2
    let my = (start.y + end.y) / 2
    let ux = (end.x - start.x) / (2 * dist)
    let uy = (end.y - start.y) / (2 * dist)
    let sign: CGFloat = (largeArc != sweep) ? 1 : -1
    let cx = mx + sign * h * (-uy)
    let cy = my + sign * h * ux
    var a0 = atan2(start.y - cy, start.x - cx)
    let a1 = atan2(end.y - cy, end.x - cx)
    var delta = a1 - a0
    if sweep && delta < 0 { delta += 2 * .pi }
    if !sweep && delta > 0 { delta -= 2 * .pi }
    let segCount = max(1, Int((abs(delta) / (.pi / 2)).rounded(.up)))
    let segAngle = delta / CGFloat(segCount)
    let k = (4.0 / 3.0) * tan(segAngle / 4) * r
    var current = start
    for _ in 0..<segCount {
        let a2 = a0 + segAngle
        let p2 = CGPoint(x: cx + r * cos(a2), y: cy + r * sin(a2))
        let t0 = CGPoint(x: -sin(a0), y: cos(a0))
        let t2 = CGPoint(x: -sin(a2), y: cos(a2))
        let c1 = CGPoint(x: current.x + k * t0.x, y: current.y + k * t0.y)
        let c2 = CGPoint(x: p2.x - k * t2.x, y: p2.y - k * t2.y)
        path.addCurve(to: p2, control1: c1, control2: c2)
        current = p2
        a0 = a2
    }
}

/// The SMART/lucide `map-pin` glyph — a teardrop pin with a hole — matching the
/// home card's MapPin.
/// Drawn as a vector so it matches the web app exactly; mirror of lucide-react's
/// `MapPin` (keep in lockstep). Stroked like `TrainIcon`.
private struct MapPinIcon: View {
    var size: CGFloat
    var strokeRatio: CGFloat = 0.083

    var body: some View {
        MapPinIconShape()
            .stroke(
                style: StrokeStyle(
                    lineWidth: size * strokeRatio,
                    lineCap: .round,
                    lineJoin: .round
                )
            )
            .frame(width: size, height: size)
    }
}

/// `map-pin` outline in lucide's 24×24 viewBox, scaled to fit the proposed rect
/// (same fit math as `TrainIconShape`). The pin body mixes cubic curves with two
/// circular arcs (the rounded bottom tip and the domed top), reconstructed via
/// `appendSVGArc`; the inner hole is a plain circle.
private struct MapPinIconShape: Shape {
    private static let viewBox: CGFloat = 24

    func path(in rect: CGRect) -> Path {
        let scale = min(rect.width, rect.height) / Self.viewBox
        let side = Self.viewBox * scale
        let dx = rect.midX - side / 2
        let dy = rect.midY - side / 2
        func pt(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
            CGPoint(x: dx + x * scale, y: dy + y * scale)
        }

        var path = Path()

        // Pin body: M20 10 c0 4.993 -5.539 10.193 -7.399 11.799
        //           a1 1 0 0 1 -1.202 0
        //           C9.539 20.193 4 14.993 4 10 a8 8 0 0 1 16 0
        path.move(to: pt(20, 10))
        path.addCurve(to: pt(12.601, 21.799), control1: pt(20, 14.993), control2: pt(14.461, 20.193))
        appendSVGArc(&path, to: pt(11.399, 21.799), radius: 1 * scale, largeArc: false, sweep: true)
        path.addCurve(to: pt(4, 10), control1: pt(9.539, 20.193), control2: pt(4, 14.993))
        appendSVGArc(&path, to: pt(20, 10), radius: 8 * scale, largeArc: false, sweep: true)

        // Inner hole: circle cx 12 cy 10 r 3.
        let r = 3 * scale
        let center = pt(12, 10)
        path.addEllipse(in: CGRect(x: center.x - r, y: center.y - r, width: 2 * r, height: 2 * r))

        return path
    }
}

/// A walking-person glyph — a head over striding legs + arms. Drawn as a vector
/// (not an SF Symbol) so it matches the web app's `WalkIcon` exactly; mirror of
/// Tabler Icons' `walk` (MIT). Stroked like `TrainIcon`; keep in lockstep with
/// the web component.
private struct WalkIcon: View {
    var size: CGFloat
    var strokeRatio: CGFloat = 0.083

    var body: some View {
        WalkIconShape()
            .stroke(
                style: StrokeStyle(
                    lineWidth: size * strokeRatio,
                    lineCap: .round,
                    lineJoin: .round
                )
            )
            .frame(width: size, height: size)
    }
}

/// `walk` outline in Tabler's 24×24 viewBox, scaled to fit the proposed rect
/// (same fit math as `TrainIconShape`). The figure is a small head circle plus
/// three open polylines (back leg, front leg + torso, arms), so unlike the
/// bell it needs no arc reconstruction — just straight segments.
private struct WalkIconShape: Shape {
    private static let viewBox: CGFloat = 24

    func path(in rect: CGRect) -> Path {
        let scale = min(rect.width, rect.height) / Self.viewBox
        let side = Self.viewBox * scale
        let dx = rect.midX - side / 2
        let dy = rect.midY - side / 2
        func pt(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
            CGPoint(x: dx + x * scale, y: dy + y * scale)
        }

        var path = Path()

        // Head: circle cx 13 cy 4 r 1.
        let r = 1 * scale
        let head = pt(13, 4)
        path.addEllipse(in: CGRect(x: head.x - r, y: head.y - r, width: 2 * r, height: 2 * r))

        // Back leg: M7 21 l3 -4
        path.move(to: pt(7, 21))
        path.addLine(to: pt(10, 17))

        // Front leg + torso: M16 21 l-2 -4 l-3 -3 l1 -6
        path.move(to: pt(16, 21))
        path.addLine(to: pt(14, 17))
        path.addLine(to: pt(11, 14))
        path.addLine(to: pt(12, 8))

        // Arms across the chest: M6 12 l2 -3 l4 -1 l3 3 l3 1
        path.move(to: pt(6, 12))
        path.addLine(to: pt(8, 9))
        path.addLine(to: pt(12, 8))
        path.addLine(to: pt(15, 11))
        path.addLine(to: pt(18, 12))

        return path
    }
}

/// Compact-leading glyph: the milestone that opens the leg you're on (see
/// `activeMilestone`); once arrived the destination pin pairs with the trailing
/// checkmark.
private struct CompactLeadingIcon: View {
    let model: TripActivityModel
    let accent: Color

    var body: some View {
        activeMilestone(model).icon(size: 20)
            .foregroundStyle(accent)
            .padding(.horizontal, 2)
    }
}

/// Compact-trailing variant: a digital countdown to whichever instant the active
/// stage targets (alarm → departure → arrival), or a terminal symbol once
/// cancelled/arrived. Keep this aggressively narrow; if compact content asks for
/// too much width, iOS inflates the island into the wide presentation.
private struct CompactCountdown: View {
    let model: TripActivityModel

    @ViewBuilder
    var body: some View {
        if model.isCanceled {
            Image(systemName: "xmark.circle.fill").foregroundStyle(.red)
        } else if isArrived(model) {
            Image(systemName: "checkmark.circle.fill").foregroundStyle(Brand.blue)
        } else if let target = countdownTarget(model) {
            DigitalTimer(target: target)
        } else {
            EmptyView()
        }
    }
}

/// Native ActivityKit-friendly countdown with seconds visible. The secondless
/// variants fought the compact island host too much; this keeps the reliable
/// self-updating timer and constrains its visual footprint. Uses `maxWidth`
/// (not a fixed width) so it shrinks to the compact-trailing slot rather than
/// overflowing it — a fixed width wider than the slot collapses the trailing to
/// nothing (the "empty second bubble" on the compact island).
private struct DigitalTimer: View {
    let target: Date

    var body: some View {
        let now = Date()
        Group {
            if target <= now {
                Text("NOW")
            } else {
                Text(timerInterval: now...target, countsDown: true)
            }
        }
        .font(.system(size: 16, weight: .bold))
        .monospacedDigit()
        .foregroundStyle(.white)
        .lineLimit(1)
        .minimumScaleFactor(0.5)
        .frame(maxWidth: 52, alignment: .trailing)
        .accessibilityLabel(Text(target, style: .timer))
    }
}

/// Live countdown for the active stage (alarm → departure → arrival) via
/// SwiftUI's self-updating `Text(timerInterval:countsDown:)` — ticks down
/// natively with no push and CLAMPS at 0:00 once the target passes, so it never
/// counts up. (The earlier `.relative` style kept counting *up* past the target
/// whenever a stage boundary or arrival elapsed while the app was backgrounded
/// and no re-render fired to advance the stage, so the lock screen / expanded
/// island showed an ever-growing elapsed time instead of holding at zero.) Used
/// on the roomy surfaces (lock screen + expanded island); the compact pill uses
/// the same clamping timer at a narrower width. "—" when the stage's instant is
/// missing; callers handle the cancelled/arrived states.
private struct RelativeCountdown: View {
    let model: TripActivityModel

    var body: some View {
        let now = Date()
        if let target = countdownTarget(model) {
            if target > now {
                Text(timerInterval: now...target, countsDown: true)
                    .monospacedDigit()
            } else {
                // Target already elapsed with no re-render to flip the parent to
                // its "Arrived" terminal word yet — hold at zero, never count up.
                Text("0:00").monospacedDigit()
            }
        } else {
            Text("—")
        }
    }
}

/// The compact body shared by the lock screen and expanded Dynamic Island:
/// segmented timeline first, active countdown + destination directly below.
private struct JourneyProgressAndTiming: View {
    let model: TripActivityModel
    let accent: Color
    let style: SurfaceStyle

    var body: some View {
        VStack(spacing: 5) {
            if !model.isCanceled, let legs = TripLegs(model: model) {
                TripProgressTrack(legs: legs, accent: accent, style: style)
            }

            ActiveEventTimingRow(model: model, secondaryColor: style.secondaryColor)
        }
    }
}

/// "Arrives in 37 min                       Larkspur" — the live countdown
/// leads while the destination takes the trailing position.
private struct ActiveEventTimingRow: View {
    let model: TripActivityModel
    let secondaryColor: Color
    @Environment(\.isLuminanceReduced) private var isLuminanceReduced

    var body: some View {
        HStack(alignment: .center, spacing: 6) {
            Group {
                if model.isCanceled {
                    Text(LocalizedStringKey(model.statusText))
                } else if isArrived(model) {
                    Text("Arrived")
                } else {
                    HStack(spacing: 4) {
                        Text(activeEventLabel)
                            .foregroundStyle(secondaryColor)
                            .layoutPriority(1)
                        // Timer text takes whatever width it's offered. fixedSize asked for its
                        // unbounded ideal width, which overflowed the row and crashed the widget.
                        countdown
                            .frame(maxWidth: showsRelativeWords ? 140 : 100, alignment: .leading)
                    }
                }
            }
            .font(.system(size: 17, weight: .bold))
            .lineLimit(1)
            .minimumScaleFactor(0.78)
            .layoutPriority(2)

            Spacer(minLength: 0)

            Text(model.toStation)
                .font(.system(size: 15, weight: .semibold))
                .lineLimit(1)
                .minimumScaleFactor(0.6)
                .layoutPriority(1)
        }
        .foregroundStyle(.white)
        .frame(maxWidth: .infinity, minHeight: 22, alignment: .leading)
    }

    /// The dimmed Always-On lock screen, where the countdown reads in words.
    private var showsRelativeWords: Bool {
        guard #available(iOS 18.0, *) else { return false }
        return isLuminanceReduced && countdownTarget(model) != nil
    }

    @ViewBuilder
    private var countdown: some View {
        if #available(iOS 18.0, *), showsRelativeWords, let target = countdownTarget(model) {
            // Always-On redraws once a minute and draws a timer's seconds as "--". This reads
            // "in 5 minutes", then "now", then keeps counting ("2 minutes ago") until a redraw.
            Text(.currentDate, format: .reference(to: target, allowedFields: [.minute]))
        } else {
            RelativeCountdown(model: model)
        }
    }

    /// In Always-On the relative format supplies its own "in" ("in 5 minutes").
    private var activeEventLabel: LocalizedStringKey {
        switch (countdownStage(model), showsRelativeWords) {
        case (.alarm, true): return "Leave"
        case (.alarm, false): return "Leave in"
        case (.departure, true): return "Departs"
        case (.departure, false): return "Departs in"
        case (.arrival, true): return "Arrives"
        case (.arrival, false): return "Arrives in"
        }
    }
}

/// "SMART · Delayed 12 min" — the brand label with the live delay beside it
/// while the trip is running late. This is the only place either surface says
/// the train is late in words; the card tint alone is colour-only.
private struct BrandHeader: View {
    let model: TripActivityModel
    let delayColor: Color

    var body: some View {
        HStack(spacing: 4) {
            Text(Brand.name)
            if isRunningLate(model) {
                Text("· Delayed \(model.delayMinutes) min")
                    .foregroundStyle(delayColor)
            }
        }
        .font(.caption.weight(.semibold))
        .lineLimit(1)
        .minimumScaleFactor(0.85)
    }
}

/// Small absolute time in the upper-right header. The leading "at" keeps a bare
/// clock value from reading like the current time; the phase-specific action is
/// supplied by the larger countdown row directly below.
private struct ActiveEventClock: View {
    let model: TripActivityModel
    let style: SurfaceStyle

    var body: some View {
        HStack(spacing: 3) {
            Text("at").foregroundStyle(style.secondaryColor)
            if let date = countdownTarget(model) {
                Text(date, style: .time)
            } else {
                Text("—")
            }
        }
        .font(.caption.weight(.semibold))
        .foregroundStyle(.white)
        .lineLimit(1)
    }
}

/// Per-surface styling. The track's faded parts need far more opacity for blue on
/// the black island than for white on the blue lock-screen card.
private struct SurfaceStyle {
    let secondaryColor: Color
    /// The alarm leg's fill has to stay brighter than `remainingOpacity`, or its progress disappears.
    let alarmOpacity: Double
    let remainingOpacity: Double
    let completedOpacity: Double
    /// Date-relative ProgressView has no track colour of its own; this scheme gives the
    /// blue card a dark neutral track and keeps the island's lighter system track.
    let trackColorScheme: ColorScheme

    static let lockScreen = SurfaceStyle(
        secondaryColor: .white.opacity(0.72),
        alarmOpacity: 0.72,
        remainingOpacity: 0.25,
        completedOpacity: 0.2,
        trackColorScheme: .light
    )
    static let island = SurfaceStyle(
        secondaryColor: .secondary,
        alarmOpacity: 1,
        remainingOpacity: 0.5,
        completedOpacity: 0.5,
        trackColorScheme: .dark
    )
}

/// The boundaries labelled above the progress track, in trip order. Each of the
/// first three opens the leg after it; the destination pin closes the track.
private enum TripMilestone {
    case alarm, walking, train, arrival

    @ViewBuilder
    func icon(size: CGFloat, strokeRatio: CGFloat = 0.083) -> some View {
        switch self {
        case .alarm: BellRingIcon(size: size, strokeRatio: strokeRatio)
        case .walking: WalkIcon(size: size, strokeRatio: strokeRatio)
        case .train: TrainIcon(size: size, strokeRatio: strokeRatio)
        case .arrival: MapPinIcon(size: size, strokeRatio: strokeRatio)
        }
    }
}

/// The date intervals behind the progress track. `nil` when the payload lacks
/// a usable departure → arrival window; `alarm` is nil for a train-only trip.
private struct TripLegs {
    let alarm: ClosedRange<Date>?
    let train: ClosedRange<Date>

    /// From the leave alarm to departure.
    var walk: ClosedRange<Date>? {
        alarm.map { $0.upperBound...train.lowerBound }
    }

    init?(model: TripActivityModel) {
        guard let departure = model.departureDate,
              let arrival = model.arrivalDate,
              arrival > departure else { return nil }
        train = departure...arrival
        alarm = model.armedReminderDate.flatMap { reminder in
            guard reminder < departure else { return nil }
            // An activity started without a timeline start (or after the alarm
            // already fired) gets a near-empty alarm leg rather than a fabricated one.
            let start = min(
                model.timelineStartDate ?? reminder,
                reminder.addingTimeInterval(-1)
            )
            return start...reminder
        }
    }

    /// Alarm, walk, and train durations; nil for a train-only trip, whose single
    /// segment simply fills the track.
    var durations: [TimeInterval]? {
        guard let alarm, let walk else { return nil }
        return [alarm, walk, train].map { $0.upperBound.timeIntervalSince($0.lowerBound) }
    }
}

/// Three native, date-relative progress bars: time to the leave alarm, walking
/// to the station, then riding the train. SwiftUI advances each segment from its
/// date interval without requiring the widget extension to run a periodic
/// timeline. Widths remain proportional to the real stage durations, with a
/// small minimum for short stages. Bell → walker → train → destination
/// icons label the four boundaries above the bars.
private struct TripProgressTrack: View {
    let legs: TripLegs
    let accent: Color
    let style: SurfaceStyle

    private let minimumSegmentWidth: CGFloat = 20
    private let iconSize: CGFloat = 12
    private let walkingIconSize: CGFloat = 15
    private let segmentGap: CGFloat = 4
    private let trackHeight: CGFloat = 30
    /// Height of the native linear ProgressView bar (4pt on iOS 27), which the
    /// faded fill and completed outlines have to match to read as the same bar.
    private let nativeBarHeight: CGFloat = 4

    var body: some View {
        GeometryReader { geometry in
            let now = Date()
            let totalWidth = geometry.size.width
            let widths = legs.durations.map {
                proportionalWidths(durations: $0, trackWidth: max(0, totalWidth - segmentGap * 2))
            } ?? [0, 0, totalWidth]

            ZStack(alignment: .topLeading) {
                HStack(spacing: segmentGap) {
                    if let alarm = legs.alarm, let walk = legs.walk {
                        segment(accent.opacity(style.alarmOpacity), alarm, now: now)
                            .frame(width: widths[0])

                        segment(accent, walk, now: now)
                            .frame(width: widths[1])
                    }

                    segment(accent, legs.train, now: now)
                        .frame(width: widths[2])
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.top, 17)

                if let alarm = legs.alarm {
                    milestoneIcon(
                        .alarm,
                        x: 0,
                        totalWidth: totalWidth,
                        completed: alarm.upperBound <= now
                    )
                    milestoneIcon(
                        .walking,
                        x: widths[0] + segmentGap / 2,
                        totalWidth: totalWidth,
                        completed: legs.train.lowerBound <= now
                    )
                    milestoneIcon(
                        .train,
                        x: widths[0] + segmentGap + widths[1] + segmentGap / 2,
                        totalWidth: totalWidth,
                        completed: legs.train.upperBound <= now
                    )
                } else {
                    milestoneIcon(.train, x: 0, totalWidth: totalWidth, completed: legs.train.upperBound <= now)
                }
                milestoneIcon(.arrival, x: totalWidth, totalWidth: totalWidth, completed: false)
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(
                legs.alarm != nil
                    ? Text("Trip progress: alarm, walk, and train")
                    : Text("Train trip progress")
            )
        }
        .frame(height: trackHeight)
        .environment(\.colorScheme, style.trackColorScheme)
    }

    /// Completed legs are a faded outline; the current and upcoming legs are
    /// native bars whose distance still to cover is a faded solid fill.
    @ViewBuilder
    private func segment(_ color: Color, _ interval: ClosedRange<Date>, now: Date) -> some View {
        if interval.upperBound <= now {
            Capsule()
                .strokeBorder(accent.opacity(style.completedOpacity), lineWidth: 1)
                .frame(height: nativeBarHeight)
        } else {
            ProgressView(timerInterval: interval, countsDown: false)
                .tint(color)
                .labelsHidden()
                .background {
                    Capsule()
                        .fill(accent.opacity(style.remainingOpacity))
                        .frame(height: nativeBarHeight)
                }
        }
    }

    private func milestoneIcon(
        _ milestone: TripMilestone,
        x: CGFloat,
        totalWidth: CGFloat,
        completed: Bool
    ) -> some View {
        let size = milestone == .walking ? walkingIconSize : iconSize
        let inset = size / 2
        let clampedX = min(max(x, inset), max(inset, totalWidth - inset))
        return milestone.icon(size: size, strokeRatio: 0.1)
            .foregroundStyle(accent)
            .opacity(completed ? style.completedOpacity : 1)
            .position(x: clampedX, y: walkingIconSize / 2)
    }

    /// Allocate the available width proportionally, then clamp only genuinely
    /// short stages to a compact readable minimum and redistribute the rest
    /// among the longer stages. This preserves duration truth without letting a
    /// short walk or alarm become too narrow to recognize.
    private func proportionalWidths(
        durations: [TimeInterval],
        trackWidth: CGFloat
    ) -> [CGFloat] {
        guard trackWidth > 0 else { return Array(repeating: 0, count: durations.count) }

        let minimumWidth = min(minimumSegmentWidth, trackWidth / CGFloat(durations.count))
        var widths = Array(repeating: CGFloat.zero, count: durations.count)
        var remaining = Array(durations.indices)
        var remainingWidth = trackWidth
        var remainingDuration = durations.reduce(0, +)

        func proposedWidth(_ index: Int) -> CGFloat {
            remainingDuration > 0
                ? remainingWidth * CGFloat(durations[index] / remainingDuration)
                : remainingWidth / CGFloat(remaining.count)
        }

        while !remaining.isEmpty {
            let tooShort = remaining.filter { proposedWidth($0) < minimumWidth }
            if tooShort.isEmpty { break }

            for index in tooShort {
                widths[index] = minimumWidth
                remainingWidth -= minimumWidth
                remainingDuration -= durations[index]
            }
            remaining.removeAll { tooShort.contains($0) }
        }

        for index in remaining {
            widths[index] = proposedWidth(index)
        }

        return widths
    }
}

/// Lock-screen banner: brand + active-time header over the shared
/// `JourneyProgressAndTiming` body, mirroring the expanded Dynamic Island.
private struct LockScreenView: View {
    let model: TripActivityModel
    let isStale: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            HStack(spacing: 8) {
                BrandHeader(model: model, delayColor: .white)
                    .foregroundStyle(.white.opacity(0.9))
                Spacer()
                ActiveEventClock(model: model, style: .lockScreen)
            }

            JourneyProgressAndTiming(model: model, accent: .white, style: .lockScreen)
        }
        .padding(.horizontal, 20)
        .padding(.vertical, 14)
        // iOS flips isStale once staleAfterEpochMs passes with no fresher
        // update (phone locked, no push) — dim so the figures read as
        // "last known" rather than live truth.
        .opacity(isStale ? 0.6 : 1)
    }
}

private enum TripActivityPreviewData {
    static let attributes = GenericAttributes(
        id: "preview-trip-143",
        staticValues: [
            "tripNumber": "143",
            "fromStation": "Santa Rosa Downtown",
            "toStation": "Larkspur",
            "routeName": "SMART",
            "direction": "southbound",
            "timelineStartEpochMs": epochMs(Date().addingTimeInterval(-48 * 60)),
        ]
    )

    static var runningState: GenericAttributes.ContentState {
        state(
            phase: "en-route",
            reminderMinutes: nil,
            departureMinutes: -8,
            arrivalMinutes: 77,
            extra: ["nextStop": "Petaluma Downtown", "remainingStops": "7"]
        )
    }

    /// Pre-departure with a leave alarm still ahead: the "Leave in" countdown stage.
    static var alarmPendingState: GenericAttributes.ContentState {
        state(phase: "pre-departure", reminderMinutes: 12, departureMinutes: 27, arrivalMinutes: 104)
    }

    /// Leave alarm has fired and the rider is part-way through the walk to the
    /// station, so previews exercise the first moving leg of the progress bar.
    static var walkingState: GenericAttributes.ContentState {
        state(phase: "pre-departure", reminderMinutes: -5, departureMinutes: 10, arrivalMinutes: 87)
    }

    /// A focused train without a leave alarm: the train-only bar.
    static var noReminderState: GenericAttributes.ContentState {
        state(phase: "pre-departure", reminderMinutes: nil, departureMinutes: 5, arrivalMinutes: 11)
    }

    /// Running 12 minutes late: gold tint plus the "Delayed" header label.
    static var delayedState: GenericAttributes.ContentState {
        state(
            phase: "en-route",
            reminderMinutes: nil,
            departureMinutes: -3,
            arrivalMinutes: 64,
            extra: ["delayMinutes": "12", "statusText": "Delayed"]
        )
    }

    private static func state(
        phase: String,
        reminderMinutes: Int?,
        departureMinutes: Int,
        arrivalMinutes: Int,
        extra: [String: String] = [:]
    ) -> GenericAttributes.ContentState {
        let now = Date()
        var values: [String: String] = [
            "phase": phase,
            "departureEpochMs": epochMs(now.addingTimeInterval(Double(departureMinutes) * 60)),
            "arrivalEpochMs": epochMs(now.addingTimeInterval(Double(arrivalMinutes) * 60)),
            "delayMinutes": "0",
            "statusText": "On time",
            "isCanceled": "false",
            "isEnded": "false",
            "reminderSet": reminderMinutes == nil ? "false" : "true",
            "alarmPending": (reminderMinutes ?? 0) > 0 ? "true" : "false",
        ]
        if let reminderMinutes {
            values["reminderEpochMs"] = epochMs(now.addingTimeInterval(Double(reminderMinutes) * 60))
        }
        return GenericAttributes.ContentState(values: values.merging(extra) { _, new in new })
    }

    private static func epochMs(_ date: Date) -> String {
        String(Int(date.timeIntervalSince1970 * 1000))
    }
}

@available(iOSApplicationExtension 17.0, *)
#Preview("Lock Screen", as: .content, using: TripActivityPreviewData.attributes) {
    TripActivityWidget()
} contentStates: {
    TripActivityPreviewData.noReminderState
    TripActivityPreviewData.alarmPendingState
    TripActivityPreviewData.walkingState
    TripActivityPreviewData.runningState
    TripActivityPreviewData.delayedState
}

@available(iOSApplicationExtension 17.0, *)
#Preview("Dynamic Island Compact", as: .dynamicIsland(.compact), using: TripActivityPreviewData.attributes) {
    TripActivityWidget()
} contentStates: {
    TripActivityPreviewData.noReminderState
    TripActivityPreviewData.alarmPendingState
    TripActivityPreviewData.walkingState
    TripActivityPreviewData.runningState
    TripActivityPreviewData.delayedState
}

@available(iOSApplicationExtension 17.0, *)
#Preview("Dynamic Island Expanded", as: .dynamicIsland(.expanded), using: TripActivityPreviewData.attributes) {
    TripActivityWidget()
} contentStates: {
    TripActivityPreviewData.noReminderState
    TripActivityPreviewData.alarmPendingState
    TripActivityPreviewData.walkingState
    TripActivityPreviewData.runningState
    TripActivityPreviewData.delayedState
}

@available(iOSApplicationExtension 17.0, *)
#Preview("Dynamic Island Minimal", as: .dynamicIsland(.minimal), using: TripActivityPreviewData.attributes) {
    TripActivityWidget()
} contentStates: {
    TripActivityPreviewData.runningState
}
