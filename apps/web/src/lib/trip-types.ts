/** Trip shapes shared by the server (mileage, exports) and the browser (trip lists). */

export type TripMethod = "odometer" | "photo" | "route" | "manual";
export const METHOD_LABEL: Record<TripMethod, string> = { odometer: "Odometer", photo: "Photo + location", route: "Map route", manual: "Manual" };

export type MileageTrip = {
  id: string;
  personId: string;
  person: string;
  startedAt: string;
  date: string;
  purpose: string;
  client: string | null;
  ticket: string | null;
  method: TripMethod;
  from: string | null;
  to: string | null;
  startKm: number | null;
  endKm: number | null;
  km: number;
  note: string | null;
};

export type MileagePerson = { id: string; name: string; trips: number; km: number; byMethod: Partial<Record<TripMethod, number>> };

export type Mileage = {
  org: { id: string; name: string };
  month: string;
  monthLabel: string;
  trips: MileageTrip[];
  people: MileagePerson[];
  totalKm: number;
  /** Rand per km from Settings → Mileage claims (null: kilometres only). */
  rate: number | null;
};
