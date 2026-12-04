import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { useStationSelection } from "@/contexts/stationSelection";
import { requestReviewIfDue } from "@/lib/reviewPrompt";

const SETTLE_DELAY_MS = 10_000;

function isVisible() {
  return typeof document === "undefined" || document.visibilityState === "visible";
}

export function ReviewPromptSync() {
  const { focusedTrip } = useStationSelection();
  const [visible, setVisible] = useState(isVisible);

  useEffect(() => {
    const onChange = () => setVisible(isVisible());
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);

  useEffect(() => {
    if (!Capacitor.isNativePlatform() || focusedTrip || !visible) return;
    const timer = setTimeout(() => void requestReviewIfDue(), SETTLE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [focusedTrip, visible]);

  return null;
}
