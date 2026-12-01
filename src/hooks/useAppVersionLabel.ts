import { useEffect, useState } from "react";
import { getAppVersionLabel } from "@/lib/feedback";

export function useAppVersionLabel(): string | undefined {
  const [label, setLabel] = useState<string>();
  useEffect(() => {
    void getAppVersionLabel().then(setLabel);
  }, []);
  return label;
}
