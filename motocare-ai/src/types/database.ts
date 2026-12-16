import type {
  MaintenancePlanItem,
  MaintenanceServiceRecord,
} from "@/types/maintenance";

export interface MotorcycleProfileRow {
  [key: string]: unknown;
  id: string;
  user_id: string;
  brand: string;
  model: string;
  year: number | null;
  displacement_cc: number | null;
  oil_viscosity: string | null;
  oil_capacity_liters: number | null;
  tire_pressure_front_psi: number | null;
  tire_pressure_rear_psi: number | null;
  current_odometer_km: number;
  average_km_per_week: number;
  maintenance_items: MaintenancePlanItem[];
  service_history: MaintenanceServiceRecord[];
  created_at: string;
  updated_at: string;
}

export interface Database {
  public: {
    Tables: {
      motorcycle_profiles: {
        Row: MotorcycleProfileRow;
        Insert: Omit<MotorcycleProfileRow, "id" | "created_at" | "updated_at"> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<
          Omit<MotorcycleProfileRow, "id" | "user_id" | "created_at">
        > & {
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
