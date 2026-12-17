import {
  extractMotorcycleDataFromPdf,
  GeminiConfigurationError,
  GeminiManualError,
} from "@/lib/gemini";
import { metric } from "@vercel/functions";

const MAX_PDF_SIZE_BYTES = 4 * 1024 * 1024;
const MAX_MULTIPART_OVERHEAD_BYTES = 128 * 1024;

function jsonError(message: string, status: number): Response {
  return Response.json({ error: message }, { status });
}

export async function POST(request: Request): Promise<Response> {
  const startedAt = performance.now();
  let outcome = "error";
  const contentLength = Number(request.headers.get("content-length"));
  if (
    Number.isFinite(contentLength) &&
    contentLength > MAX_PDF_SIZE_BYTES + MAX_MULTIPART_OVERHEAD_BYTES
  ) {
    return jsonError("El archivo supera el límite de 4 MB compatible con Vercel.", 413);
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonError("La solicitud debe ser multipart/form-data válida.", 400);
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return jsonError('Falta el archivo PDF en el campo "file".', 400);
  }

  if (file.size === 0) {
    return jsonError("El archivo está vacío.", 400);
  }

  if (file.size > MAX_PDF_SIZE_BYTES) {
    return jsonError("El archivo supera el límite de 4 MB compatible con Vercel.", 413);
  }

  if (file.type && file.type !== "application/pdf") {
    return jsonError("El archivo debe ser un PDF.", 415);
  }

  const pdfHeader = await file.slice(0, 1024).text();
  if (!pdfHeader.includes("%PDF-")) {
    return jsonError("El archivo no tiene una firma PDF válida.", 415);
  }

  try {
    const manualData = await extractMotorcycleDataFromPdf(file);
    outcome = "success";
    return Response.json({ data: manualData });
  } catch (error: unknown) {
    if (error instanceof GeminiConfigurationError) {
      outcome = "configuration_error";
      return jsonError("El servicio de lectura de manuales no está configurado.", 503);
    }

    if (error instanceof GeminiManualError) {
      console.error("[manual-parse] Gemini request failed", {
        kind: error.kind,
        providerStatus: error.providerStatus,
      });

      if (error.kind === "provider_unavailable" && error.providerStatus === 429) {
        outcome = "quota_error";
        return jsonError(
          "Gemini alcanzó su cuota disponible. Revisa la cuota y facturación de Google AI Studio e inténtalo más tarde.",
          429,
        );
      }

      if (error.kind === "provider_unavailable" && error.providerStatus === 503) {
        outcome = "provider_busy";
        return jsonError(
          "Gemini está temporalmente saturado. Espera un minuto y vuelve a intentar con el mismo manual.",
          503,
        );
      }

      if (error.kind === "invalid_key") {
        outcome = "invalid_key";
        return jsonError(
          "La clave de Gemini no es válida o no tiene habilitada la API Generative Language. Reemplaza GEMINI_API_KEY en Vercel y vuelve a desplegar.",
          503,
        );
      }

      if (error.kind === "provider_unavailable" && error.providerStatus !== undefined && error.providerStatus < 500) {
        outcome = "provider_configuration_error";
        return jsonError(
          "La clave o el modelo de Gemini no tienen acceso. Verifica que la clave activa de Google AI Studio esté en GEMINI_API_KEY.",
          503,
        );
      }

      if (error.kind === "invalid_request") {
        outcome = "invalid_pdf";
        return jsonError(
          "Gemini no pudo leer este PDF. Prueba con un PDF no protegido y legible de hasta 4 MB.",
          422,
        );
      }

      if (error.kind === "invalid_response") {
        outcome = "invalid_model_response";
        return jsonError(
          "Gemini respondió con datos incompletos o inválidos para este manual. Prueba con otro PDF o ingresa los datos manualmente.",
          422,
        );
      }

      outcome = "provider_error";
      return jsonError(
        "Gemini no está disponible en este momento. Inténtalo nuevamente en unos minutos.",
        502,
      );
    }

    console.error("[manual-parse] Unexpected extraction error", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return jsonError("Ocurrió un error inesperado al leer el manual.", 500);
  } finally {
    metric("motocare.manual_parse.completed", 1, { outcome });
    metric("motocare.manual_parse.duration_ms", performance.now() - startedAt);
  }
}
