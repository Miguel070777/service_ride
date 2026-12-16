"use client";

import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  Bike,
  CalendarDays,
  Check,
  ChevronRight,
  CircleAlert,
  Clock3,
  Gauge,
  LogOut,
  Pencil,
  Save,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseEnvironment } from "@/lib/supabase/config";
import { calculateMaintenanceSchedule } from "@/utils/maintenanceCalculator";
import {
  MAINTENANCE_COMPONENTS,
  type MaintenanceComponent,
  type MaintenancePlanItem,
  type MaintenancePrediction,
  type MaintenanceServiceRecord,
  type MotorcycleManualData,
} from "@/types/maintenance";
import type { MotorcycleProfileRow } from "@/types/database";

const COMPONENT_LABELS: Record<MaintenanceComponent, string> = {
  oil: "Aceite de motor",
  oil_filter: "Filtro de aceite",
  air_filter: "Filtro de aire",
  drive_kit: "Kit de arrastre",
  spark_plug: "Bujía",
  brakes: "Frenos",
  valves: "Válvulas",
};

interface IntervalDraft {
  kilometers: string;
  months: string;
}

interface ServiceDraft {
  odometerKm: string;
  serviceDate: string;
}

interface ProfileDraft {
  brand: string;
  model: string;
  year: string;
  displacementCc: string;
  oilViscosity: string;
  oilCapacityLiters: string;
  frontPsi: string;
  rearPsi: string;
  currentOdometerKm: string;
  averageKmPerWeek: string;
  intervals: Record<MaintenanceComponent, IntervalDraft>;
  services: Record<MaintenanceComponent, ServiceDraft>;
}

function emptyDraft(): ProfileDraft {
  return {
    brand: "",
    model: "",
    year: "",
    displacementCc: "",
    oilViscosity: "",
    oilCapacityLiters: "",
    frontPsi: "",
    rearPsi: "",
    currentOdometerKm: "",
    averageKmPerWeek: "",
    intervals: Object.fromEntries(
      MAINTENANCE_COMPONENTS.map((component) => [component, { kilometers: "", months: "" }]),
    ) as Record<MaintenanceComponent, IntervalDraft>,
    services: Object.fromEntries(
      MAINTENANCE_COMPONENTS.map((component) => [component, { odometerKm: "", serviceDate: "" }]),
    ) as Record<MaintenanceComponent, ServiceDraft>,
  };
}

function numberOrBlank(value: number | null): string {
  return value === null ? "" : String(value);
}

function draftFromProfile(profile: MotorcycleProfileRow): ProfileDraft {
  const draft = emptyDraft();
  draft.brand = profile.brand;
  draft.model = profile.model;
  draft.year = numberOrBlank(profile.year);
  draft.displacementCc = numberOrBlank(profile.displacement_cc);
  draft.oilViscosity = profile.oil_viscosity ?? "";
  draft.oilCapacityLiters = numberOrBlank(profile.oil_capacity_liters);
  draft.frontPsi = numberOrBlank(profile.tire_pressure_front_psi);
  draft.rearPsi = numberOrBlank(profile.tire_pressure_rear_psi);
  draft.currentOdometerKm = String(profile.current_odometer_km);
  draft.averageKmPerWeek = String(profile.average_km_per_week);

  for (const item of profile.maintenance_items) {
    draft.intervals[item.component] = {
      kilometers: item.interval.kilometers === undefined ? "" : String(item.interval.kilometers),
      months: item.interval.months === undefined ? "" : String(item.interval.months),
    };
  }
  for (const record of profile.service_history) {
    draft.services[record.component] = {
      odometerKm: String(record.odometerKm),
      serviceDate: record.serviceDate.slice(0, 10),
    };
  }

  return draft;
}

function nullableNumber(value: string): number | null {
  return value.trim() === "" ? null : Number(value);
}

function numberField(
  label: string,
  value: string,
  onChange: (value: string) => void,
  suffix?: string,
  options: { min?: number; step?: number | string } = {},
) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block text-xs font-medium text-[#748178]">{label}</span>
      <span className="relative block">
        <input
          id={label === "Kilometraje actual" ? "odometer-field" : undefined}
          type="number"
          inputMode="decimal"
          min={options.min ?? 0}
          step={options.step ?? "any"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={`h-11 w-full rounded-xl border border-[#dfe5df] bg-white px-3 text-sm text-[#20352b] outline-none focus:border-[#e97843] focus:ring-4 focus:ring-[#e97843]/10 ${suffix ? "pr-12" : ""}`}
          aria-label={label}
        />
        {suffix ? <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-[#8d9991]">{suffix}</span> : null}
      </span>
    </label>
  );
}

function textField(label: string, value: string, onChange: (value: string) => void) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block text-xs font-medium text-[#748178]">{label}</span>
      <input
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-11 w-full rounded-xl border border-[#dfe5df] bg-white px-3 text-sm text-[#20352b] outline-none focus:border-[#e97843] focus:ring-4 focus:ring-[#e97843]/10"
      />
    </label>
  );
}

function statusPresentation(status: MaintenancePrediction["status"]) {
  if (status === "URGENTE") {
    return {
      label: "Urgente",
      badge: "bg-[#fff0eb] text-[#c45b3b]",
      bar: "bg-[#e77750]",
      text: "text-[#bd563a]",
      icon: <CircleAlert size={16} />,
    };
  }
  if (status === "PROXIMO") {
    return {
      label: "Próximo",
      badge: "bg-[#fff6e8] text-[#a9792a]",
      bar: "bg-[#e1ad4b]",
      text: "text-[#9b742d]",
      icon: <Clock3 size={16} />,
    };
  }
  return {
    label: "Óptimo",
    badge: "bg-[#eaf4ec] text-[#4f805d]",
    bar: "bg-[#6e9a76]",
    text: "text-[#4f805d]",
    icon: <Check size={16} />,
  };
}

function formatDate(dateValue: string | null): string {
  if (!dateValue) {
    return "Sin estimación";
  }
  return new Intl.DateTimeFormat("es", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(dateValue));
}

export default function DashboardPage() {
  const router = useRouter();
  const isConfigured = getSupabaseEnvironment() !== null;
  const [profile, setProfile] = useState<MotorcycleProfileRow | null>(null);
  const [draft, setDraft] = useState<ProfileDraft>(emptyDraft);
  const [email, setEmail] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const loadProfile = useCallback(async () => {
    if (!isConfigured) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setErrorMessage("");
    try {
      const supabase = createClient();
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) {
        router.replace("/auth?next=%2Fdashboard");
        return;
      }

      setEmail(userData.user.email ?? "");
      const { data, error } = await supabase
        .from("motorcycle_profiles")
        .select("*")
        .eq("user_id", userData.user.id)
        .maybeSingle();

      if (error) {
        throw error;
      }
      if (!data) {
        router.replace("/onboarding");
        return;
      }

      setProfile(data);
      setDraft(draftFromProfile(data));
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error
          ? `No se pudieron cargar tus datos: ${error.message}`
          : "No se pudieron cargar tus datos. Inténtalo nuevamente.",
      );
    } finally {
      setIsLoading(false);
    }
  }, [isConfigured, router]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadProfile();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadProfile]);

  const predictions = useMemo(() => {
    if (!profile) {
      return [];
    }
    return calculateMaintenanceSchedule({
      currentOdometerKm: profile.current_odometer_km,
      averageKmPerWeek: Number(profile.average_km_per_week),
      maintenanceItems: profile.maintenance_items,
      serviceHistory: profile.service_history,
    });
  }, [profile]);

  const urgentCount = predictions.filter((prediction) => prediction.status === "URGENTE").length;
  const upcomingCount = predictions.filter((prediction) => prediction.status === "PROXIMO").length;
  const optimalCount = predictions.filter((prediction) => prediction.status === "OPTIMO").length;

  function updateDraft<K extends keyof Omit<ProfileDraft, "intervals" | "services">>(
    key: K,
    value: ProfileDraft[K],
  ) {
    setDraft((current) => ({ ...current, [key]: value }));
    setSuccessMessage("");
  }

  function updateInterval(component: MaintenanceComponent, field: keyof IntervalDraft, value: string) {
    setDraft((current) => ({
      ...current,
      intervals: {
        ...current.intervals,
        [component]: { ...current.intervals[component], [field]: value },
      },
    }));
    setSuccessMessage("");
  }

  function updateService(component: MaintenanceComponent, field: keyof ServiceDraft, value: string) {
    setDraft((current) => ({
      ...current,
      services: {
        ...current.services,
        [component]: { ...current.services[component], [field]: value },
      },
    }));
    setSuccessMessage("");
  }

  function buildMaintenanceItems(): MaintenancePlanItem[] {
    return MAINTENANCE_COMPONENTS.flatMap((component) => {
      const interval = draft.intervals[component];
      if (!interval.kilometers.trim() && !interval.months.trim()) {
        return [];
      }
      const kilometers = interval.kilometers.trim() ? Number(interval.kilometers) : undefined;
      const months = interval.months.trim() ? Number(interval.months) : undefined;
      if ((kilometers !== undefined && (!Number.isFinite(kilometers) || kilometers <= 0)) ||
          (months !== undefined && (!Number.isInteger(months) || months <= 0))) {
        throw new Error(`Revisa el intervalo de ${COMPONENT_LABELS[component]}.`);
      }
      return [{ component, interval: { kilometers, months } }];
    });
  }

  function buildServiceHistory(): MaintenanceServiceRecord[] {
    return MAINTENANCE_COMPONENTS.flatMap((component) => {
      const service = draft.services[component];
      if (!service.odometerKm.trim() && !service.serviceDate) {
        return [];
      }
      if (!service.odometerKm.trim() || !service.serviceDate) {
        throw new Error(`Completa kilometraje y fecha del último servicio de ${COMPONENT_LABELS[component]}.`);
      }
      const odometerKm = Number(service.odometerKm);
      if (!Number.isFinite(odometerKm) || odometerKm < 0 || odometerKm > Number(draft.currentOdometerKm)) {
        throw new Error(`El kilometraje del último servicio de ${COMPONENT_LABELS[component]} no es válido.`);
      }
      return [{ component, odometerKm, serviceDate: service.serviceDate }];
    });
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");

    const form = event.currentTarget;
    if (!form.reportValidity() || !profile) {
      return;
    }

    if (!draft.brand.trim() || !draft.model.trim()) {
      setErrorMessage("La marca y el modelo son obligatorios.");
      return;
    }

    setIsSaving(true);
    try {
      const maintenanceItems = buildMaintenanceItems();
      const serviceHistory = buildServiceHistory();
      const manualData: MotorcycleManualData = {
        brand: draft.brand.trim(),
        model: draft.model.trim(),
        year: nullableNumber(draft.year),
        displacementCc: nullableNumber(draft.displacementCc),
        oilViscosity: draft.oilViscosity.trim() || null,
        oilCapacityLiters: nullableNumber(draft.oilCapacityLiters),
        tirePressure: {
          frontPsi: nullableNumber(draft.frontPsi),
          rearPsi: nullableNumber(draft.rearPsi),
        },
        maintenance: maintenanceItems,
      };
      const currentOdometerKm = Number(draft.currentOdometerKm);
      const averageKmPerWeek = Number(draft.averageKmPerWeek);
      if (!Number.isFinite(currentOdometerKm) || currentOdometerKm < 0 ||
          !Number.isFinite(averageKmPerWeek) || averageKmPerWeek < 0) {
        throw new Error("El odómetro y el promedio semanal deben ser números válidos.");
      }

      const supabase = createClient();
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) {
        router.replace("/auth?next=%2Fdashboard");
        return;
      }

      const { data, error } = await supabase
        .from("motorcycle_profiles")
        .update({
          brand: manualData.brand,
          model: manualData.model,
          year: manualData.year,
          displacement_cc: manualData.displacementCc,
          oil_viscosity: manualData.oilViscosity,
          oil_capacity_liters: manualData.oilCapacityLiters,
          tire_pressure_front_psi: manualData.tirePressure.frontPsi,
          tire_pressure_rear_psi: manualData.tirePressure.rearPsi,
          current_odometer_km: currentOdometerKm,
          average_km_per_week: averageKmPerWeek,
          maintenance_items: maintenanceItems,
          service_history: serviceHistory,
        })
        .eq("user_id", userData.user.id)
        .select("*")
        .single();

      if (error) {
        throw error;
      }

      setProfile(data);
      setDraft(draftFromProfile(data));
      setIsEditing(false);
      setSuccessMessage("Cambios guardados en tu cuenta.");
    } catch (error: unknown) {
      setErrorMessage(error instanceof Error ? error.message : "No se pudieron guardar los cambios.");
    } finally {
      setIsSaving(false);
    }
  }

  async function signOut() {
    setIsSigningOut(true);
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace("/auth");
    router.refresh();
  }

  function cancelEdit() {
    if (profile) {
      setDraft(draftFromProfile(profile));
    }
    setIsEditing(false);
    setErrorMessage("");
  }

  if (!isConfigured) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#f4f5f1] p-5">
        <div className="max-w-lg rounded-3xl border border-[#e3e9e1] bg-white p-7 shadow-lg">
          <h1 className="text-xl font-semibold text-[#1d3029]">Configura Supabase para continuar</h1>
          <p className="mt-3 text-sm leading-6 text-[#718078]">Añade la URL y publishable key de tu proyecto en las variables locales y aplica la migración SQL incluida en el repositorio.</p>
        </div>
      </main>
    );
  }

  if (isLoading) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#f4f5f1] text-sm text-[#718078]">
        Cargando tu dashboard…
      </main>
    );
  }

  if (!profile) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#f4f5f1] p-5">
        <div className="max-w-lg rounded-3xl border border-[#e3e9e1] bg-white p-7 text-center shadow-lg">
          <p role="alert" className="text-sm leading-6 text-[#a2553a]">{errorMessage || "No encontramos tu perfil de motocicleta."}</p>
          <button type="button" onClick={() => void loadProfile()} className="mt-4 rounded-xl bg-[#e97843] px-4 py-2.5 text-sm font-semibold text-white">Reintentar</button>
        </div>
      </main>
    );
  }

  const profileData: MotorcycleManualData = {
    brand: profile.brand,
    model: profile.model,
    year: profile.year,
    displacementCc: profile.displacement_cc,
    oilViscosity: profile.oil_viscosity,
    oilCapacityLiters: profile.oil_capacity_liters,
    tirePressure: {
      frontPsi: profile.tire_pressure_front_psi,
      rearPsi: profile.tire_pressure_rear_psi,
    },
    maintenance: profile.maintenance_items,
  };

  return (
    <main className="min-h-screen bg-[#f4f5f1] text-[#172a24]">
      <header className="sticky top-0 z-20 border-b border-[#e4e9e3] bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-[68px] max-w-[1440px] items-center justify-between px-4 sm:px-7 lg:px-10">
          <Link href="/dashboard" className="flex items-center gap-2.5" aria-label="MotoCare AI dashboard">
            <span className="flex size-9 items-center justify-center rounded-xl bg-[#e97843] text-white"><Wrench size={19} /></span>
            <span className="text-[17px] font-bold tracking-[-0.04em] text-[#1d3029]">MotoCare <span className="text-[#e97843]">AI</span></span>
          </Link>
          <div className="flex items-center gap-2 sm:gap-4">
            <span className="hidden max-w-[180px] truncate text-xs text-[#7b887f] sm:inline">{email}</span>
            <button type="button" onClick={() => void signOut()} disabled={isSigningOut} className="inline-flex h-9 items-center gap-2 rounded-lg px-2.5 text-xs font-semibold text-[#68776e] transition hover:bg-[#f1f4ef] disabled:opacity-50" aria-label="Cerrar sesión">
              <LogOut size={15} /> <span className="hidden sm:inline">{isSigningOut ? "Saliendo…" : "Salir"}</span>
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1440px] px-4 pb-12 pt-6 sm:px-7 sm:pt-9 lg:px-10">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.15em] text-[#e97843]"><Sparkles size={14} /> Tu centro de mantenimiento</p>
            <h1 className="mt-2 text-[28px] font-semibold leading-tight tracking-[-0.05em] text-[#1d3029] sm:text-[34px]">Hola, aquí está tu ruta.</h1>
            <p className="mt-2 text-sm text-[#7c8981]">El estado de tu moto y sus próximos servicios, en un solo lugar.</p>
          </div>
          <button type="button" onClick={() => { setDraft(draftFromProfile(profile)); setIsEditing((current) => !current); setErrorMessage(""); setSuccessMessage(""); }} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[#dce4dc] bg-white px-4 text-sm font-semibold text-[#405449] shadow-sm transition hover:border-[#c5d2c7] hover:bg-[#fbfcfa]">
            {isEditing ? <X size={16} /> : <Pencil size={16} />}
            {isEditing ? "Cerrar edición" : "Editar datos"}
          </button>
        </div>

        {errorMessage ? <div role="alert" className="mt-5 rounded-xl border border-[#f1d2c7] bg-[#fff6f2] px-4 py-3 text-sm text-[#9a4f35]">{errorMessage}</div> : null}
        {successMessage ? <div role="status" className="mt-5 rounded-xl border border-[#dcebdd] bg-[#f1f8f1] px-4 py-3 text-sm text-[#4c7656]">{successMessage}</div> : null}

        {isEditing ? (
          <form onSubmit={saveProfile} className="mt-6 rounded-[24px] border border-[#e3e9e1] bg-white p-5 shadow-sm sm:p-7">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-lg font-semibold text-[#25382f]">Editar motocicleta y plan</h2>
                <p className="mt-1 text-xs text-[#87938b]">Los cambios se guardan en la base de datos de tu cuenta.</p>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={cancelEdit} className="h-10 rounded-xl border border-[#dfe5df] px-3.5 text-sm font-semibold text-[#64736a]">Cancelar</button>
                <button type="submit" disabled={isSaving} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#e97843] px-4 text-sm font-semibold text-white hover:bg-[#d96735] disabled:opacity-50"><Save size={15} /> {isSaving ? "Guardando…" : "Guardar cambios"}</button>
              </div>
            </div>

            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {textField("Marca", draft.brand, (value) => updateDraft("brand", value))}
              {textField("Modelo", draft.model, (value) => updateDraft("model", value))}
              {numberField("Año", draft.year, (value) => updateDraft("year", value), undefined, { min: 1885, step: 1 })}
              {numberField("Cilindrada", draft.displacementCc, (value) => updateDraft("displacementCc", value), "cc", { min: 1, step: 1 })}
              {textField("Viscosidad de aceite", draft.oilViscosity, (value) => updateDraft("oilViscosity", value))}
              {numberField("Capacidad de aceite", draft.oilCapacityLiters, (value) => updateDraft("oilCapacityLiters", value), "L", { min: 0.1, step: 0.1 })}
              {numberField("Presión delantera", draft.frontPsi, (value) => updateDraft("frontPsi", value), "PSI", { min: 1, step: 0.1 })}
              {numberField("Presión trasera", draft.rearPsi, (value) => updateDraft("rearPsi", value), "PSI", { min: 1, step: 0.1 })}
            </div>

            <div className="mt-7 border-t border-[#edf0eb] pt-6">
              <h3 className="text-sm font-semibold text-[#3d5145]">Uso de la motocicleta</h3>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {numberField("Kilometraje actual", draft.currentOdometerKm, (value) => updateDraft("currentOdometerKm", value), "km", { min: 0, step: 1 })}
                {numberField("Recorrido semanal promedio", draft.averageKmPerWeek, (value) => updateDraft("averageKmPerWeek", value), "km/sem", { min: 0, step: 0.1 })}
              </div>
            </div>

            <div className="mt-7 border-t border-[#edf0eb] pt-6">
              <h3 className="text-sm font-semibold text-[#3d5145]">Intervalos del manual</h3>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {MAINTENANCE_COMPONENTS.map((component) => (
                  <div key={component} className="rounded-xl border border-[#edf0eb] p-3.5">
                    <p className="mb-3 text-sm font-medium text-[#45564c]">{COMPONENT_LABELS[component]}</p>
                    <div className="grid grid-cols-2 gap-3">
                      {numberField("Kilómetros", draft.intervals[component].kilometers, (value) => updateInterval(component, "kilometers", value), "km", { min: 1, step: 1 })}
                      {numberField("Meses", draft.intervals[component].months, (value) => updateInterval(component, "months", value), undefined, { min: 1, step: 1 })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-7 border-t border-[#edf0eb] pt-6">
              <h3 className="text-sm font-semibold text-[#3d5145]">Último servicio por componente</h3>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {MAINTENANCE_COMPONENTS.map((component) => (
                  <div key={component} className="rounded-xl border border-[#edf0eb] p-3.5">
                    <p className="mb-3 text-sm font-medium text-[#45564c]">{COMPONENT_LABELS[component]}</p>
                    <div className="grid grid-cols-2 gap-3">
                      {numberField("Odómetro", draft.services[component].odometerKm, (value) => updateService(component, "odometerKm", value), "km", { min: 0, step: 1 })}
                      <label className="block min-w-0">
                        <span className="mb-1.5 block text-xs font-medium text-[#748178]">Fecha</span>
                        <input type="date" value={draft.services[component].serviceDate} onChange={(event) => updateService(component, "serviceDate", event.target.value)} className="h-11 w-full min-w-0 rounded-xl border border-[#dfe5df] bg-white px-2 text-xs text-[#20352b] outline-none focus:border-[#e97843] focus:ring-4 focus:ring-[#e97843]/10" />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </form>
        ) : null}

        <section className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Resumen de la motocicleta">
          <article className="rounded-2xl border border-[#e3e9e1] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between"><span className="flex size-9 items-center justify-center rounded-xl bg-[#fff1e9] text-[#e97843]"><Bike size={18} /></span><span className="text-[10px] font-bold uppercase tracking-[0.13em] text-[#9aa59f]">Tu moto</span></div>
            <p className="mt-4 truncate text-lg font-semibold tracking-[-0.03em] text-[#273b31]">{profile.brand} {profile.model}</p>
            <p className="mt-1 text-xs text-[#87938b]">{profile.year ?? "Año no indicado"}{profile.displacement_cc ? ` · ${profile.displacement_cc} cc` : ""}</p>
          </article>
          <article className="rounded-2xl border border-[#e3e9e1] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between"><span className="flex size-9 items-center justify-center rounded-xl bg-[#edf4ee] text-[#63856e]"><Gauge size={18} /></span><span className="text-[10px] font-bold uppercase tracking-[0.13em] text-[#9aa59f]">Odómetro</span></div>
            <p className="mt-4 text-lg font-semibold tracking-[-0.03em] text-[#273b31]">{profile.current_odometer_km.toLocaleString("es")} <span className="text-sm font-medium text-[#87938b]">km</span></p>
            <p className="mt-1 text-xs text-[#87938b]">Promedio {Number(profile.average_km_per_week).toLocaleString("es")} km por semana</p>
          </article>
          <article className="rounded-2xl border border-[#e3e9e1] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between"><span className="flex size-9 items-center justify-center rounded-xl bg-[#fff0eb] text-[#c45b3b]"><CircleAlert size={18} /></span><span className="text-[10px] font-bold uppercase tracking-[0.13em] text-[#9aa59f]">Atención</span></div>
            <p className="mt-4 text-lg font-semibold tracking-[-0.03em] text-[#273b31]">{urgentCount} urgente{urgentCount === 1 ? "" : "s"}</p>
            <p className="mt-1 text-xs text-[#87938b]">{upcomingCount} servicio{upcomingCount === 1 ? " próximo" : "s próximos"}</p>
          </article>
          <article className="rounded-2xl border border-[#e3e9e1] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between"><span className="flex size-9 items-center justify-center rounded-xl bg-[#f1f3ed] text-[#7a887f]"><Activity size={18} /></span><span className="text-[10px] font-bold uppercase tracking-[0.13em] text-[#9aa59f]">Plan de servicio</span></div>
            <p className="mt-4 text-lg font-semibold tracking-[-0.03em] text-[#273b31]">{profile.maintenance_items.length} componente{profile.maintenance_items.length === 1 ? "" : "s"}</p>
            <p className="mt-1 text-xs text-[#87938b]">{optimalCount} en estado óptimo</p>
          </article>
        </section>

        <div className="mt-7 grid gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(300px,0.8fr)]">
          <section className="min-w-0 rounded-[24px] border border-[#e3e9e1] bg-white p-5 shadow-sm sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#87938b]"><Activity size={14} /> Estado de mantenimiento</p>
                <h2 className="mt-2 text-lg font-semibold tracking-[-0.03em] text-[#273b31]">Tu semáforo de servicio</h2>
              </div>
              <span className="flex items-center gap-1.5 rounded-full bg-[#f3f6f2] px-2.5 py-1.5 text-[10px] font-semibold text-[#738078]"><Sparkles size={12} /> Predicción por uso</span>
            </div>

            {predictions.length === 0 ? (
              <div className="mt-6 rounded-2xl bg-[#f7f9f6] p-5 text-center">
                <Wrench size={22} className="mx-auto text-[#8b9a8f]" />
                <p className="mt-3 text-sm font-semibold text-[#45564c]">Agrega los intervalos de tu manual</p>
                <p className="mt-1 text-xs text-[#87938b]">Edita los datos de tu motocicleta para activar las predicciones.</p>
                <button type="button" onClick={() => setIsEditing(true)} className="mt-4 text-xs font-semibold text-[#d66b3c]">Editar mantenimiento <ArrowRight size={13} className="ml-1 inline" /></button>
              </div>
            ) : (
              <div className="mt-5 space-y-3">
                {predictions.map((prediction) => {
                  const status = statusPresentation(prediction.status);
                  return (
                    <article key={prediction.component} className="rounded-2xl border border-[#edf0eb] p-4 sm:p-4.5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${status.badge}`}>{status.icon}</span>
                          <div className="min-w-0">
                            <h3 className="truncate text-sm font-semibold text-[#354a3d]">{COMPONENT_LABELS[prediction.component]}</h3>
                            <p className="mt-0.5 text-xs text-[#929d95]">{prediction.kilometersRemaining.toLocaleString("es")} km restantes</p>
                          </div>
                        </div>
                        <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em] ${status.badge}`}>{status.label}</span>
                      </div>
                      <div className="mt-4 flex items-center gap-3">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#edf0eb]">
                          <div className={`h-full rounded-full transition-all ${status.bar}`} style={{ width: `${Math.min(100, prediction.wearPercentage)}%` }} />
                        </div>
                        <span className={`w-10 text-right text-xs font-bold ${status.text}`}>{Math.round(prediction.wearPercentage)}%</span>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#87938b]">
                        <span className="flex items-center gap-1.5"><CalendarDays size={13} /> Estimado: {formatDate(prediction.estimatedDueDate)}</span>
                        <span>Último servicio: {prediction.lastService ? `${prediction.lastService.odometerKm.toLocaleString("es")} km` : "Sin registrar"}</span>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
            <p className="mt-4 flex items-start gap-2 rounded-xl bg-[#f7f9f6] px-3.5 py-3 text-[11px] leading-5 text-[#849088]"><ShieldCheck size={14} className="mt-0.5 shrink-0 text-[#6b9476]" /> Las predicciones son estimaciones. Confirma los intervalos con el manual y realiza inspecciones visuales periódicas.</p>
          </section>

          <aside className="space-y-6">
            <section className="rounded-[24px] border border-[#e3e9e1] bg-white p-5 shadow-sm sm:p-6">
              <div className="flex items-start justify-between">
                <div><p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#87938b]"><Wrench size={14} /> Ficha de la moto</p><h2 className="mt-2 text-lg font-semibold text-[#273b31]">Datos técnicos</h2></div>
                <button type="button" onClick={() => setIsEditing(true)} className="flex size-8 items-center justify-center rounded-lg text-[#839087] hover:bg-[#f3f6f2]" aria-label="Editar datos técnicos"><Pencil size={15} /></button>
              </div>
              <dl className="mt-5 divide-y divide-[#edf0eb]">
                <div className="flex items-center justify-between gap-4 py-3"><dt className="text-xs text-[#849088]">Aceite recomendado</dt><dd className="text-right text-xs font-semibold text-[#42534d]">{profileData.oilViscosity ?? "No indicado"}</dd></div>
                <div className="flex items-center justify-between gap-4 py-3"><dt className="text-xs text-[#849088]">Capacidad</dt><dd className="text-right text-xs font-semibold text-[#42534d]">{profileData.oilCapacityLiters ? `${profileData.oilCapacityLiters} L` : "No indicada"}</dd></div>
                <div className="flex items-center justify-between gap-4 py-3"><dt className="text-xs text-[#849088]">Neumático delantero</dt><dd className="text-right text-xs font-semibold text-[#42534d]">{profileData.tirePressure.frontPsi ? `${profileData.tirePressure.frontPsi} PSI` : "No indicado"}</dd></div>
                <div className="flex items-center justify-between gap-4 py-3"><dt className="text-xs text-[#849088]">Neumático trasero</dt><dd className="text-right text-xs font-semibold text-[#42534d]">{profileData.tirePressure.rearPsi ? `${profileData.tirePressure.rearPsi} PSI` : "No indicado"}</dd></div>
              </dl>
            </section>

            <section className="rounded-[24px] bg-[#1f382c] p-5 text-white shadow-sm sm:p-6">
              <span className="flex size-9 items-center justify-center rounded-xl bg-white/10 text-[#f4aa82]"><Gauge size={18} /></span>
              <p className="mt-4 text-xs font-semibold uppercase tracking-[0.12em] text-white/55">Siguiente paso</p>
              <h2 className="mt-1 text-lg font-semibold tracking-[-0.025em]">Mantén tu odómetro al día</h2>
              <p className="mt-2 text-xs leading-5 text-white/65">Actualiza los kilómetros cuando quieras recalcular las fechas de servicio.</p>
              <button type="button" onClick={() => { setDraft(draftFromProfile(profile)); setIsEditing(true); window.setTimeout(() => document.getElementById("odometer-field")?.focus(), 0); }} className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl bg-white px-3.5 text-xs font-semibold text-[#294534] transition hover:bg-[#f2f5ef]">
                Actualizar odómetro <ArrowDownRight size={15} />
              </button>
            </section>

            <section className="rounded-[24px] border border-[#e3e9e1] bg-white p-5 shadow-sm sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <div><p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#87938b]"><Clock3 size={14} /> Historial</p><h2 className="mt-2 text-lg font-semibold text-[#273b31]">Servicios recientes</h2></div>
                <button type="button" onClick={() => setIsEditing(true)} aria-label="Editar historial" className="flex size-8 items-center justify-center rounded-lg text-[#839087] hover:bg-[#f3f6f2]"><Pencil size={15} /></button>
              </div>
              {profile.service_history.length > 0 ? (
                <ul className="mt-4 space-y-3">
                  {[...profile.service_history].sort((a, b) => b.serviceDate.localeCompare(a.serviceDate)).slice(0, 5).map((record) => (
                    <li key={`${record.component}-${record.serviceDate}`} className="flex items-center gap-3">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#edf4ee] text-[#63856e]"><Check size={15} /></span>
                      <span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold text-[#45564c]">{COMPONENT_LABELS[record.component]}</span><span className="mt-0.5 block text-[10px] text-[#929d95]">{record.odometerKm.toLocaleString("es")} km · {formatDate(record.serviceDate)}</span></span>
                      <ChevronRight size={15} className="text-[#b2bbb4]" />
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="mt-4 rounded-xl bg-[#f7f9f6] p-4 text-center"><p className="text-xs text-[#87938b]">Aún no registras servicios.</p><button type="button" onClick={() => setIsEditing(true)} className="mt-2 text-xs font-semibold text-[#d66b3c]">Agregar historial <ArrowRight size={13} className="ml-1 inline" /></button></div>
              )}
            </section>
          </aside>
        </div>

        <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#a0aaa3]">
          <span>© 2026 MotoCare AI · {profile.brand} {profile.model}</span>
          <span className="flex items-center gap-1.5"><ShieldCheck size={13} /> Tus datos están protegidos por tu cuenta.</span>
        </footer>
      </div>
    </main>
  );
}
