"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Check, LockKeyhole, Mail, ShieldCheck, Wrench } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseEnvironment } from "@/lib/supabase/config";

type AuthMode = "login" | "signup";
type Notice = { kind: "success" | "error"; message: string } | null;

export default function AuthPage() {
  const router = useRouter();
  const isConfigured = getSupabaseEnvironment() !== null;
  const [mode, setMode] = useState<AuthMode>("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  useEffect(() => {
    if (!isConfigured) {
      return;
    }

    let isMounted = true;
    const supabase = createClient();
    void supabase.auth.getUser().then(({ data }) => {
      if (isMounted && data.user) {
        router.replace("/dashboard");
      }
    });

    return () => {
      isMounted = false;
    };
  }, [isConfigured, router]);

  function destinationAfterAuth(): string {
    const requestedPath = new URLSearchParams(window.location.search).get("next");
    if (requestedPath?.startsWith("/") && !requestedPath.startsWith("//")) {
      return requestedPath;
    }
    return "/dashboard";
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);
    setIsSubmitting(true);

    try {
      const supabase = createClient();
      const normalizedEmail = email.trim().toLowerCase();

      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
          },
        });

        if (error) {
          throw error;
        }

        if (!data.session) {
          setNotice({
            kind: "success",
            message: "Te enviamos un correo para confirmar tu cuenta. Después podrás iniciar sesión y guardar tu motocicleta.",
          });
          return;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        });

        if (error) {
          throw error;
        }
      }

      router.replace(destinationAfterAuth());
      router.refresh();
    } catch (error: unknown) {
      setNotice({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : "No se pudo completar la solicitud. Inténtalo nuevamente.",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  function changeMode(nextMode: AuthMode) {
    setMode(nextMode);
    setNotice(null);
  }

  return (
    <main className="min-h-screen bg-[#f4f5f1] text-[#172a24]">
      <header className="border-b border-[#e4e9e3] bg-white/90">
        <div className="mx-auto flex h-[68px] max-w-[1280px] items-center justify-between px-4 sm:px-7 lg:px-10">
          <Link href="/" className="flex items-center gap-2.5" aria-label="MotoCare AI, inicio">
            <span className="flex size-9 items-center justify-center rounded-xl bg-[#e97843] text-white shadow-sm shadow-[#e97843]/20">
              <Wrench size={19} strokeWidth={2.2} />
            </span>
            <span className="text-[17px] font-bold tracking-[-0.04em] text-[#1d3029]">
              MotoCare <span className="text-[#e97843]">AI</span>
            </span>
          </Link>
          <span className="flex items-center gap-1.5 text-xs font-medium text-[#748178]">
            <ShieldCheck size={15} className="text-[#5b8d70]" /> Datos protegidos por cuenta
          </span>
        </div>
      </header>

      <div className="mx-auto grid min-h-[calc(100vh-68px)] max-w-[1280px] items-center gap-10 px-4 py-10 sm:px-7 lg:grid-cols-[1fr_450px] lg:gap-16 lg:px-10">
        <section className="hidden max-w-xl lg:block">
          <span className="inline-flex items-center gap-2 rounded-full bg-[#e8eee7] px-3.5 py-2 text-xs font-semibold text-[#54735d]">
            <Check size={14} /> Mantenimiento que se anticipa
          </span>
          <h1 className="mt-6 text-[54px] font-semibold leading-[1.05] tracking-[-0.055em] text-[#1d3029]">
            Más camino.
            <br />
            Menos imprevistos.
          </h1>
          <p className="mt-5 max-w-md text-base leading-7 text-[#718078]">
            Crea tu cuenta para mantener el historial de tu moto, recibir predicciones de servicio y consultar tus datos desde cualquier dispositivo.
          </p>
          <div className="mt-10 grid max-w-lg grid-cols-2 gap-3">
            <div className="rounded-2xl border border-[#e3e9e1] bg-white p-4">
              <span className="flex size-9 items-center justify-center rounded-xl bg-[#fff1e9] text-[#e97843]"><Wrench size={17} /></span>
              <p className="mt-3 text-sm font-semibold text-[#354a3d]">Tu historial contigo</p>
              <p className="mt-1 text-xs leading-5 text-[#849088]">Guarda servicios e intervalos en tu cuenta.</p>
            </div>
            <div className="rounded-2xl border border-[#e3e9e1] bg-white p-4">
              <span className="flex size-9 items-center justify-center rounded-xl bg-[#edf4ee] text-[#63856e]"><ShieldCheck size={17} /></span>
              <p className="mt-3 text-sm font-semibold text-[#354a3d]">Solo tus datos</p>
              <p className="mt-1 text-xs leading-5 text-[#849088]">La base de datos aísla cada perfil.</p>
            </div>
          </div>
        </section>

        <section className="mx-auto min-w-0 w-full max-w-[460px] rounded-[26px] border border-[#e3e9e1] bg-white p-5 shadow-[0_24px_80px_-52px_rgba(27,54,39,0.3)] sm:p-8">
          <div className="mb-6 lg:hidden">
            <p className="text-xs font-bold uppercase tracking-[0.15em] text-[#e97843]">MotoCare AI</p>
            <h1 className="mt-2 text-2xl font-semibold tracking-[-0.04em] text-[#1d3029]">Tu moto, siempre al día.</h1>
          </div>
          <div className="mb-6 hidden lg:block">
            <h2 className="text-2xl font-semibold tracking-[-0.04em] text-[#1d3029]">
              {mode === "signup" ? "Crea tu cuenta" : "Qué bueno verte de nuevo"}
            </h2>
            <p className="mt-2 text-sm text-[#849088]">
              {mode === "signup" ? "Empieza a cuidar tu moto con un plan a tu medida." : "Inicia sesión para ver los datos de tu motocicleta."}
            </p>
          </div>

          {!isConfigured ? (
            <div role="alert" className="break-words rounded-2xl border border-[#f1d2c7] bg-[#fff6f2] p-4 text-sm leading-6 text-[#8f4e38]">
              Para habilitar cuentas, configura <strong className="break-all">NEXT_PUBLIC_SUPABASE_URL</strong> y <strong className="break-all">NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</strong> en las variables de entorno locales y ejecuta la migración SQL de Supabase.
            </div>
          ) : (
            <>
              <div className="mb-5 grid grid-cols-2 rounded-xl bg-[#f3f6f2] p-1">
                <button
                  type="button"
                  onClick={() => changeMode("signup")}
                  className={`h-10 rounded-lg text-sm font-semibold transition ${mode === "signup" ? "bg-white text-[#304438] shadow-sm" : "text-[#849088] hover:text-[#52655a]"}`}
                >
                  Crear cuenta
                </button>
                <button
                  type="button"
                  onClick={() => changeMode("login")}
                  className={`h-10 rounded-lg text-sm font-semibold transition ${mode === "login" ? "bg-white text-[#304438] shadow-sm" : "text-[#849088] hover:text-[#52655a]"}`}
                >
                  Iniciar sesión
                </button>
              </div>

              <form className="space-y-4" onSubmit={handleSubmit}>
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-[#42534d]">Correo electrónico</span>
                  <span className="relative block">
                    <Mail size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#98a39b]" />
                    <input
                      type="email"
                      autoComplete="email"
                      required
                      maxLength={254}
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="tu@correo.com"
                      className="h-12 w-full rounded-xl border border-[#dfe5df] bg-white pl-10 pr-3.5 text-[15px] text-[#172a24] outline-none transition placeholder:text-[#a3ada7] hover:border-[#bac8bf] focus:border-[#e77742] focus:ring-4 focus:ring-[#e77742]/10"
                    />
                  </span>
                </label>
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-[#42534d]">Contraseña</span>
                  <span className="relative block">
                    <LockKeyhole size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#98a39b]" />
                    <input
                      type="password"
                      autoComplete={mode === "signup" ? "new-password" : "current-password"}
                      required
                      minLength={8}
                      maxLength={72}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="Mínimo 8 caracteres"
                      className="h-12 w-full rounded-xl border border-[#dfe5df] bg-white pl-10 pr-3.5 text-[15px] text-[#172a24] outline-none transition placeholder:text-[#a3ada7] hover:border-[#bac8bf] focus:border-[#e77742] focus:ring-4 focus:ring-[#e77742]/10"
                    />
                  </span>
                </label>

                {notice ? (
                  <div
                    role={notice.kind === "error" ? "alert" : "status"}
                    className={`rounded-xl border px-3.5 py-3 text-sm leading-5 ${notice.kind === "error" ? "border-[#f1d2c7] bg-[#fff6f2] text-[#9a4f35]" : "border-[#dcebdd] bg-[#f1f8f1] text-[#4c7656]"}`}
                  >
                    {notice.message}
                  </div>
                ) : null}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="mt-2 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#e97843] px-5 text-sm font-semibold text-white shadow-sm shadow-[#e97843]/20 transition hover:bg-[#d96735] focus:outline-none focus:ring-4 focus:ring-[#e97843]/20 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSubmitting
                    ? "Un momento…"
                    : mode === "signup"
                      ? "Crear mi cuenta"
                      : "Entrar a mi cuenta"}
                  {!isSubmitting ? <ArrowRight size={17} /> : null}
                </button>
              </form>

              <p className="mt-5 text-center text-xs leading-5 text-[#98a39b]">
                Al continuar, tus datos de mantenimiento se guardarán en tu cuenta privada.
              </p>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
