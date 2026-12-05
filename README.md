# JAY-wallet

Aplicación web para prestamistas. Sirve para llevar el registro de a quién se le prestó dinero, cuánto, con qué interés, para cuándo vence y cuánto se ha abonado, sin depender de la memoria ni de notas sueltas.

Proyecto Integrador I · Ingeniería de Sistemas · Universidad del Valle. Lo desarrollamos entre tres personas.

## Estado actual

El MVP está completo y desplegado:

- **App:** https://jay-wallet.onrender.com
- **API:** https://jay-wallet-api.onrender.com (comprobación: [`/api/health`](https://jay-wallet-api.onrender.com/api/health))

Incluye registro e inicio de sesión, deudores, préstamos, abonos, pantalla principal, estadística, historial y proveedores. También están la API externa de tasas de cambio, los avisos de vencimiento, el cambio de idioma (español/inglés), el SEO, las pruebas automatizadas de las reglas de negocio, la integración continua con GitHub Actions y el Dockerfile del backend.

Además, a pedido del profesor, se agregaron los planes de cuotas con tabla de amortización, la ganancia de cada préstamo, el recaudo del día, los avisos por WhatsApp/SMS, el cambio de plan de pago y el codeudor obligatorio. Están explicados en [Cuotas, recaudo y avisos](#cuotas-recaudo-y-avisos).

Render gratis apaga el servidor cuando nadie lo usa: la primera petición después de un rato puede tardar hasta un minuto.

El detalle por sprint está al final, en la sección [Avance](#avance).

## Qué es y para quién

Hay un solo tipo de usuario: el prestamista, una persona natural que presta dinero de forma habitual o de vez en cuando. Los deudores no usan la aplicación; son datos que el prestamista registra.

La app responde dos necesidades:

1. Saber quién debe, cuánto debe y cómo contactarlo para cobrar a tiempo.
2. Tener esa información a mano y ver cuánto capital hay prestado y cuánto falta por recuperar.

**Alcance**

| | Qué incluye |
|---|---|
| MVP | Registro e inicio de sesión, deudores, préstamos, abonos, pantalla principal, estadística e historial |
| Extras | Proveedores (entidades que aportan capital), soportes del préstamo, exportar reportes, alertas de vencimiento |
| Fuera de alcance | Pagos reales, envío automático de mensajes a los deudores, app móvil nativa, varios tipos de usuario |

## Cuotas, recaudo y avisos

Funciones que el profesor pidió de forma verbal durante el proyecto.

**Plan de pago.** Al registrar un préstamo se elige la forma de pago:

| Forma | Cómo se calcula |
|---|---|
| Cuotas · Interés + capital (por defecto) | Cuota fija (sistema francés): cada cuota paga el interés del periodo y una parte del capital |
| Cuotas · Solo intereses | Cada cuota paga solo el interés; el capital completo va en la última |
| Cuotas · Solo capital | El capital se paga en cuotas iguales; el interés de cada periodo (sobre el saldo al inicio del periodo) se acumula y se cobra en la última cuota |
| Pago único | Una sola cuota en la fecha de vencimiento: monto + monto × tasa mensual × días / 30 |

- **Frecuencias:** diaria, semanal, quincenal o mensual. La tasa siempre se escribe mensual y se convierte al periodo (quincenal = mensual / 2, semanal = mensual × 7 / 30, diaria = mensual / 30).
- **Simulación:** antes de guardar, el formulario muestra el valor de la cuota, el total a pagar, la ganancia y la tabla completa.
- **Amortización:** cada préstamo tiene su tabla de cuotas (fecha, cuota, interés, capital, saldo, pagado y estado: pendiente, parcial, pagada o vencida). Los valores se redondean a pesos y la última cuota ajusta la diferencia.
- **Abonos:** se reparten entre las cuotas pendientes, de la más antigua a la más nueva. Cada pago cubre primero el interés de su cuota.
- **Ganancia:** cada préstamo muestra la ganancia esperada (intereses de todas las cuotas) y la cobrada; la pantalla Estadística muestra el total.

**Cambiar plan.** Un préstamo activo puede pasar, por ejemplo, de cuotas mensuales a semanales o a otro número de cuotas:

- Las cuotas pagadas se conservan intactas.
- Una cuota pagada a medias se cierra por lo abonado: lo pagado cubre primero su interés y el resto baja capital.
- El capital pendiente se reparte en las cuotas nuevas, numeradas a continuación de las conservadas.
- El interés no pagado de las cuotas ya vencidas se suma a la primera cuota nueva; el de las cuotas futuras se descarta.
- El cambio queda anotado en las notas del préstamo.

Si el préstamo todavía no tiene abonos, en lugar de "Cambiar plan" aparece "Editar préstamo", que permite corregir también el monto, el interés, la fecha y el codeudor.

**Codeudor obligatorio.** Todo préstamo nuevo necesita un codeudor: una persona ya registrada (con teléfono y dirección) o una nueva, que se registra en la misma transacción del préstamo. Los préstamos antiguos sin codeudor siguen mostrándose. El deudor también debe tener teléfono (7 a 15 dígitos), documento, dirección y correo.

**Recaudo del día.** La pantalla Recaudo muestra lo que hay que cobrar hoy, lo atrasado y lo cobrado en la fecha que se elija.

**Avisos.**

- **Al deudor:** en el recaudo y en la tabla de cuotas, el botón "Avisar" abre WhatsApp o la app de SMS del celular con el mensaje ya escrito. El envío lo hace el prestamista.
- **Al prestamista:** si guarda su teléfono en Mi perfil, recibe cada mañana un SMS con el recaudo del día. Lo dispara el workflow `recordatorios-sms.yml` de GitHub Actions a las 12:00 UTC (7:00 a. m. en Colombia), que llama a `POST /api/cron/recordatorios` con el encabezado `x-cron-secret`. El SMS sale por Twilio; en local, sin Twilio configurado, se imprime en la consola del backend.

## Stack

| Capa | Tecnología |
|---|---|
| Frontend | React con Vite (JavaScript), React Router, ESLint |
| Backend | Node.js y Express (ES Modules) |
| Librerías del backend | `pg`, `dotenv`, `cors`, `bcrypt`, `jsonwebtoken` |
| Base de datos | PostgreSQL en [Neon](https://neon.com) |
| Despliegue | Render (frontend y backend), Neon (base de datos) |
| SMS | Twilio (recordatorio diario al prestamista) |

Para la sustentación se evalúa un despliegue temporal en AWS, pero primero se termina la app con el despliegue gratuito.

## Estructura del repositorio

```text
JAY-wallet/
├── client/              Frontend (React + Vite)
│   ├── src/             App.jsx con las rutas; pantallas Login, Registro y Dashboard
│   └── package.json
├── server/              Backend (Node + Express)
│   ├── server.js        Punto de entrada
│   ├── db.js            Conexión a PostgreSQL (pg, con SSL)
│   ├── routes/          Definen las URL y qué controlador atiende cada una
│   ├── controllers/     Lógica de cada endpoint y consultas SQL
│   ├── middleware/      Verificación del JWT
│   ├── .env.example     Plantilla de variables de entorno
│   └── package.json
├── .gitignore
└── README.md
```

El backend va por capas: la ruta recibe la petición, el middleware revisa el token cuando la ruta es privada, y el controlador responde. Cuando haya reglas de negocio más pesadas (cálculo de saldos, vencimientos) se separarán en una capa de servicios.

## Cómo correrlo en local

Necesitas Node.js (versión LTS), Git y una base de datos PostgreSQL. Para desarrollo, lo más simple es crear tu propia base gratis en Neon y ejecutar el esquema (`schema.sql`) en su SQL Editor.

Clona el repo fuera de OneDrive, por ejemplo en `C:\dev`. OneDrive intenta sincronizar `node_modules` y termina bloqueando la carpeta `.git`.

```bash
git clone https://github.com/yilmar1212/JAY-wallet.git
cd JAY-wallet
```

Instala las dependencias de las dos partes:

```bash
cd server
npm install
cd ../client
npm install
```

Crea el archivo de variables de entorno del servidor:

```bash
cd ../server
cp .env.example .env              # Linux, macOS o Git Bash
Copy-Item .env.example .env       # PowerShell
```

Abre `.env` y completa los valores (tabla de abajo). El archivo tiene que llamarse exactamente `.env`; en Windows es fácil que quede como `.env.txt` o `.env.example` sin darse cuenta.

Arranca las dos partes, cada una en su terminal:

```bash
# Backend: http://localhost:3000
cd server
npm run dev

# Frontend: http://localhost:5173
cd client
npm run dev
```

Si todo salió bien, el backend imprime que quedó escuchando y que conectó con Neon, y `http://localhost:3000/api/health` responde.

### Variables de entorno

| Variable | Descripción |
|---|---|
| `PORT` | Puerto del servidor. Por defecto `3000` |
| `DATABASE_URL` | Cadena de conexión de Neon. Es una credencial: no se sube a GitHub ni se pega en chats |
| `JWT_SECRET` | Clave con la que se firman los tokens. Debe ser larga y aleatoria |
| `CLIENT_URL` | Solo en producción: URL del frontend desplegado. El backend solo acepta peticiones de ahí (CORS) |
| `BREVO_API_KEY` | Clave de la API de Brevo para enviar el correo de recuperación por HTTPS. Si existe, se usa en lugar de SMTP |
| `CORREO_REMITENTE` | Correo que aparece como remitente. Debe estar verificado en Brevo |
| `CORREO_REMITENTE_NOMBRE` | Nombre del remitente. Por defecto `JAY-wallet` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Envío por SMTP (por ejemplo Gmail con contraseña de aplicación). Sirve en local; Render gratis bloquea los puertos SMTP |
| `CRON_SECRET` | Secreto que debe enviar quien dispara los recordatorios (encabezado `x-cron-secret`). Largo y aleatorio; el mismo valor va en los secretos del repositorio de GitHub |
| `SMS_PROVEEDOR` | Proveedor de SMS. Por ahora solo `twilio` |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` | Credenciales de la cuenta de Twilio. En modo de prueba solo se envía a números verificados en la consola de Twilio |
| `TWILIO_FROM` | Número de Twilio que envía el SMS, en formato internacional (por ejemplo `+15005550006`) |

Si no hay Brevo ni SMTP configurado, en local el enlace de recuperación se imprime en la consola del backend. Lo mismo pasa con el SMS diario si no está configurado Twilio. En producción, sin Twilio, el envío del SMS falla y queda registrado en el log.

En el frontend, `VITE_API_URL` indica la URL del backend desplegado (por defecto `http://localhost:3000`).

Una forma de generar el `JWT_SECRET` o el `CRON_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

## Autenticación

Así funciona hoy el acceso a la aplicación:

1. **Registro.** El backend valida que lleguen todos los campos y que el correo no exista. Luego cifra la contraseña con bcrypt y guarda el usuario en la tabla `usuarios`. La contraseña original nunca se guarda.
2. **Login.** Busca el usuario por correo y compara la contraseña con el hash usando `bcrypt.compare`. Si coincide, firma un JWT con el id y el correo del usuario. El token vence a las 2 horas.
3. **Sesión en el frontend.** El token se guarda en `localStorage` y se envía en las peticiones a rutas privadas. Cerrar sesión es borrarlo.
4. **Rutas privadas en el backend.** El middleware revisa el token de cada petición. Sin token, o con uno inválido o vencido, responde 401.
5. **Dashboard.** Si no hay token guardado, redirige al login. Ojo: esta revisión del frontend solo mejora la experiencia. La protección de verdad está en el backend, porque lo del navegador se puede saltar.

## Base de datos

Siete tablas y una vista, todas en PostgreSQL (Neon):

| Tabla | Qué guarda |
|---|---|
| `usuarios` | Los prestamistas: nombre, correo, contraseña cifrada y teléfono (para el SMS diario) |
| `deudores` | Nombre, documento, teléfono, dirección y correo de cada deudor (y de los codeudores) |
| `prestamos` | Monto, tasa de interés, fechas, estado, codeudor y plan de pago (tipo de cuota, frecuencia y número de cuotas) |
| `cuotas` | El plan de cada préstamo: fecha, valor, interés, capital, saldo y lo pagado de cada cuota |
| `abonos` | Pagos, parciales o totales, de un préstamo |
| `proveedores` | Entidades que le prestan capital al prestamista |
| `soportes` | Referencia a los archivos que respaldan un préstamo |
| `v_prestamos_saldo` (vista) | Cada préstamo con el total abonado, el total a pagar, el saldo, el capital pendiente, la próxima cuota, la mora y la ganancia esperada y cobrada |

Algunas decisiones del diseño:

- El saldo pendiente, el estado "vencido" y el estado de cada cuota no se guardan, se calculan al consultar. Así, si se corrige un abono, el saldo se ajusta solo. El estado guardado del préstamo es `activo`, `pagado` o `anulado`.
- El dinero va en `NUMERIC(14,2)`. Con `float` se acumulan errores de redondeo.
- El codeudor es otro registro de `deudores`.
- Los deudores, préstamos y proveedores llevan `usuario_id`, y cada consulta filtra por el usuario autenticado para que nadie vea datos ajenos.

La tasa de interés es mensual. El saldo pendiente sale de las cuotas, así que incluye los intereses (ver [Cuotas, recaudo y avisos](#cuotas-recaudo-y-avisos)).

`server/db/schema.sql` tiene el esquema completo para una base nueva. Los cambios sobre una base existente están en `server/db/migraciones` (001 a 005) y se aplican con `npm run migrar` en `server`. En producción las migraciones se coordinan con el equipo antes de correrlas.

## API

Lo que existe hoy y lo que viene. Las rutas pendientes son una propuesta y pueden cambiar.

| Ruta | Descripción | Estado |
|---|---|---|
| `GET /api/health` | Comprueba que el servidor responde | Hecho |
| `POST /api/auth/registro` | Crea un usuario | Hecho |
| `POST /api/auth/login` | Inicia sesión y devuelve el token | Hecho |
| `GET /api/prueba` | Ruta protegida para probar el middleware (se quitará) | Hecho |
| `GET /api/deudores` | Listar deudores con su estado (por vencer, en mora, pagado, sin préstamo) y saldo | Hecho |
| `POST /api/deudores` | Crear un deudor; si trae `prestamo`, crea también el préstamo en la misma transacción | Hecho |
| `GET /api/deudores/:id` | Deudor con sus préstamos (saldo, codeudor) y abonos | Hecho |
| `PUT` y `DELETE /api/deudores/:id` | Editar y borrar un deudor (no se borra si tiene préstamos) | Hecho |
| `DELETE /api/deudores/:id` | Además, no se borra si es codeudor de un préstamo activo | Hecho |
| `POST /api/prestamos` | Registrar otro préstamo a un deudor existente, con plan de cuotas o pago único y codeudor (`codeudor_id` o `codeudor_nuevo`) | Hecho |
| `POST /api/prestamos/simular-cuotas` | Calcula el plan (o el pago único) sin guardar nada | Hecho |
| `GET /api/prestamos/:id/cuotas` | Tabla de amortización con el estado de cada cuota | Hecho |
| `PUT /api/prestamos/:id/plan` | Cambiar el plan de pago de un préstamo activo | Hecho |
| `PUT /api/prestamos/:id` | Corregir un préstamo que todavía no tiene abonos | Hecho |
| `POST /api/prestamos/:id/abonos` | Registrar un abono, repartido entre las cuotas; si el saldo llega a 0 el préstamo pasa a `pagado` | Hecho |
| `GET /api/recaudo?fecha=AAAA-MM-DD` | Por cobrar hoy, atrasado y cobrado en la fecha | Hecho |
| `GET` y `PUT /api/perfil` | Datos del prestamista, incluido el teléfono para el SMS diario | Hecho |
| `POST /api/cron/recordatorios` | Envía el SMS del recaudo del día a cada prestamista. Pide el encabezado `x-cron-secret` | Hecho |
| `POST /api/auth/recuperar` y `POST /api/auth/restablecer` | Recuperar la contraseña por correo | Hecho |
| `GET /api/estadisticas` | Me deben, capital, disponible, préstamos por estado y ganancia | Hecho |
| `GET /api/historial?mes=AAAA-MM` | Préstamos, abonos y vencimientos del mes | Hecho |
| `GET`, `POST` y `DELETE /api/proveedores` | Fuentes de capital (el disponible = capital − lo que me deben) | Hecho |
| `GET /api/tasas` | Tasa de cambio del día (1 USD y 1 EUR en pesos), desde la API externa ExchangeRate-API | Hecho |

## Funciones transversales

| Requisito | Cómo se cumple |
|---|---|
| API externa | `GET /api/tasas` consulta [ExchangeRate-API](https://www.exchangerate-api.com) (gratis, sin clave). Guarda el dato una hora en memoria; si la API se cae devuelve el último dato marcado como desactualizado, y si no hay ninguno responde 503 y la pantalla Principal muestra un aviso sin romperse. Se eligió esta API porque la del Banco Central Europeo no publica el peso colombiano |
| Notificaciones push | Service worker (`client/public/sw.js`) + API de Notificaciones. Al activar los avisos en la pantalla Principal, la app notifica una vez al día los préstamos en mora o que vencen en los próximos 3 días; al tocar el aviso abre el deudor. El service worker ya atiende eventos `push` para enviar avisos desde un servidor (Web Push) |
| Idiomas | Español e inglés con el botón ES/EN del encabezado (`client/src/i18n`). Cambia también el formato de fechas y moneda (`es-CO` / `en-US`). Si no se elige, usa el idioma del navegador |
| SEO | Título y descripción, Open Graph, datos estructurados schema.org, `robots.txt`, `sitemap.xml` y URL canónica en `client/index.html` y `client/public` |
| App instalable | `manifest.webmanifest` con íconos: se puede instalar en el celular desde el navegador |
| Rendimiento | Cada pantalla privada se descarga solo cuando se abre (`React.lazy`), los archivos compilados llevan un hash en el nombre para poder guardarlos en caché, sin imágenes pesadas |
| Seguridad | Contraseñas con bcrypt, JWT con vencimiento, SQL con parámetros, cabeceras seguras con `helmet`, CORS limitado al frontend y máximo 20 intentos de login cada 15 minutos por IP |

## Pruebas automatizadas

Están en `server/tests` y usan Jest y Supertest. La base de datos y la API externa se reemplazan por versiones falsas, así que las pruebas no necesitan internet ni tocan datos reales.

```bash
cd server
npm test
```

| Archivo | Qué prueba |
|---|---|
| `prestamo.test.js` | Regla 2: vencimiento anterior al inicio → 400; mismo día → 400; posterior → 201. También montos inválidos, interés del pago único, tipo de cuota por defecto y peticiones sin token o con token falso (401) |
| `cuotas.test.js` | Cálculo de las cuotas (los tres tipos, frecuencias, redondeo), reparto de abonos, estado de cada cuota y la separación de cuotas al cambiar el plan |
| `cuotasApi.test.js` | Simulación del plan y del pago único, y la tabla de amortización por la API |
| `planPrestamo.test.js` | Cambiar plan (sin abonos, con cuota pagada, a medias, interés vencido) y editar préstamo; 404 y 409 |
| `codeudor.test.js` | Datos obligatorios del deudor y codeudor obligatorio (registrado o nuevo) |
| `eliminarDeudor.test.js` | Borrar deudor: sin préstamos → 200; con préstamos o codeudor de uno activo → 409; ajeno → 404 |
| `recaudo.test.js` | Recaudo del día: por cobrar, atrasado y cobrado |
| `sms.test.js` | Recordatorio diario: secreto del cron, armado del mensaje y envío |
| `correo.test.js` y `recuperacion.test.js` | Recuperación de contraseña por correo |
| `abono.test.js` | Regla 1: abono de $80.000 con saldo de $70.000 → 400; abono exacto → 201 y el préstamo queda `pagado`; abonos a préstamos pagados o con fecha anterior → 400 |
| `tasas.test.js` | API externa: respuesta correcta, caída sin datos (503) y caída con dato anterior |
| `validaciones.test.js` | Validaciones de dinero, tasas, fechas e ids |

## Integración y despliegue continuos

`.github/workflows/ci.yml` corre en cada push a `main` y en cada Pull Request: pruebas del backend, lint y build del frontend, y construcción de la imagen Docker. Para que GitHub bloquee el merge cuando algo falle, en *Settings → Branches* se agrega una regla para `main` con *Require status checks to pass*.

**Docker (backend)**

```bash
cd server
docker build -t jay-wallet-api .
docker run -p 3000:3000 --env-file .env jay-wallet-api
```

**Despliegue**

| Parte | Dónde | Cómo |
|---|---|---|
| Parte | Dónde | URL |
|---|---|---|
| Frontend | Render (sitio estático, carpeta `client`). Variable: `VITE_API_URL` con la URL de la API | https://jay-wallet.onrender.com |
| Backend | Render (*Blueprint* con `render.yaml`). Variables: `DATABASE_URL`, `JWT_SECRET`, `CLIENT_URL`, `BREVO_API_KEY`, `CORREO_REMITENTE`, `CRON_SECRET`, `SMS_PROVEEDOR`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` y `TWILIO_FROM` | https://jay-wallet-api.onrender.com |
| Base de datos | Neon | — |

Para el SMS diario, el repositorio necesita dos secretos en *Settings → Secrets and variables → Actions*: `API_URL` (`https://jay-wallet-api.onrender.com`) y `CRON_SECRET` (el mismo valor que en Render). Los workflows programados solo corren desde `main`.

## Cómo trabajamos

Hay una sola rama estable, `main`, y una rama por tarea.

```bash
git checkout main
git pull origin main
git checkout -b feature/nombre-de-la-tarea

# trabajar, y guardar en commits pequeños
git add .
git commit -m "feat: descripción de lo que hiciste"
git push -u origin feature/nombre-de-la-tarea
```

Después se abre un Pull Request hacia `main`, otro integrante lo revisa y se une con Squash and merge. La rama se borra al terminar.

Acuerdos:

- Nadie sube directo a `main`.
- Cada rama es de una sola tarea y dura uno o dos días.
- Los mensajes de commit empiezan con `feat:`, `fix:`, `docs:`, `refactor:` o `chore:`.
- Antes de `git add .` se revisa `git status`, para no subir el `.env` ni `node_modules`.

Las tareas están en un tablero de Notion, organizadas en sprints de una semana.

## Seguridad

El repositorio es público, así que cualquiera puede ver el código y todo el historial.

- Las credenciales van solo en `server/.env`, que está en el `.gitignore`.
- Si un secreto llega a subirse, borrar el commit no sirve: hay que cambiar la clave de inmediato.
- Las consultas SQL usan parámetros, nunca texto concatenado.
- En pruebas, capturas y demos se usan datos inventados, no de personas reales.

## Avance

**Sprint 0: preparación**
- [x] Arquitectura de la información y wireframes
- [x] Diseño de la base de datos y esquema ejecutado en Neon
- [x] Repositorio, flujo de ramas y limpieza de ramas de prueba
- [x] Estructura `client/` y `server/`
- [x] Servidor Express con `/api/health`
- [x] Conexión a Neon con variables de entorno
- [x] Subir el esquema SQL al repositorio

**Sprint 1: acceso y deudores**
- [x] Registro de usuarios con contraseña cifrada
- [x] Login con JWT
- [x] Middleware de autenticación
- [x] Pantallas de login, registro y dashboard con rutas protegidas
- [x] CRUD de deudores (backend y pantallas)

**Sprint 2: préstamos y abonos**
- [x] Préstamos, abonos y cálculo del saldo
- [x] Búsqueda y filtros

**Sprint 3: panorama general** (aquí termina el MVP)
- [x] Pantalla principal, estadística e historial

**Sprint 4: cierre**
- [x] Proveedores
- [x] API externa de tasas de cambio
- [x] Notificaciones de vencimiento, idiomas (es/en), SEO y app instalable
- [x] Pruebas automatizadas de las reglas de negocio, CI con GitHub Actions y Docker
- [ ] Soportes del préstamo
- [x] Despliegue en Render
- [ ] Datos de prueba y sustentación

**Pedidos del profesor**
- [x] Plan de cuotas (tres tipos, cuatro frecuencias) y tabla de amortización
- [x] Ganancia esperada y cobrada
- [x] Recaudo del día
- [x] Avisos por WhatsApp/SMS al deudor y SMS diario al prestamista
- [x] Cambiar el plan de pago y editar préstamos sin abonos
- [x] Codeudor obligatorio y datos completos del deudor

## Equipo

| Nombre | GitHub |
|---|---|
| Yilmar | [@yilmar1212](https://github.com/yilmar1212) |
| (completar) | (completar) |
| (completar) | (completar) |

Proyecto académico con fines educativos.