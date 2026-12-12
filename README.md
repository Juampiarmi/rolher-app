# RolHer App

PWA de gestión financiera y control de flota para las unidades de negocio **UBER**, **TRY** y **HOTEL**, más **ESTRUCTURA** para gastos fijos compartidos.

**Stack:** Next.js 14 (App Router) · TypeScript estricto · Tailwind CSS · Lucide React · Recharts · Supabase.

## Puesta en marcha

1. Instalar dependencias:
   ```bash
   npm install
   ```
2. Crear el esquema en Supabase: abrir **SQL Editor**, pegar `supabase/schema.sql` y ejecutar (es idempotente).
   Si la base ya existía con la versión anterior, alcanza con `supabase/migrations/002_auth_estructura_rentabilidad.sql`.
3. Auth (acceso solo por invitación):
   - **Authentication → Sign In / Providers**: desactivar **Allow new users to sign up**. Sin esto, cualquiera con la
     anon key podría registrarse por API aunque la app no tenga pantalla de registro.
   - **Authentication → Users → Add user → Create new user**: email + contraseña, con **Auto Confirm User** tildado.
4. Configurar credenciales:
   ```bash
   cp .env.example .env.local
   ```
   Completar `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` (Project Settings → API).
5. Desarrollo:
   ```bash
   npm run dev
   ```

Verificaciones obligatorias antes de cada commit: `npm run typecheck`, `npm run lint` y `npm run build`.

Sin credenciales la app compila igual, pero todas las rutas redirigen a `/login`, que muestra el aviso de configuración.

## Módulos

| Ruta      | Función |
|-----------|---------|
| `/login`  | Ingreso con email y contraseña (sin registro público) |
| `/`       | KPIs (ingresos, egresos, resultado, **caja real**), caja por medio de pago (efectivo / digital / tarjeta), gráfico de 6 meses, filtro por unidad, últimos movimientos |
| `/carga`  | Carga rápida de ingresos/egresos. "Guardar" queda bloqueado hasta que unidad, fecha, categoría y monto > 0 sean válidos |
| `/cuotas` | Semáforo (vencidas / vencen en 7 días / al día / cobradas) y proyección de cobro a 30 y 60 días |
| `/flota`  | Ficha por patente con ingresos, gastos y **resultado neto**, alertas de VTV, seguro y service, y alta de vehículos en vivo (Realtime) |

## Reglas de negocio (aplicadas en UI **y** en la base)

- **Monto** siempre > 0; el signo lo da el `tipo` (INGRESO / EGRESO). Acepta `15000`, `15.000` o `15.000,50`.
- **Cuotas:** solo un INGRESO con TARJETA puede ser en 3 o 6 cuotas. El trigger `fn_generar_plan_cuotas` crea el plan mensual y la última cuota absorbe el redondeo.
- **Caja real** = ingresos de contado + cuotas cobradas − egresos. Una venta en cuotas no entra a caja hasta que se cobra cada cuota.
- **Caja por medio de pago:** Efectivo (caja física) · Digital (Transferencia + Mercado Pago) · Tarjeta (liquidaciones y cuotas cobradas). Los tres suman exactamente la caja real.
- **ESTRUCTURA:** gastos fijos compartidos (contador, impuestos generales, seguros). No tiene vehículos y no se mezcla con la rentabilidad de UBER, TRY ni HOTEL (solo aparece en la vista "Todas").
- **Patente en movimientos:** egresos en cualquier unidad salvo ESTRUCTURA; ingresos solo en UBER o TRY. Resultado neto por patente = ingresos vinculados − gastos vinculados (CHECK `movimientos_vehiculo_regla`).
- **Patentes:** formato viejo `ABC123` o Mercosur `AB123CD`. Se aceptan con espacios o guiones y se guardan normalizadas (CHECK con regex + UNIQUE).
- **Fechas:** strings `YYYY-MM-DD` en hora local, para evitar el corrimiento de un día por UTC.

## Estructura

```
app/            Rutas (App Router), layout, manifest PWA, estilos globales
components/     UI compartida (AppShell, Field, estados), dashboard/ y flota/
lib/
  types.ts        Modelo de dominio y constantes
  env.ts          Variables públicas, rutas y validación del destino post-login
  supabase.ts     Cliente del navegador con sesión en cookies (null si faltan las variables)
  auth.ts         Login/logout con mensajes en español
  data.ts         Acceso a datos: nunca lanza, devuelve Result<T> con errores legibles
  validation.ts   Patentes, montos y validadores de formularios
  finance.ts      Cálculos puros: KPIs, flujo, semáforo, proyección, alertas de flota
  useUnidades.ts  Hook resiliente: Supabase → fallback ['UBER','TRY','HOTEL'] con timeout y reintento
  useAsync.ts     Carga con estados de carga y error; descarta respuestas obsoletas
supabase/schema.sql  Esquema completo: tablas, restricciones, índices, trigger, RLS y Realtime
supabase/migrations/ Cambios incrementales para bases ya creadas
middleware.ts   Guard de autenticación
public/         Service worker e íconos
```

## Convenciones de UI

- Fondo `bg-slate-50`, tarjetas `.card` (`border-slate-200/80`, sombra sutil), mobile-first.
- Inputs `.input`: `h-12` (48px) y `text-base` (16px), para evitar el auto-zoom de iOS.
- Formularios en `grid grid-cols-1 sm:grid-cols-2 gap-4`.
- Gráfico: ingresos `#0d9488`, egresos `#ea580c` (paleta validada para daltonismo).

## Seguridad

- `middleware.ts` exige sesión válida en todas las rutas (valida el JWT con `getClaims`, no solo la existencia de la cookie) y redirige a `/login?next=…`. El destino de `next` solo acepta rutas internas.
- La sesión vive en cookies (`@supabase/ssr`), se refresca en el middleware y "Salir" la cierra en el dispositivo.
- Base: RLS en todas las tablas, políticas solo para `authenticated` y permisos de tabla revocados a `anon`.
- El service worker no precachea rutas protegidas ni guarda redirecciones; los datos de Supabase nunca se cachean.
