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

export class GeminiConfigurationError extends Error {
  constructor() {
    super("GEMINI_API_KEY is not configured.");
    this.name = "GeminiConfigurationError";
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
  const model = client.getGenerativeModel({
    model: "gemini-2.5-flash",
    generationConfig: {
      responseMimeType: "application/json",
      temperature: 0,
    },
  });

  const pdfBase64 = Buffer.from(await pdf.arrayBuffer()).toString("base64");
  const result = await model.generateContent([
    {
      inlineData: {
        mimeType: "application/pdf",
        data: pdfBase64,
      },
    },
    { text: MANUAL_EXTRACTION_PROMPT },
  ]);

  const parsedJson: unknown = JSON.parse(result.response.text());
  return motorcycleManualSchema.parse(parsedJson);
}
