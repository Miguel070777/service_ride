import {
  extractMotorcycleDataFromPdf,
  GeminiConfigurationError,
} from "@/lib/gemini";

const MAX_PDF_SIZE_BYTES = 4 * 1024 * 1024;
const MAX_MULTIPART_OVERHEAD_BYTES = 128 * 1024;

function jsonError(message: string, status: number): Response {
  return Response.json({ error: message }, { status });
}

export async function POST(request: Request): Promise<Response> {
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
    return Response.json({ data: manualData });
  } catch (error: unknown) {
    if (error instanceof GeminiConfigurationError) {
      return jsonError("El servicio de lectura de manuales no está configurado.", 503);
    }

    return jsonError(
      "No se pudo analizar el manual. Verifica que sea legible e inténtalo de nuevo.",
      502,
    );
  }
}
