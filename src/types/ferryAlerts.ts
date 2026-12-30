export interface FerryAlert {
  id: string;
  /** Golden Gate Ferry's own headline, which carries its dates. */
  title: string;
  /** First day it covers, "YYYY-MM-DD". */
  startDate: string;
  /** Last day it covers, or null when it runs until further notice. */
  endDate: string | null;
  url?: string;
}

export interface FerryAlertsResponse {
  alerts: FerryAlert[];
}
