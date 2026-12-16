import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { getSupabaseEnvironment } from "@/lib/supabase/config";

let browserClient: SupabaseClient<Database> | undefined;

export function createClient(): SupabaseClient<Database> {
  if (browserClient) {
    return browserClient;
  }

  const environment = getSupabaseEnvironment();
  if (!environment) {
    throw new Error("Faltan las variables públicas de Supabase.");
  }

  browserClient = createBrowserClient<Database>(
    environment.url,
    environment.publishableKey,
  );
  return browserClient;
}
