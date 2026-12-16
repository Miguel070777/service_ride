export const MAINTENANCE_COMPONENTS = [
  "oil",
  "oil_filter",
  "air_filter",
  "drive_kit",
  "spark_plug",
  "brakes",
  "valves",
] as const;

export type MaintenanceComponent = (typeof MAINTENANCE_COMPONENTS)[number];

export type MaintenanceStatus = "OPTIMO" | "PROXIMO" | "URGENTE";

export interface TirePressure {
  frontPsi: number | null;
  rearPsi: number | null;
}

export interface MotorcycleManualData {
  brand: string;
  model: string;
  year: number | null;
  displacementCc: number | null;
  oilViscosity: string | null;
  oilCapacityLiters: number | null;
  tirePressure: TirePressure;
  maintenance: MaintenancePlanItem[];
}

export interface MaintenanceInterval {
  kilometers?: number;
  months?: number;
}

export interface MaintenancePlanItem {
  component: MaintenanceComponent;
  interval: MaintenanceInterval;
}

export interface MaintenanceServiceRecord {
  component: MaintenanceComponent;
  odometerKm: number;
  serviceDate: string;
}

export interface MaintenanceScheduleInput {
  currentOdometerKm: number;
  averageKmPerWeek: number;
  maintenanceItems: readonly MaintenancePlanItem[];
  serviceHistory: readonly MaintenanceServiceRecord[];
  asOfDate?: Date;
}

export interface MaintenancePrediction {
  component: MaintenanceComponent;
  kilometersRemaining: number;
  wearPercentage: number;
  status: MaintenanceStatus;
  estimatedDueDate: string | null;
  lastService: MaintenanceServiceRecord | null;
}
