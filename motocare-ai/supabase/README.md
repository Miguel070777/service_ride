# Configurar Supabase para MotoCare AI

## 1. Crear el proyecto

Crea un proyecto en Supabase y copia su **Project URL** y **Publishable key** desde Project Settings → API Keys (o el diálogo Connect del proyecto).

## 2. Activar autenticación por correo

En Authentication → Providers, habilita Email. Para pruebas puedes mantener la confirmación de correo activada; el alta mostrará el aviso para revisar el correo. Configura en Authentication → URL Configuration:

- Site URL local: `http://localhost:3000`
- Redirect URL local: `http://localhost:3000/auth/callback`
- Agrega también el dominio de producción y su ruta `/auth/callback` cuando publiques la aplicación.

## 3. Crear la tabla protegida

Abre SQL Editor en Supabase, pega y ejecuta el contenido de `migrations/20261216_create_motorcycle_profiles.sql`. La tabla guarda el perfil de motocicleta, sus intervalos y el historial de servicios. Row Level Security restringe las filas al usuario propietario.

## 4. Configurar el proyecto local

Copia `.env.example` a `.env.local` en la raíz y completa:

- `NEXT_PUBLIC_SUPABASE_URL`: URL de tu proyecto Supabase.
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: clave pública/publishable del proyecto. No uses una clave `service_role` en el navegador.
- `GEMINI_API_KEY`: clave del lector de manuales (opcional para usar el resto de la app).

Reinicia `npm run dev` tras editar las variables.

## Flujo implementado

1. Registro e inicio de sesión con Supabase Auth.
2. Verificación y refresco de sesión en `src/proxy.ts`.
3. Onboarding accesible a usuarios autenticados.
4. Alta/actualización de un perfil por usuario en `motorcycle_profiles`.
5. Dashboard que consulta y modifica los datos mediante la sesión del usuario y políticas RLS.

Las claves y las credenciales de los usuarios nunca se guardan en la tabla de motocicletas. No se guarda el PDF original; Gemini lo recibe para extraer datos y la aplicación conserva los datos estructurados del manual.

## Desplegar en Vercel

1. Inicia sesión en la CLI desde la terminal del proyecto con `npx vercel login` y completa la autenticación en el navegador.
2. Ejecuta `npx vercel` para crear un Preview y revisar sus logs. Cuando esté listo, ejecuta `npx vercel --prod`.
3. En Vercel → Project → Settings → Environment Variables, define `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` para Preview y Production. Agrega `GEMINI_API_KEY` si habilitarás el lector PDF. No configures una `service_role` key.
4. Vuelve a desplegar después de añadir o modificar variables; Vercel solo las inyecta en despliegues nuevos.
5. En Supabase → Authentication → URL Configuration, establece como Site URL el dominio de producción de Vercel y agrega `https://tu-dominio.vercel.app/auth/callback` como Redirect URL. Configura los dominios Preview si vas a probar enlaces de confirmación en ellos.

El endpoint PDF limita las cargas a 4 MB para permanecer debajo del máximo estándar de 4.5 MB de Vercel Functions. La app y el dashboard se despliegan también sin `GEMINI_API_KEY`; en ese caso, solo la lectura de manuales queda desactivada.

## Desplegar este repositorio en Vercel

Si el repositorio Git contiene MotoCare dentro de `motocare-ai/`, configura **Root Directory = `motocare-ai`** en Vercel → Project Settings → Build and Deployment y asegúrate de que **Include source files outside of the Root Directory** esté habilitado si hace falta compartir configuración del repositorio. Usa Framework Preset **Next.js**, Build Command `npm run build`, Output Directory automático y Node.js 24.x o 22.x. No uses `.` como Output Directory: Next.js genera el artefacto de despliegue durante el build.
