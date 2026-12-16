"use client";

import {
  ArrowRight,
  Bike,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Clock3,
  FileText,
  Gauge,
  LoaderCircle,
  ShieldCheck,
  Sparkles,
  Upload,
  Wrench,
} from "lucide-react";
import { useRef, useState, type FormEvent, type InputHTMLAttributes } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  MAINTENANCE_COMPONENTS,
  type MaintenanceComponent,
  type MaintenancePlanItem,
  type MaintenanceServiceRecord,
  type MotorcycleManualData,
} from "@/types/maintenance";

const COMPONENT_LABELS: Record<MaintenanceComponent, string> = {
  oil: "Aceite de motor",
  oil_filter: "Filtro de aceite",
  air_filter: "Filtro de aire",
  drive_kit: "Kit de arrastre",
  spark_plug: "Bujía",
  brakes: "Frenos",
  valves: "Válvulas",
};

const STEPS = [
  { number: 1, title: "Tu motocicleta", description: "Datos y manual" },
  { number: 2, title: "Tu recorrido", description: "Uso e historial" },
  { number: 3, title: "Mantenimiento", description: "Intervalos del manual" },
] as const;

interface MotorcycleDraft {
  brand: string;
  model: string;
  year: string;
  displacementCc: string;
  oilViscosity: string;
  oilCapacityLiters: string;
  frontPsi: string;
  rearPsi: string;
}

interface ServiceDraft {
  odometerKm: string;
  serviceDate: string;
}

interface IntervalDraft {
  kilometers: string;
  months: string;
}

const EMPTY_MOTORCYCLE: MotorcycleDraft = {
  brand: "",
  model: "",
  year: "",
  displacementCc: "",
  oilViscosity: "",
  oilCapacityLiters: "",
  frontPsi: "",
  rearPsi: "",
};

function createServiceDrafts(): Record<MaintenanceComponent, ServiceDraft> {
  return Object.fromEntries(
    MAINTENANCE_COMPONENTS.map((component) => [
      component,
      { odometerKm: "", serviceDate: "" },
    ]),
  ) as Record<MaintenanceComponent, ServiceDraft>;
}

function createIntervalDrafts(): Record<MaintenanceComponent, IntervalDraft> {
  return Object.fromEntries(
    MAINTENANCE_COMPONENTS.map((component) => [
      component,
      { kilometers: "", months: "" },
    ]),
  ) as Record<MaintenanceComponent, IntervalDraft>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isNullableNumber(value: unknown): value is number | null {
  return value === null || (typeof value === "number" && Number.isFinite(value));
}

function isManualData(value: unknown): value is MotorcycleManualData {
  if (!isRecord(value) || !isRecord(value.tirePressure) || !Array.isArray(value.maintenance)) {
    return false;
  }

  const validMaintenance = value.maintenance.every((item: unknown) => {
    if (!isRecord(item) || !isRecord(item.interval)) {
      return false;
    }

    const hasValidComponent = MAINTENANCE_COMPONENTS.some(
      (component) => component === item.component,
    );
    const kilometers = item.interval.kilometers;
    const months = item.interval.months;
    const validKilometers =
      kilometers === undefined ||
      (typeof kilometers === "number" && Number.isFinite(kilometers) && kilometers > 0);
    const validMonths =
      months === undefined ||
      (typeof months === "number" && Number.isInteger(months) && months > 0);

    return (
      hasValidComponent &&
      (kilometers !== undefined || months !== undefined) &&
      validKilometers &&
      validMonths
    );
  });

  return (
    typeof value.brand === "string" &&
    typeof value.model === "string" &&
    isNullableNumber(value.year) &&
    isNullableNumber(value.displacementCc) &&
    (typeof value.oilViscosity === "string" || value.oilViscosity === null) &&
    isNullableNumber(value.oilCapacityLiters) &&
    isNullableNumber(value.tirePressure.frontPsi) &&
    isNullableNumber(value.tirePressure.rearPsi) &&
    validMaintenance
  );
}

function toOptionalNumber(value: string): number | null {
  return value.trim() === "" ? null : Number(value);
}

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  suffix?: string;
}

function FormField({ label, suffix, className = "", ...inputProps }: FieldProps) {
  return (
    <label className="block min-w-0">
      {label ? <span className="mb-2 block text-sm font-medium text-[#42534d]">{label}</span> : null}
      <span className="relative block">
        <input
          {...inputProps}
          className={`h-12 w-full rounded-xl border border-[#dfe5df] bg-white px-3.5 text-[15px] text-[#172a24] outline-none transition placeholder:text-[#a3ada7] hover:border-[#bac8bf] focus:border-[#e77742] focus:ring-4 focus:ring-[#e77742]/10 disabled:bg-[#f4f6f3] ${suffix ? "pr-14" : ""} ${className}`}
        />
        {suffix ? (
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-medium text-[#89958e]">
            {suffix}
          </span>
        ) : null}
      </span>
    </label>
  );
}

export default function OnboardingPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState(1);
  const [motorcycle, setMotorcycle] = useState<MotorcycleDraft>(EMPTY_MOTORCYCLE);
  const [currentOdometerKm, setCurrentOdometerKm] = useState("");
  const [averageKmPerWeek, setAverageKmPerWeek] = useState("");
  const [serviceHistory, setServiceHistory] = useState(createServiceDrafts);
  const [maintenanceIntervals, setMaintenanceIntervals] = useState(createIntervalDrafts);
  const [selectedFileName, setSelectedFileName] = useState("");
  const [isParsing, setIsParsing] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [isSaved, setIsSaved] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const registeredServiceCount = MAINTENANCE_COMPONENTS.filter((component) => {
    const record = serviceHistory[component];
    return Boolean(record.odometerKm.trim() && record.serviceDate);
  }).length;

  function updateMotorcycle<K extends keyof MotorcycleDraft>(field: K, value: string) {
    setMotorcycle((current) => ({ ...current, [field]: value }));
    setIsSaved(false);
  }

  function updateService(
    component: MaintenanceComponent,
    field: keyof ServiceDraft,
    value: string,
  ) {
    setServiceHistory((current) => ({
      ...current,
      [component]: { ...current[component], [field]: value },
    }));
    setIsSaved(false);
  }

  function updateInterval(
    component: MaintenanceComponent,
    field: keyof IntervalDraft,
    value: string,
  ) {
    setMaintenanceIntervals((current) => ({
      ...current,
      [component]: { ...current[component], [field]: value },
    }));
    setIsSaved(false);
  }

  function applyManualData(data: MotorcycleManualData) {
    setMotorcycle({
      brand: data.brand,
      model: data.model,
      year: data.year?.toString() ?? "",
      displacementCc: data.displacementCc?.toString() ?? "",
      oilViscosity: data.oilViscosity ?? "",
      oilCapacityLiters: data.oilCapacityLiters?.toString() ?? "",
      frontPsi: data.tirePressure.frontPsi?.toString() ?? "",
      rearPsi: data.tirePressure.rearPsi?.toString() ?? "",
    });

    const updatedIntervals = createIntervalDrafts();
    for (const item of data.maintenance) {
      updatedIntervals[item.component] = {
        kilometers: item.interval.kilometers?.toString() ?? "",
        months: item.interval.months?.toString() ?? "",
      };
    }
    setMaintenanceIntervals(updatedIntervals);
    setIsSaved(false);
  }

  async function handlePdfSelection(file: File | undefined) {
    if (!file) {
      return;
    }

    setErrorMessage("");
    setIsSaved(false);

    if (file.type && file.type !== "application/pdf") {
      setErrorMessage("Selecciona un archivo PDF para continuar.");
      return;
    }

    if (file.size === 0 || file.size > 4 * 1024 * 1024) {
      setErrorMessage("El PDF debe pesar 4 MB o menos y no estar vacío.");
      return;
    }

    setIsParsing(true);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/parse-manual", {
        method: "POST",
        body: formData,
      });
      const payload: unknown = await response.json();

      if (!response.ok) {
        const apiMessage =
          isRecord(payload) && typeof payload.error === "string"
            ? payload.error
            : "No se pudo analizar el manual.";
        throw new Error(apiMessage);
      }

      if (!isRecord(payload) || !isManualData(payload.data)) {
        throw new Error("La respuesta de lectura del manual no tiene un formato válido.");
      }

      applyManualData(payload.data);
      setSelectedFileName(file.name);
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Ocurrió un error al procesar el manual. Inténtalo de nuevo.",
      );
    } finally {
      setIsParsing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  function makeMaintenanceItems(): MaintenancePlanItem[] {
    return MAINTENANCE_COMPONENTS.flatMap((component) => {
      const draft = maintenanceIntervals[component];
      const kilometers = draft.kilometers.trim() ? Number(draft.kilometers) : undefined;
      const months = draft.months.trim() ? Number(draft.months) : undefined;

      if (kilometers === undefined && months === undefined) {
        return [];
      }

      return [{ component, interval: { kilometers, months } }];
    });
  }

  function makeServiceRecords(): MaintenanceServiceRecord[] {
    return MAINTENANCE_COMPONENTS.flatMap((component) => {
      const draft = serviceHistory[component];
      if (!draft.odometerKm.trim() || !draft.serviceDate) {
        return [];
      }

      return [
        {
          component,
          odometerKm: Number(draft.odometerKm),
          serviceDate: draft.serviceDate,
        },
      ];
    });
  }

  async function saveProfile(): Promise<void> {
    const incompleteService = MAINTENANCE_COMPONENTS.find((component) => {
      const draft = serviceHistory[component];
      return Boolean(draft.odometerKm.trim()) !== Boolean(draft.serviceDate);
    });

    if (incompleteService) {
      setErrorMessage(
        `Completa el kilometraje y la fecha del último servicio de ${COMPONENT_LABELS[incompleteService]}, o deja ambos vacíos.`,
      );
      return;
    }

    const serviceAfterCurrentOdometer = MAINTENANCE_COMPONENTS.find((component) => {
      const record = serviceHistory[component];
      return record.odometerKm.trim() && Number(record.odometerKm) > Number(currentOdometerKm);
    });

    if (serviceAfterCurrentOdometer) {
      setErrorMessage(
        `El kilometraje del último servicio de ${COMPONENT_LABELS[serviceAfterCurrentOdometer]} no puede superar el kilometraje actual.`,
      );
      return;
    }

    const maintenanceItems = makeMaintenanceItems();
    const serviceRecords = makeServiceRecords();
    const manualData: MotorcycleManualData = {
      brand: motorcycle.brand.trim(),
      model: motorcycle.model.trim(),
      year: toOptionalNumber(motorcycle.year),
      displacementCc: toOptionalNumber(motorcycle.displacementCc),
      oilViscosity: motorcycle.oilViscosity.trim() || null,
      oilCapacityLiters: toOptionalNumber(motorcycle.oilCapacityLiters),
      tirePressure: {
        frontPsi: toOptionalNumber(motorcycle.frontPsi),
        rearPsi: toOptionalNumber(motorcycle.rearPsi),
      },
      maintenance: maintenanceItems,
    };
    setIsSaving(true);
    try {
      const supabase = createClient();
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) {
        router.replace("/auth?next=%2Fonboarding");
        return;
      }

      const { error } = await supabase.from("motorcycle_profiles").upsert(
        {
          user_id: userData.user.id,
          brand: manualData.brand,
          model: manualData.model,
          year: manualData.year,
          displacement_cc: manualData.displacementCc,
          oil_viscosity: manualData.oilViscosity,
          oil_capacity_liters: manualData.oilCapacityLiters,
          tire_pressure_front_psi: manualData.tirePressure.frontPsi,
          tire_pressure_rear_psi: manualData.tirePressure.rearPsi,
          current_odometer_km: Number(currentOdometerKm),
          average_km_per_week: Number(averageKmPerWeek),
          maintenance_items: maintenanceItems,
          service_history: serviceRecords,
        },
        { onConflict: "user_id" },
      );

      if (error) {
        throw error;
      }

      setErrorMessage("");
      setIsSaved(true);
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error
          ? `No se pudo guardar en Supabase: ${error.message}`
          : "No se pudo guardar en Supabase. Revisa la configuración e inténtalo de nuevo.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  function handleStepSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");

    if (!event.currentTarget.reportValidity()) {
      return;
    }

    if (step < 3) {
      setStep((current) => current + 1);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    void saveProfile();
  }

  function goBack() {
    setErrorMessage("");
    setStep((current) => Math.max(1, current - 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <main className="min-h-screen bg-[#f4f5f1] text-[#172a24]">
      <header className="border-b border-[#e4e9e3] bg-white/85">
        <div className="mx-auto flex h-[68px] max-w-[1440px] items-center justify-between px-4 sm:px-7 lg:px-10">
          <a href="/onboarding" className="flex items-center gap-2.5" aria-label="MotoCare AI, inicio">
            <span className="flex size-9 items-center justify-center rounded-xl bg-[#e97843] text-white shadow-sm shadow-[#e97843]/20">
              <Wrench size={19} strokeWidth={2.2} />
            </span>
            <span className="text-[17px] font-bold tracking-[-0.04em] text-[#1d3029]">
              MotoCare <span className="text-[#e97843]">AI</span>
            </span>
          </a>
          <div className="hidden items-center gap-2 rounded-full bg-[#f2f6f1] px-3.5 py-2 text-xs font-medium text-[#64766c] sm:flex">
            <ShieldCheck size={15} className="text-[#5b8d70]" />
            <span>Tu información se guarda de forma segura en tu cuenta</span>
          </div>
          <span className="flex items-center gap-1.5 text-xs font-semibold text-[#738078] sm:hidden">
            <ShieldCheck size={15} className="text-[#5b8d70]" /> Cuenta
          </span>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1440px] gap-8 px-4 pb-12 pt-7 sm:px-7 sm:pt-10 lg:grid-cols-[270px_minmax(0,1fr)] lg:gap-14 lg:px-10 lg:pt-12">
        <aside className="lg:sticky lg:top-10 lg:h-fit">
          <div className="mb-5 lg:mb-8">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#e97843]">Configuración inicial</p>
            <h1 className="mt-2 text-[26px] font-semibold leading-tight tracking-[-0.045em] text-[#1d3029] sm:text-[30px]">
              Tu moto, bajo control.
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-[#718078]">
              Cuéntanos un poco sobre tu motocicleta para crear un plan de mantenimiento a tu ritmo.
            </p>
          </div>

          <nav aria-label="Progreso de configuración" className="mb-6 lg:mb-0">
            <ol className="grid grid-cols-3 gap-2 lg:block lg:space-y-1">
              {STEPS.map((item) => {
                const isCurrent = step === item.number;
                const isComplete = step > item.number || isSaved;
                return (
                  <li key={item.number}>
                    <div
                      className={`flex h-full items-center gap-3 rounded-xl px-2 py-2.5 transition lg:gap-3.5 lg:px-3 ${
                        isCurrent
                          ? "bg-white shadow-sm ring-1 ring-[#e6ebe5]"
                          : "lg:bg-transparent"
                      }`}
                      aria-current={isCurrent ? "step" : undefined}
                    >
                      <span
                        className={`flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                          isComplete
                            ? "bg-[#e97843] text-white"
                            : isCurrent
                              ? "bg-[#1d3029] text-white"
                              : "bg-[#e8ede7] text-[#87938c]"
                        }`}
                      >
                        {isComplete ? <Check size={15} strokeWidth={2.5} /> : `0${item.number}`}
                      </span>
                      <span className="min-w-0">
                        <span className={`block truncate text-xs font-semibold sm:text-sm ${isCurrent ? "text-[#1d3029]" : "text-[#738078]"}`}>
                          {item.title}
                        </span>
                        <span className="hidden text-xs text-[#9aa59f] lg:block">{item.description}</span>
                      </span>
                    </div>
                  </li>
                );
              })}
            </ol>
          </nav>

          <div className="mt-8 hidden rounded-2xl bg-[#e8eee7] p-4 lg:block">
            <div className="mb-3 flex size-9 items-center justify-center rounded-xl bg-white text-[#63856e]">
              <Sparkles size={18} />
            </div>
            <p className="text-sm font-semibold text-[#2e473a]">Un plan hecho para ti</p>
            <p className="mt-1 text-xs leading-5 text-[#718078]">
              Usamos tus recorridos semanales para estimar cuándo tocará cada servicio.
            </p>
          </div>
        </aside>

        <section className="min-w-0">
          {isSaved ? (
            <div className="mx-auto max-w-3xl rounded-[28px] border border-[#e3e9e1] bg-white p-6 shadow-[0_20px_70px_-48px_rgba(27,54,39,0.28)] sm:p-10">
              <div className="flex size-14 items-center justify-center rounded-2xl bg-[#eaf4ec] text-[#548264]">
                <CircleCheck size={29} strokeWidth={1.8} />
              </div>
              <p className="mt-6 text-xs font-bold uppercase tracking-[0.15em] text-[#5b8d70]">Perfil configurado</p>
              <h2 className="mt-2 text-2xl font-semibold tracking-[-0.04em] text-[#1d3029] sm:text-3xl">
                {motorcycle.brand} {motorcycle.model} está lista.
              </h2>
              <p className="mt-3 max-w-lg text-sm leading-6 text-[#718078]">
                Guardamos tu configuración en tu cuenta. Ya puedes ver el tablero predictivo y editar tus datos cuando quieras.
              </p>
              <button
                type="button"
                onClick={() => router.replace("/dashboard")}
                className="mt-7 inline-flex h-11 items-center gap-2 rounded-xl bg-[#e97843] px-4 text-sm font-semibold text-white transition hover:bg-[#d96735]"
              >
                Ir a mi dashboard <ArrowRight size={16} />
              </button>
            </div>
          ) : (
            <form onSubmit={handleStepSubmit} noValidate={false}>
              <div className="mb-4 flex items-center justify-between px-1">
                <div>
                  <p className="text-xs font-semibold text-[#96a199]">PASO 0{step} DE 03</p>
                  <h2 className="mt-1 text-lg font-semibold tracking-[-0.025em] text-[#273b31]">
                    {STEPS[step - 1].title}
                  </h2>
                </div>
                <span className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-[#6d7b73] ring-1 ring-[#e6ebe5]">
                  {step === 1 ? "2 min" : step === 2 ? "3 min" : "1 min"}
                </span>
              </div>

              <div className="overflow-hidden rounded-[24px] border border-[#e5e9e3] bg-white shadow-[0_20px_70px_-48px_rgba(27,54,39,0.26)] sm:rounded-[28px]">
                {step === 1 ? (
                  <div className="p-5 sm:p-8 lg:p-9">
                    <div className="mb-6 flex items-start gap-3.5">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#fff1e9] text-[#e97843]">
                        <Bike size={21} />
                      </span>
                      <div>
                        <h3 className="text-base font-semibold text-[#25382f]">Identifiquemos tu motocicleta</h3>
                        <p className="mt-1 text-sm leading-5 text-[#849088]">Puedes cargar el manual o ingresar los datos manualmente.</p>
                      </div>
                    </div>

                    <label
                      htmlFor="manual-pdf"
                      className={`group flex cursor-pointer flex-col items-center rounded-2xl border border-dashed px-4 py-5 text-center transition sm:flex-row sm:gap-4 sm:px-5 sm:text-left ${
                        isParsing
                          ? "border-[#e97843]/50 bg-[#fff9f5]"
                          : "border-[#d9e2d9] bg-[#f8faf7] hover:border-[#e97843]/60 hover:bg-[#fffaf6]"
                      }`}
                    >
                      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white text-[#e97843] shadow-sm ring-1 ring-[#edf0eb]">
                        {isParsing ? (
                          <LoaderCircle size={21} className="animate-spin" />
                        ) : (
                          <Upload size={20} />
                        )}
                      </span>
                      <span className="mt-3 min-w-0 flex-1 sm:mt-0">
                        <span className="block text-sm font-semibold text-[#34483c]">
                          {isParsing ? "Leyendo el manual con IA…" : selectedFileName || "Carga el manual de tu moto"}
                        </span>
                        <span className="mt-1 block text-xs leading-5 text-[#87938b]">
                          {isParsing
                            ? "Puede tardar unos segundos. No cierres esta página."
                            : "PDF hasta 4 MB · Gemini lee el manual; MotoCare no guarda el archivo"}
                        </span>
                      </span>
                      {!isParsing ? (
                        <span className="mt-3 rounded-lg border border-[#e2e8e0] bg-white px-3 py-2 text-xs font-semibold text-[#52655a] sm:mt-0">
                          Elegir PDF
                        </span>
                      ) : null}
                      <input
                        ref={fileInputRef}
                        id="manual-pdf"
                        type="file"
                        accept="application/pdf,.pdf"
                        className="sr-only"
                        disabled={isParsing}
                        onChange={(event) => void handlePdfSelection(event.currentTarget.files?.[0])}
                      />
                    </label>

                    <div className="my-6 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#a2aca5]">
                      <span className="h-px flex-1 bg-[#edf0eb]" />
                      <span>o ingresa los datos</span>
                      <span className="h-px flex-1 bg-[#edf0eb]" />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <FormField
                        label="Marca"
                        placeholder="Ej. Honda"
                        autoComplete="organization"
                        required
                        maxLength={60}
                        value={motorcycle.brand}
                        onChange={(event) => updateMotorcycle("brand", event.target.value)}
                      />
                      <FormField
                        label="Modelo"
                        placeholder="Ej. CB 190R"
                        required
                        maxLength={80}
                        value={motorcycle.model}
                        onChange={(event) => updateMotorcycle("model", event.target.value)}
                      />
                      <FormField
                        label="Año"
                        placeholder="2024"
                        type="number"
                        min={1885}
                        max={2100}
                        step={1}
                        inputMode="numeric"
                        value={motorcycle.year}
                        onChange={(event) => updateMotorcycle("year", event.target.value)}
                      />
                      <FormField
                        label="Cilindrada"
                        placeholder="190"
                        suffix="cc"
                        type="number"
                        min={1}
                        step={1}
                        inputMode="numeric"
                        value={motorcycle.displacementCc}
                        onChange={(event) => updateMotorcycle("displacementCc", event.target.value)}
                      />
                    </div>

                    <div className="my-7 h-px bg-[#edf0eb]" />
                    <div className="mb-4 flex items-center gap-2">
                      <Wrench size={16} className="text-[#7c8a80]" />
                      <h3 className="text-sm font-semibold text-[#42534d]">Datos técnicos <span className="font-normal text-[#9aa59f]">· opcionales</span></h3>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <FormField
                        label="Viscosidad del aceite"
                        placeholder="10W-40"
                        value={motorcycle.oilViscosity}
                        onChange={(event) => updateMotorcycle("oilViscosity", event.target.value)}
                      />
                      <FormField
                        label="Capacidad de aceite"
                        placeholder="1.2"
                        suffix="litros"
                        type="number"
                        min={0.1}
                        step="0.1"
                        inputMode="decimal"
                        value={motorcycle.oilCapacityLiters}
                        onChange={(event) => updateMotorcycle("oilCapacityLiters", event.target.value)}
                      />
                      <FormField
                        label="Presión delantera"
                        placeholder="29"
                        suffix="PSI"
                        type="number"
                        min={1}
                        step="0.1"
                        inputMode="decimal"
                        value={motorcycle.frontPsi}
                        onChange={(event) => updateMotorcycle("frontPsi", event.target.value)}
                      />
                      <FormField
                        label="Presión trasera"
                        placeholder="33"
                        suffix="PSI"
                        type="number"
                        min={1}
                        step="0.1"
                        inputMode="decimal"
                        value={motorcycle.rearPsi}
                        onChange={(event) => updateMotorcycle("rearPsi", event.target.value)}
                      />
                    </div>
                  </div>
                ) : null}

                {step === 2 ? (
                  <div className="p-5 sm:p-8 lg:p-9">
                    <div className="mb-6 flex items-start gap-3.5">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#edf4ee] text-[#63856e]">
                        <Gauge size={21} />
                      </span>
                      <div>
                        <h3 className="text-base font-semibold text-[#25382f]">¿Cuánto y cómo la usas?</h3>
                        <p className="mt-1 text-sm leading-5 text-[#849088]">Con estos datos estimamos el desgaste y la fecha de cada servicio.</p>
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <FormField
                        label="Kilometraje actual"
                        placeholder="12,450"
                        suffix="km"
                        type="number"
                        min={0}
                        step={1}
                        inputMode="numeric"
                        required
                        value={currentOdometerKm}
                        onChange={(event) => {
                          setCurrentOdometerKm(event.target.value);
                          setIsSaved(false);
                        }}
                      />
                      <FormField
                        label="Recorrido promedio semanal"
                        placeholder="180"
                        suffix="km / sem."
                        type="number"
                        min={0}
                        step="0.1"
                        inputMode="decimal"
                        required
                        value={averageKmPerWeek}
                        onChange={(event) => {
                          setAverageKmPerWeek(event.target.value);
                          setIsSaved(false);
                        }}
                      />
                    </div>

                    <div className="mt-8 border-t border-[#edf0eb] pt-6">
                      <div className="mb-4 flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <CalendarDays size={16} className="text-[#7c8a80]" />
                            <h3 className="text-sm font-semibold text-[#42534d]">Últimos servicios</h3>
                          </div>
                          <p className="mt-1 text-xs leading-5 text-[#929d95]">Opcional · completa kilometraje y fecha, o deja ambos vacíos.</p>
                        </div>
                        <span className="hidden rounded-lg bg-[#f5f7f4] px-2.5 py-1.5 text-[10px] font-semibold text-[#87938b] sm:inline-flex">
                          {registeredServiceCount} de 7 registrados
                        </span>
                      </div>

                      <div className="space-y-2">
                        {MAINTENANCE_COMPONENTS.map((component) => (
                          <div key={component} className="grid gap-3 rounded-xl border border-[#edf0eb] p-3 sm:grid-cols-[minmax(0,1fr)_150px_170px] sm:items-center">
                            <span className="text-sm font-medium text-[#45564c]">{COMPONENT_LABELS[component]}</span>
                            <FormField
                              aria-label={`Kilometraje del último servicio: ${COMPONENT_LABELS[component]}`}
                              placeholder="Kilometraje"
                              suffix="km"
                              type="number"
                              min={0}
                              step={1}
                              inputMode="numeric"
                              value={serviceHistory[component].odometerKm}
                              onChange={(event) => updateService(component, "odometerKm", event.target.value)}
                              className="h-10 text-sm"
                              label=""
                            />
                            <FormField
                              aria-label={`Fecha del último servicio: ${COMPONENT_LABELS[component]}`}
                              type="date"
                              value={serviceHistory[component].serviceDate}
                              onChange={(event) => updateService(component, "serviceDate", event.target.value)}
                              className="h-10 text-sm"
                              label=""
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : null}

                {step === 3 ? (
                  <div className="p-5 sm:p-8 lg:p-9">
                    <div className="mb-6 flex items-start gap-3.5">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#fff1e9] text-[#e97843]">
                        <Clock3 size={21} />
                      </span>
                      <div>
                        <h3 className="text-base font-semibold text-[#25382f]">Intervalos de mantenimiento</h3>
                        <p className="mt-1 text-sm leading-5 text-[#849088]">Revisa los datos extraídos del manual o agrega tus propios intervalos. Puedes dejar en blanco lo que no aplique.</p>
                      </div>
                    </div>

                    {selectedFileName ? (
                      <div className="mb-4 flex items-center gap-2 rounded-xl bg-[#f3f7f2] px-3.5 py-3 text-xs text-[#587362]">
                        <FileText size={16} />
                        <span className="min-w-0 flex-1 truncate font-medium">{selectedFileName}</span>
                        <span className="inline-flex items-center gap-1 font-semibold"><Check size={13} /> Revisado</span>
                      </div>
                    ) : null}

                    <div className="mb-2 hidden grid-cols-[minmax(0,1fr)_minmax(0,190px)_minmax(0,190px)] gap-3 px-3 text-[10px] font-bold uppercase tracking-[0.12em] text-[#9aa59f] sm:grid">
                      <span>Componente</span>
                      <span>Cada kilómetros</span>
                      <span>Cada meses</span>
                    </div>
                    <div className="space-y-2">
                      {MAINTENANCE_COMPONENTS.map((component) => (
                        <div key={component} className="grid gap-3 rounded-xl border border-[#edf0eb] p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,190px)_minmax(0,190px)] sm:items-center">
                          <div className="flex items-center gap-2.5">
                            <span className="flex size-8 items-center justify-center rounded-lg bg-[#f5f7f4] text-[#718078]">
                              <Wrench size={15} />
                            </span>
                            <span className="text-sm font-medium text-[#45564c]">{COMPONENT_LABELS[component]}</span>
                          </div>
                          <FormField
                            label="Cada kilómetros"
                            placeholder="Ej. 3,000"
                            suffix="km"
                            type="number"
                            min={1}
                            step={1}
                            inputMode="numeric"
                            value={maintenanceIntervals[component].kilometers}
                            onChange={(event) => updateInterval(component, "kilometers", event.target.value)}
                            className="h-10 text-sm"
                          />
                          <FormField
                            label="Cada meses"
                            placeholder="Ej. 6"
                            suffix="meses"
                            type="number"
                            min={1}
                            step={1}
                            inputMode="numeric"
                            value={maintenanceIntervals[component].months}
                            onChange={(event) => updateInterval(component, "months", event.target.value)}
                            className="h-10 text-sm"
                          />
                        </div>
                      ))}
                    </div>
                    <p className="mt-4 flex items-start gap-2 text-xs leading-5 text-[#87938b]">
                      <ShieldCheck size={15} className="mt-0.5 shrink-0 text-[#6b9476]" />
                      Si un mantenimiento tiene límite por kilómetros y por tiempo, se tomará el que llegue primero.
                    </p>
                  </div>
                ) : null}

                {errorMessage ? (
                  <div role="alert" className="mx-5 mb-2 rounded-xl border border-[#f1d2c7] bg-[#fff6f2] px-4 py-3 text-sm text-[#9a4f35] sm:mx-8 lg:mx-9">
                    {errorMessage}
                  </div>
                ) : null}

                <div className="flex items-center justify-between gap-3 border-t border-[#edf0eb] bg-[#fcfdfb] px-5 py-4 sm:px-8 lg:px-9">
                  {step > 1 ? (
                    <button
                      type="button"
                      onClick={goBack}
                      className="inline-flex h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-[#68776e] transition hover:bg-[#f1f4ef] hover:text-[#304438]"
                    >
                      <ChevronLeft size={17} /> Atrás
                    </button>
                  ) : (
                    <p className="hidden items-center gap-1.5 text-xs text-[#98a39b] sm:flex">
                      <ShieldCheck size={14} /> Tus datos son tuyos
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={isParsing || isSaving}
                    className="ml-auto inline-flex h-11 items-center gap-2 rounded-xl bg-[#e97843] px-5 text-sm font-semibold text-white shadow-sm shadow-[#e97843]/20 transition hover:bg-[#d96735] focus:outline-none focus:ring-4 focus:ring-[#e97843]/20 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {step === 3 ? (isSaving ? "Guardando…" : "Guardar mi motocicleta") : "Continuar"}
                    {step === 3 ? <Check size={16} /> : <ChevronRight size={17} />}
                  </button>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-center gap-2 text-xs text-[#97a29a]">
                <span className="flex size-5 items-center justify-center rounded-full bg-white text-[#7b8b7f] ring-1 ring-[#e7ebe5]"><Gauge size={12} /></span>
                <span>Configuración rápida · solo los datos necesarios</span>
              </div>
            </form>
          )}
        </section>
      </div>

      <footer className="mx-auto flex max-w-[1440px] items-center justify-between px-4 pb-6 text-[11px] text-[#a0aaa3] sm:px-7 lg:px-10">
        <span>© 2026 MotoCare AI</span>
        <span className="hidden items-center gap-1.5 sm:flex"><ShieldCheck size={13} /> Mantenimiento más inteligente, viajes más tranquilos.</span>
      </footer>
    </main>
  );
}
