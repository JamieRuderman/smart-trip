import type { Station } from "@/types/smartSchedule";

/** How a station's parking works, per sonomamarintrain.org/stations (Dec 2026). */
export type StationParking =
  | { kind: "lot"; parkMobileZone: string }
  | { kind: "parkAndRide" }
  | { kind: "none"; nearbyPublic: boolean }
  | { kind: "novatoCity" }
  | { kind: "civicCenter" };

export interface StationDetails {
  address: string;
  parking: StationParking;
  bikeShare: boolean;
  connections: string[];
  shuttle?: "airport" | "larkspurFerry";
}

export const STATION_DETAILS: Record<Station, StationDetails> = {
  Windsor: {
    address: "464 Emily Rose Circle, Windsor, CA",
    parking: { kind: "lot", parkMobileZone: "2533" },
    bikeShare: false,
    connections: ["Sonoma County Transit"],
  },
  "Sonoma County Airport": {
    address: "1130 Airport Boulevard, Santa Rosa, CA",
    parking: { kind: "lot", parkMobileZone: "2529" },
    bikeShare: false,
    connections: ["Sonoma County Transit", "Mendocino Transit"],
    shuttle: "airport",
  },
  "Santa Rosa North": {
    address: "1500 Guerneville Road, Santa Rosa, CA",
    parking: { kind: "none", nearbyPublic: false },
    bikeShare: true,
    connections: ["Santa Rosa CityBus", "Sonoma County Transit"],
  },
  "Santa Rosa Downtown": {
    address: "7 4th Street, Santa Rosa, CA",
    parking: { kind: "none", nearbyPublic: true },
    bikeShare: true,
    connections: [
      "Santa Rosa CityBus",
      "Golden Gate Transit",
      "Sonoma County Transit",
      "Mendocino Transit",
    ],
  },
  "Rohnert Park": {
    address: "900 Enterprise Drive, Rohnert Park, CA",
    parking: { kind: "lot", parkMobileZone: "2527" },
    bikeShare: true,
    connections: ["Sonoma County Transit"],
  },
  Cotati: {
    address: "980 East Cotati Avenue, Cotati, CA",
    parking: { kind: "parkAndRide" },
    bikeShare: true,
    connections: ["Sonoma County Transit"],
  },
  "Petaluma North": {
    address: "320 Corona Road, Petaluma, CA",
    parking: { kind: "lot", parkMobileZone: "2532" },
    bikeShare: true,
    connections: ["Petaluma Transit", "Sonoma County Transit"],
  },
  "Petaluma Downtown": {
    address: "220 Lakeville Street, Petaluma, CA",
    parking: { kind: "lot", parkMobileZone: "2525" },
    bikeShare: true,
    connections: ["Golden Gate Transit", "Sonoma County Transit", "Petaluma Transit"],
  },
  "Novato San Marin": {
    address: "7700 Redwood Boulevard, Novato, CA",
    parking: { kind: "lot", parkMobileZone: "2523" },
    bikeShare: true,
    connections: ["Golden Gate Transit", "Marin Transit"],
  },
  "Novato Downtown": {
    address: "695 Grant Avenue, Novato, CA",
    parking: { kind: "novatoCity" },
    bikeShare: false,
    connections: ["Marin Transit", "Golden Gate Transit"],
  },
  "Novato Hamilton": {
    address: "10 Main Gate Road, Novato, CA",
    parking: { kind: "lot", parkMobileZone: "2521" },
    bikeShare: false,
    connections: ["Golden Gate Transit", "Marin Transit"],
  },
  "Marin Civic Center": {
    address: "3801 Civic Center Drive, San Rafael, CA",
    parking: { kind: "civicCenter" },
    bikeShare: true,
    connections: ["Golden Gate Transit", "Marin Transit"],
  },
  "San Rafael": {
    address: "680 3rd Street, San Rafael, CA",
    parking: { kind: "none", nearbyPublic: true },
    bikeShare: true,
    connections: ["Golden Gate Transit", "Marin Transit", "Sonoma County Transit"],
  },
  Larkspur: {
    address: "600 Larkspur Landing Circle, Larkspur, CA",
    parking: { kind: "lot", parkMobileZone: "2531" },
    bikeShare: true,
    connections: ["Golden Gate Ferry", "Golden Gate Transit", "Marin Transit"],
    shuttle: "larkspurFerry",
  },
};
