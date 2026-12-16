import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Database } from "@/types/database";
import { getSupabaseEnvironment } from "@/lib/supabase/config";

export async function createClient() {
  const environment = getSupabaseEnvironment();
  if (!environment) {
    throw new Error("Faltan las variables públicas de Supabase.");
  }

  const cookieStore = await cookies();

  return createServerClient<Database>(
    environment.url,
    environment.publishableKey,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          } catch {
            // El proxy persiste las cookies cuando la llamada ocurre durante el render del servidor.
          }
        },
      },
    },
  );
}
