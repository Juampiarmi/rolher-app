# RolHer App

PWA de gestión financiera y control de flota para las unidades de negocio **UBER**, **TRY** y **HOTEL**, más **ESTRUCTURA** para gastos fijos compartidos.

**Stack:** Next.js 14 (App Router) · TypeScript estricto · Tailwind CSS · Lucide React · Recharts · Supabase.

## Puesta en marcha

1. Instalar dependencias:
   ```bash
   npm install
   ```
2. Crear el esquema en Supabase: abrir **SQL Editor**, pegar `supabase/schema.sql` y ejecutar (es idempotente).
   Si la base ya existía, correr solo las migraciones pendientes de `supabase/migrations/` en orden
   (`002_auth_estructura_rentabilidad.sql`, `003_edicion_auditoria.sql`, `004_categorias_traspasos.sql`, `005_hotel_interno.sql`, `006_hotel_turnos_refuerzos.sql`, `007_categoria_reintegro_gnc.sql`, `008_hotel_novedades.sql`, `009_uber_sede.sql`, `010_categorias_diego.sql`, `011_categorias_autos.sql`). Todas son idempotentes.
   La `009` agrega la **plaza de UBER** (`movimientos.sede`: Tucumán / Salta) con default Tucumán: todo lo cargado antes queda en Tucumán sin reescribir datos. Hasta correrla, la app sigue funcionando y carga UBER en Tucumán; solo avisa si se intenta guardar un movimiento de Salta.
   Si ya habías corrido una versión anterior de la `004`, volvé a correrla: agrega "Retiro de socio" y sus reglas sin tocar datos.
3. Auth (acceso solo por invitación):
   - **Authentication → Sign In / Providers**: desactivar **Allow new users to sign up**. Sin esto, cualquiera con la
     anon key podría registrarse por API aunque la app no tenga pantalla de registro.
   - **Authentication → Users → Add user → Create new user**: email + contraseña, con **Auto Confirm User** tildado.
   - **Módulo interno del hotel:** dar acceso agregando el email (de un usuario ya creado) en la tabla `hotel_accesos`,
     editando la lista `v_emails` de la `005` o con `insert into public.hotel_accesos (email) values ('persona@dominio.com');`.
     Para quitarlo: `update public.hotel_accesos set activo = false where email = '…';`.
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
| `/`       | **Caja real** acumulada; ingresos, egresos y resultado del período (este mes, mes anterior, 90 días, todo) con tendencia vs. el período equivalente; anillo de participación por unidad; top 5 categorías de egresos; **proyección de reservas y utilidad neta**; caja por medio de pago; gráfico de 6 meses; últimos movimientos editables |
| `/movimientos` | Vista **Lista** o **Almanaque** (mes a mes, indicadores de ingresos/egresos por día, resumen y detalle del día, carga directa en esa fecha). Historial con filtros (tipo, unidad, período, medio de pago, categoría, patente, búsqueda), subtotales, exportación CSV y **detalle con edición / eliminación** y trazabilidad |
| `/carga`  | Gestionar categorías, movimiento entre cajas y carga rápida de ingresos/egresos. "Guardar" queda bloqueado hasta que unidad, fecha, categoría y monto > 0 sean válidos |
| `/informe` | **Informe para el contador** (A4): resumen ejecutivo, comparativo por unidad, desglose por medio de pago, movimientos entre cajas y detalle cronológico. Se abre desde "Informes / Contador" (Dashboard o Movimientos) con período Este mes / Mes anterior / Rango y filtro de unidad; descarga PDF directa, impresión y Excel/CSV del período |
| `/cuotas` | Semáforo (vencidas / vencen en 7 días / al día / cobradas) y proyección de cobro a 30 y 60 días |
| `/hotel-interno` | **GEA Suites · Interno** (solo rol `hotel_admin`; el link "Hotel" no aparece para el resto). Tiene identidad propia (logo GEA redibujado en vector, con su "G" como isotipo sobre smoked beige, grafito y filetes rosa `#FF3385`, en el encabezado y en el menú) y su propio título, ícono y manifest: si se guarda un acceso directo desde esta pantalla, en el celular aparece como **GEA Suites** y abre directo acá. Quien tiene `hotel_admin` ve además un acceso rápido arriba del Dashboard. Si alguien entra sin estar en `hotel_accesos`, ve qué paso falta en Supabase (con la instrucción lista para copiar). **Caja Interna:** cierres por turno de recepción (efectivo + tarjeta + cantidad de turnos + recepcionista), egresos y otros ingresos; totales del día y del mes, resumen mensual (por medio, promedio diario sobre días con carga, mejor y peor día, ranking de recepcionistas, egresos por categoría) y CSV. Cada fila es **Privada** hasta que se toca **Declarar en RolHer**. Cada cierre puede llevar una **novedad / observación del turno** (al cargarlo, al editarlo o desde su tarjeta) que se ve al pie del turno; si se deja **como pendiente**, aparece en una barra fina arriba de la caja ("2 pendientes de recepción · Ver") hasta tocar **Resuelta ✓** (se guarda en `hotel_novedades`, migración 008; sin esa migración la caja funciona igual, sin notas). El **buscador** junto a Todos / Ingresos / Egresos filtra al instante por categoría, detalle, recepcionista, medio, turno o novedad (sin importar tildes), abre los días con coincidencias y muestra cuántos resultados y su monto. La pantalla usa un fondo crema muy suave y tarjetas de vidrio esmerilado (la marca va solo en la barra superior). **Puente con RolHer** separa ingresos y egresos privados y cuenta los días por declarar; el resumen mensual muestra barras de proporción y deja el **Retiro de socio** aparte de los gastos operativos; los días con egresos y sin ingresos llevan el badge "Sin cierres"; la barra "Saldo de la vista" solo aparece si se filtra o se busca. Los días, el arqueo y los pendientes se despliegan con una transición suave; declarar, resolver un pendiente o copiar muestran un aviso flotante y un destello breve. El resumen suma una barra Efectivo vs. Digital / MP y un mini gráfico de ingresos por día (tocá o pasá el mouse para ver cada día). Turnos Mucamas usa la misma estética vidriada. Arriba se ve el **saldo del mes** en tres tarjetas (Total · Efectivo · Digital / MP) y un **Arqueo de caja**: se escribe el efectivo contado (o se cuenta por billete) y la app dice si cuadra, sobra o falta contra el efectivo registrado del mes, más el fondo inicial del cajón (que se recuerda en ese dispositivo; no se guarda en la base). Los días son **plegables** (hoy, o el más reciente, abierto) con Fecha · Ingresos · Egresos · Balance, y **Declarar día** manda a RolHer los privados de ese día con un resumen para confirmar (se pueden destildar; si alguno falla queda Privado para reintentar). La **cantidad de turnos** es obligatoria en cada cierre (0 si no hubo); al editar la fila de tarjeta no se pide si ya está en la de efectivo, para no contarla dos veces. Al cargar un cierre, el turno se preselecciona por la hora (Mañana 07–15, Tarde 15–23, Noche 23–07) y los recepcionistas frecuentes aparecen como atajos. Dentro de cada día, los cierres se agrupan en una tarjeta por turno (Mañana → Tarde → Noche, con recepcionista, turnos y total) que muestra primero el Efectivo y después Tarjeta / Mercado Pago / Transferencia, cada línea con sus propios botones; después van los otros ingresos y los egresos, por hora de carga. La lista se filtra por **Todos / Ingresos / Egresos** (con el subtotal de la vista activa) y el **Saldo por canal** separa el efectivo del cajón (ingresos − egresos en efectivo) de lo que está en plataforma / Mercado Pago, transferencia y tarjeta. **Importar Excel / CSV** sube la planilla del mes (.xlsx con las hojas Ingresos y Egresos, o un .csv de cada una; las columnas se reconocen por el título): se lee en el navegador, muestra una vista previa (cierres, efectivo, tarjeta, egresos, filas ya cargadas que se omiten y filas con error o aviso) y al confirmar guarda todo en un solo paso como Privado. **Turnos Mucamas:** grilla semanal Lun–Dom con los turnos del cuadro (Mañana 07–15, Tarde 15–23, Tarde-noche 17–01, Noche 23–07, Doble, Franco), separada en **Plantel fijo** y **Refuerzos**. **Generar semana** arma la grilla en un toque con las mucamas elegidas: un titular por turno que rota respecto de la semana anterior, un franco escalonado de lunes a jueves, la franquera cubre francos y refuerzos, y el domingo no hay turno 15–23 (la tarde-noche lleva dos). Días con **refuerzo** (turno y cupos) y quién lo cubre. Al tocar un casillero: cambiar turno, **Ausente / Suspendida** o **Reemplazar por…** otra mucama en un toque. Turnos habituales, copiar la semana anterior y texto para WhatsApp (por día o por mucama, con plantel fijo y refuerzos separados y los reemplazos indicados) |
| `/flota`  | **Buscador fijo** (patente sin importar espacios/guiones/mayúsculas, marca o modelo) con filtro por unidad, botón limpiar y contador "Mostrando X de Y". Ficha por patente con ingresos, gastos y **resultado neto**, alertas de VTV, seguro y service, y alta de vehículos en vivo (Realtime) |

## Reglas de negocio (aplicadas en UI **y** en la base)

- **Monto** siempre > 0; el signo lo da el `tipo` (INGRESO / EGRESO). Acepta `15000`, `15.000` o `15.000,50`.
- **Cuotas:** solo un INGRESO con TARJETA puede ser en 3 o 6 cuotas. El trigger `fn_generar_plan_cuotas` crea el plan mensual y la última cuota absorbe el redondeo.
- **Caja real** = ingresos de contado + cuotas cobradas − egresos. Una venta en cuotas no entra a caja hasta que se cobra cada cuota.
- **Caja por medio de pago:** Efectivo (caja física) · Digital (Transferencia + Mercado Pago) · Tarjeta (liquidaciones y cuotas cobradas). Los tres suman exactamente la caja real.
- **ESTRUCTURA:** gastos fijos compartidos (contador, impuestos generales, seguros). No tiene vehículos y no se mezcla con la rentabilidad de UBER, TRY ni HOTEL (solo aparece en la vista "Todas").
- **Patente en movimientos:** egresos en cualquier unidad salvo ESTRUCTURA; ingresos solo en UBER o TRY. Resultado neto por patente = ingresos vinculados − gastos vinculados (CHECK `movimientos_vehiculo_regla`).
- **Patentes:** formato viejo `ABC123` o Mercosur `AB123CD`. Se aceptan con espacios o guiones y se guardan normalizadas (CHECK con regex + UNIQUE).
- **Edición y eliminación:** todo movimiento se puede editar o eliminar (con confirmación). Al cambiar monto, cuotas, fecha, medio de pago o tipo de una venta en cuotas, el trigger `fn_sincronizar_plan_cuotas` regenera el plan; si ya hay cuotas COBRADAS, esos campos quedan bloqueados (UI y base) para no reescribir plata ya cobrada. Al eliminar, las cuotas se borran en cascada: nunca quedan huérfanas.
- **Trazabilidad:** la base registra quién cargó y quién editó por última vez (`creado_por*`, `editado_por*`, `updated_at`), sin confiar en lo que mande el cliente. Cada edición y eliminación guarda el antes/después en `auditoria` (solo lectura para usuarios).
- **Reservas:** el resultado neto positivo del mes en curso se reparte en Fondo Mantenimiento/Flota (20%), Reserva Impuestos/Estructura (10%) y Utilidad Distribuible (resto, 70%). Los porcentajes se ajustan con sliders y se guardan en `localStorage` del dispositivo (`rolher:regla-reservas`).
- **Plazas de UBER (migración 009):** cada movimiento tiene `sede` (`TUCUMAN` por defecto, `SALTA` solo para UBER, regla `movimientos_sede_solo_uber`). Al cargar o editar con unidad UBER aparece el selector **Tucumán | Salta** (Tucumán preseleccionado; Carga Rápida recuerda la última plaza). En Dashboard, Movimientos, Cuotas e Informes, al elegir UBER aparece al lado **Total · Tucumán · Salta**; el Dashboard muestra la tarjeta **UBER por plaza** (ingresos, egresos operativos y resultado de cada una), Movimientos desglosa el total de UBER por plaza, el informe para el contador lista Tucumán y Salta debajo de UBER y la lista marca cada movimiento de UBER con su plaza. El CSV de movimientos suma la columna **Plaza**. Los movimientos entre cajas no tienen plaza: cuentan en UBER Total y en Tucumán.
- **Categorías:** compartidas en la tabla `categorias`, por tipo. Se agregan y se archivan (nunca se borran ni se renombran). Un movimiento nuevo solo acepta una categoría activa de su tipo (trigger `fn_validar_categoria_movimiento`); los históricos conservan la suya aunque esté archivada. Si la tabla no responde, la app usa la lista base. **Reintegro GNC** (Ingreso, migración 007) aparece primera junto a Viajes cuando la unidad es UBER. La migración 010 suma **Siniestros** (Ingreso: indemnizaciones del seguro por choques) y **Cuotas planes de ahorro**, **Alquiler oficina / galpón** y **Viáticos** (Egreso). La 011 agrega **Venta de autos** (Ingreso) y **Compra de autos** (Egreso).
- **Retiro de socio:** categoría de EGRESO obligatoria (no se puede archivar: trigger `fn_proteger_categorias_obligatorias`). Separa los retiros personales de los gastos del negocio: resta de la caja real, pero **no** cuenta como egreso operativo ni afecta el resultado, la participación por unidad, el top de egresos ni el gráfico de 6 meses; se informa aparte. Nunca lleva patente (CHECK `movimientos_retiro_sin_vehiculo`).
- **Informe:** resultado neto = ingresos − egresos operativos; "después de retiros" = resultado − retiros. El desglose por medio incluye los retiros (todo lo que salió por cada medio) para conciliar. Las ventas en cuotas figuran por el total de la venta (criterio devengado).
- **Movimientos entre cajas:** tabla `traspasos` (Efectivo, Digital, Tarjeta). Solo cambian el saldo por medio de pago: no son ingresos ni egresos y la caja real total no cambia. Se crean o se eliminan (queda en `auditoria`).
- **Elegir vehículo:** en Carga, Edición y Filtros se usa un selector con búsqueda (`VehiculoCombobox`) en vez del `<select>` nativo; la primera opción siempre es "Sin patente / General" (o "Todos los vehículos" en filtros) y la lista se acota a la unidad elegida. La búsqueda es pura y está en `lib/vehiculos.ts`.
- **Hotel interno (privado):** las tablas `hotel_movimientos_internos`, `hotel_mucamas`, `hotel_turnos_mucamas` y `hotel_refuerzos` solo se leen y escriben si `es_hotel_admin()` es verdadero (RLS por email del JWT contra `hotel_accesos`, que la app no puede leer). No suman en ningún cálculo de RolHer ni pasan por `auditoria`. **Declarar en RolHer** llama a `hotel_declarar_movimiento()`: en una sola transacción inserta el movimiento oficial (unidad HOTEL, con las validaciones de siempre), guarda `rolher_movimiento_id` y bloquea la fila interna (no se puede declarar dos veces, editar ni borrar). Si se elimina el movimiento oficial, la fila vuelve a Privado. La categoría interna "Retiro socio" se declara como "Retiro de socio". Los reemplazos (`hotel_reemplazar_turno`, `hotel_quitar_ausencia`) y el guardado de una semana generada (`hotel_guardar_semana`) son funciones atómicas que corren con los permisos del usuario (RLS incluida).
- **Fechas:** strings `YYYY-MM-DD` en hora local, para evitar el corrimiento de un día por UTC.

## Estructura

```
app/            Rutas (App Router), layouts y estilos globales
components/     UI compartida (AppShell, Marca, Sheet, estados), dashboard/, movimientos/, cajas/, categorias/, guia/, informe/, flota/ y hotel/
lib/
  types.ts        Modelo de dominio y constantes
  env.ts          Variables públicas, rutas y validación del destino post-login
  supabase.ts     Cliente del navegador con sesión en cookies (null si faltan las variables)
  auth.ts         Login/logout con mensajes en español
  data.ts         Acceso a datos: nunca lanza, devuelve Result<T> con errores legibles
  validation.ts   Patentes, montos y validadores de formularios
  finance.ts      Cálculos puros: KPIs, flujo, semáforo, proyección, alertas de flota
  analitica.ts    Períodos con comparación, participación por unidad, top de egresos y reservas
  movimientos.ts  Filtros, totales y exportación CSV del historial
  informe.ts      Cálculo puro del informe del contador (resumen, unidades, medios, detalle) y CSV
  informePdf.ts   PDF A4 con jsPDF + jspdf-autotable (se cargan solo al descargar)
  informeDatos.ts Carga de datos y descarga del informe (PDF / CSV)
  vehiculos.ts    Búsqueda de vehículos (patente normalizada, marca, modelo) y contador
  hotel.ts        Caja interna del hotel (cierres, totales, resumen mensual, CSV)
  planillas.ts    Lectura de planillas .xlsx / .csv en el navegador (sin librerías pesadas)
  hotelImportar.ts Importación de la planilla del hotel: mapeo, duplicados y resumen
  hotelTurnos.ts  Turnos de mucamas: catálogo de turnos, cobertura, reemplazos, generador de semana y texto de WhatsApp
  hotelData.ts    Acceso a datos del módulo interno del hotel y puente "Declarar en RolHer"
  useAccesoHotel.ts Estado del acceso al hotel (admin / sin acceso / sin migración): link "Hotel", acceso rápido y aviso
  unidadesColor.ts Colores por unidad (gráficos y badges)
  almanaque.ts    Grilla mensual y totales por día del Almanaque
  useCategorias.ts Categorías compartidas con respaldo local
  useUnidades.ts  Hook resiliente: Supabase → fallback ['UBER','TRY','HOTEL'] con timeout y reintento
  useAsync.ts     Carga con estados de carga y error; descarta respuestas obsoletas
supabase/schema.sql  Esquema completo: tablas, restricciones, índices, trigger, RLS y Realtime
supabase/migrations/ Cambios incrementales para bases ya creadas
middleware.ts   Guard de autenticación
public/         Service worker, manifest e íconos (RolHer en la raíz, GEA Suites en public/gea/)
```

## Convenciones de UI

- **Temas**: Modo Claro (A · Ejecutivo claro / Boutique vidrio, por defecto) y Modo Oscuro (B · Tablero nocturno), con selector Sol / Luna en la barra superior. La elección vive en `localStorage` (`rolher-tema`) y un script en `<head>` la aplica antes de pintar (sin parpadeo). Las paletas de Tailwind (`slate`, `teal`, `orange`, `gea-*`, etc.) leen canales RGB de `app/tema.css`, así cada clase cambia sola de tema. Al imprimir siempre sale la versión clara.
- Tipografías autoalojadas con `next/font`: Inter Tight (títulos) + Inter en RolHer, Jost en GEA Suites (`html[data-app=gea]`). Montos con `tabular-nums`.
- Fondo `#F5F6F8` con grilla de puntos tenue (RolHer) o crema con halos y grano (GEA); tarjetas `.card` con radio de 14px, sombra amplia y suave en claro y luz superior interna en oscuro; `.tarjeta-hero` para Resultado neto / Saldo total. Mobile-first.
- Patentes con `<PatenteMercosur />` (chapa Mercosur blanca con franja azul `#0033A0`; formato viejo en chapa negra). Solo presentación: el dato guardado no cambia.
- Carga con esqueletos vidriados (`LoadingState forma="kpis" | "lista" | "tarjetas" | "gea"`).
- Inputs `.input`: `h-12` (48px) y `text-base` (16px), para evitar el auto-zoom de iOS.
- Formularios en `grid grid-cols-1 sm:grid-cols-2 gap-4`.
- Gráfico: ingresos `#0d9488`, egresos `#ea580c` (paleta validada para daltonismo).
- Áreas táctiles de al menos 44px (chips `.chip`, botones, celdas del almanaque), verificadas en 375 y 390px.
- Vidrio esmerilado `.glass` / `.glass-panel` en barra superior, barra inferior, filtros fijos y hojas modales (sólido si el navegador no soporta blur).
- Impresión: `@media print` arma una hoja A4 del Dashboard (`.no-print` / `.print-only`).

## Seguridad

- `middleware.ts` exige sesión válida en todas las rutas (valida el JWT con `getClaims`, no solo la existencia de la cookie) y redirige a `/login?next=…`. El destino de `next` solo acepta rutas internas.
- La sesión vive en cookies (`@supabase/ssr`), se refresca en el middleware y "Salir" la cierra en el dispositivo.
- Base: RLS en todas las tablas, políticas solo para `authenticated` y permisos de tabla revocados a `anon`.
- Módulo del hotel: además de la sesión, RLS exige el rol `hotel_admin`; las columnas de declaración solo las escribe la función de la base (permisos por columna).
- El service worker no precachea rutas protegidas ni guarda redirecciones; los datos de Supabase nunca se cachean.
