import { GoogleGenerativeAI } from "@google/generative-ai";
import { z } from "zod";
import {
  MAINTENANCE_COMPONENTS,
  type MotorcycleManualData,
} from "@/types/maintenance";

const maintenanceItemSchema = z
  .object({
    component: z.enum(MAINTENANCE_COMPONENTS),
    interval: z
      .object({
        kilometers: z.number().positive().optional(),
        months: z.number().int().positive().optional(),
      })
      .strict()
      .refine(
        (interval) =>
          interval.kilometers !== undefined || interval.months !== undefined,
        "An interval must include kilometers, months, or both.",
      ),
  })
  .strict();

const motorcycleManualSchema = z
  .object({
    brand: z.string().trim().min(1),
    model: z.string().trim().min(1),
    year: z.number().int().min(1885).max(2100).nullable(),
    displacementCc: z.number().positive().nullable(),
    oilViscosity: z.string().trim().nullable(),
    oilCapacityLiters: z.number().positive().nullable(),
    tirePressure: z
      .object({
        frontPsi: z.number().positive().nullable(),
        rearPsi: z.number().positive().nullable(),
      })
      .strict(),
    maintenance: z.array(maintenanceItemSchema).max(100),
  })
  .strict();

const MANUAL_EXTRACTION_PROMPT = `Analiza el manual PDF de una motocicleta y extrae únicamente datos que estén respaldados por el documento. Devuelve un solo objeto JSON válido, sin Markdown ni texto adicional, con esta estructura exacta:
{
  "brand": "string",
  "model": "string",
  "year": 2024,
  "displacementCc": 150,
  "oilViscosity": "10W-40",
  "oilCapacityLiters": 1.2,
  "tirePressure": { "frontPsi": 29, "rearPsi": 33 },
  "maintenance": [
    { "component": "oil", "interval": { "kilometers": 3000, "months": 6 } }
  ]
}

Reglas:
- Para un dato técnico que no aparezca o no pueda leerse con seguridad, usa null. Para brand o model no identificados, usa "No identificado".
- La presión se expresa en PSI; convierte el valor solo si el manual indica explícitamente otra unidad. Usa null si no puedes determinarla.
- La capacidad de aceite debe ser la cantidad indicada para un cambio rutinario, no una capacidad en seco, salvo que el manual solo proporcione esa cifra; en ese caso usa null.
- Incluye en maintenance solo componentes con intervalos explícitos. Usa únicamente estos identificadores: ${MAINTENANCE_COMPONENTS.join(", ")}.
- En cada interval incluye kilometers, months o ambos cuando el manual indique esos límites. Los kilómetros deben ser números y los meses enteros. Omite claves de intervalo desconocidas; no inventes intervalos.
- Normaliza los intervalos de distancia a kilómetros. Conserva los valores numéricos.
- No agregues propiedades que no estén en la estructura solicitada.`;

const GEMINI_MODEL_CANDIDATES = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-flash-latest",
] as const;

export class GeminiConfigurationError extends Error {
  constructor() {
    super("GEMINI_API_KEY is not configured.");
    this.name = "GeminiConfigurationError";
  }
}

export type GeminiManualFailureKind =
  | "invalid_key"
  | "invalid_response"
  | "invalid_request"
  | "provider_unavailable"
  | "unknown";

export class GeminiManualError extends Error {
  constructor(
    public readonly kind: GeminiManualFailureKind,
    public readonly providerStatus?: number,
  ) {
    super(`Gemini manual extraction failed: ${kind}`);
    this.name = "GeminiManualError";
  }
}

export async function extractMotorcycleDataFromPdf(
  pdf: File,
): Promise<MotorcycleManualData> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new GeminiConfigurationError();
  }

    const client = new GoogleGenerativeAI(apiKey);
  const pdfBase64 = Buffer.from(await pdf.arrayBuffer()).toString("base64");
  try {
    let response: Awaited<ReturnType<ReturnType<typeof client.getGenerativeModel>["generateContent"]>>["response"] | undefined;
    let lastFailure: unknown;

    for (const modelName of GEMINI_MODEL_CANDIDATES) {
      try {
        const model = client.getGenerativeModel({
          model: modelName,
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0,
          },
        });
        const result = await model.generateContent([
          {
            inlineData: {
              mimeType: "application/pdf",
              data: pdfBase64,
            },
          },
          { text: MANUAL_EXTRACTION_PROMPT },
        ]);
        response = result.response;
        break;
      } catch (error: unknown) {
        lastFailure = error;
        if (
          typeof error !== "object" ||
          error === null ||
          !("status" in error) ||
          (error.status !== 404 && error.status !== 503)
        ) {
          throw error;
        }
      }
    }

    if (!response) {
      throw lastFailure ?? new Error("No supported Gemini model is available.");
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(response.text());
    } catch {
      throw new GeminiManualError("invalid_response");
    }

    const validatedData = motorcycleManualSchema.safeParse(parsedJson);
    if (!validatedData.success) {
      throw new GeminiManualError("invalid_response");
    }

    return validatedData.data;
  } catch (error: unknown) {
    if (error instanceof GeminiManualError) {
      throw error;
    }

    if (typeof error === "object" && error !== null && "status" in error) {
      const status = error.status;
      const errorDetails = "errorDetails" in error ? error.errorDetails : undefined;
      const errorReasons = Array.isArray(errorDetails)
        ? errorDetails
            .map((detail) =>
              typeof detail === "object" && detail !== null && "reason" in detail
                ? detail.reason
                : undefined,
            )
            .filter((reason): reason is string => typeof reason === "string")
        : [];

      if (
        errorReasons.some((reason) =>
          /API_KEY_INVALID|SERVICE_DISABLED|API_KEY_SERVICE_BLOCKED/i.test(reason),
        )
      ) {
        throw new GeminiManualError("invalid_key", typeof status === "number" ? status : undefined);
      }

      if (typeof status === "number") {
        if (status === 400 || status === 413 || status === 415) {
          throw new GeminiManualError("invalid_request", status);
        }
        if (status === 401 || status === 403 || status === 404 || status === 429 || status >= 500) {
          throw new GeminiManualError("provider_unavailable", status);
        }
      }
    }

    throw new GeminiManualError("unknown");
  }
}
