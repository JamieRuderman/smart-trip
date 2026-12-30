import { useQuery } from "@tanstack/react-query";
import { ferryAlertsOn } from "@/lib/ferryAlerts";
import { fetchGtfsRtJson } from "@/lib/gtfsRtFetch";
import type { FerryAlert, FerryAlertsResponse } from "@/types/ferryAlerts";

const POLL_INTERVAL_MS = 5 * 60 * 1000;

/** Golden Gate Ferry's Larkspur alerts that cover `serviceDate` ("YYYY-MM-DD"). */
export function useFerryAlerts(serviceDate: string): FerryAlert[] {
  const { data } = useQuery({
    queryKey: ["ferry", "alerts"],
    queryFn: () => fetchGtfsRtJson<FerryAlertsResponse>("/api/ferry/alerts"),
    refetchInterval: POLL_INTERVAL_MS,
    staleTime: 4 * 60 * 1000,
    retry: 2,
  });
  return ferryAlertsOn(data?.alerts ?? [], serviceDate);
}
