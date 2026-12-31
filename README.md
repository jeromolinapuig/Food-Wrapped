# Burger Wrapped

Burger Wrapped es una aplicacion web social para registrar hamburguesas, guardar fotos y precios, consultar estadisticas personales, seguir usuarios, crear grupos y explorar rankings.

Este README esta escrito como documentacion tecnica del proyecto. No incluye credenciales, URLs reales ni claves privadas porque el repositorio puede ser publico.

## Stack

- React 19 con TypeScript.
- Vite 7 para desarrollo, build y Vitest.
- React Router con `BrowserRouter`.
- Supabase como backend: Auth, PostgREST, Realtime y Storage.
- i18next/react-i18next para traducciones.
- Material UI Icons para iconografia.
- CSS modular por componente mas estilos compartidos en `src/styles`.
- Vercel Analytics.
- Service Worker servido desde `public/sw.js`.
- Web Push estandar con VAPID y una Supabase Edge Function.

## Scripts

```bash
npm ci
npm install
npm run dev
npm run build
npm run preview
npm run test
npm run test:watch
npm run lint
```

Notas:

- `npm ci` instala exactamente las versiones de `package-lock.json` y es el comando usado en integracion continua; `npm install` queda para actualizar dependencias durante desarrollo.
- `npm run build` ejecuta `tsc -b`, `vite build` y despues genera las landings publicas localizadas.
- `npm run test` ejecuta Vitest una sola vez con `vitest run --maxWorkers 1`; no entra en modo watch y devuelve un codigo de error si falla un test.
- `npm run test:watch` mantiene Vitest abierto para desarrollo local.
- `npm run lint` analiza todo el repo salvo `dist`.

## Aplicaciones moviles (Capacitor)

La primera integracion nativa empaqueta el mismo frontend React localmente, sin cargar la web remota como una pantalla del navegador. Los proyectos `android/` e `ios/` comparten el identificador `es.burgerwrapped.app`, el logo y Supabase. No hay un backend separado.

### Compilar Android (debug)

Requisitos: Node.js 22 o superior, Android Studio, JDK 21, Android SDK Platform 36 y Build Tools 35.0.0. Configurar el SDK en Android Studio o mediante `ANDROID_HOME`. Copiar la configuracion publica de Supabase a `.env.local` (ver Variables De Entorno). No incluir claves privadas.

```bash
npm ci
npm run android:sync
npm run android:open
```

En Android Studio, seleccionar un emulador o dispositivo y ejecutar Run. Para generar una APK de prueba sin abrir el IDE:

```bash
# Linux / macOS
cd android
./gradlew :app:assembleDebug
```

En Windows, desde `android/`, ejecutar `gradlew.bat :app:assembleDebug` (PowerShell: `./gradlew.bat :app:assembleDebug`). La salida es `android/app/build/outputs/apk/debug/app-debug.apk`. Es una compilacion de depuracion, no un lanzamiento firmado para Google Play. Las instalaciones futuras deben usar el mismo certificado de firma para actualizar sin desinstalar. Ejecutar `npm run android:sync` antes de recompilar cuando cambie el frontend.

### Generar un AAB firmado (Google Play)

Consultar también la [lista de preparación de Google Play](docs/google-play-readiness.md), que separa el código preparado de las validaciones de seguridad, moderación, eliminación y configuración pendientes.

El AAB de lanzamiento usa el mismo codigo React y el mismo application ID (`es.burgerwrapped.app`), pero una clave de subida de produccion distinta de la firma debug. Google Play genera y firma los APKs que distribuye. No se puede actualizar directamente una APK debug instalada con el APK firmado por Play si los certificados son distintos; para migrar el dispositivo de pruebas, desinstalar la build debug (pierde su almacenamiento local) e instalar desde Play.

1. Crear una clave de subida privada y guardar una copia segura fuera del repo. Ejemplo en PowerShell (JDK 21 en PATH; `keytool` solicita las contrasenas de forma interactiva):

   ```powershell
   $keyPath = "$env:USERPROFILE/.burger-wrapped/burger-wrapped-upload.jks"
   New-Item -ItemType Directory -Force (Split-Path $keyPath) | Out-Null
   keytool -genkeypair -storetype JKS -keystore $keyPath -alias burger-wrapped-upload -keyalg RSA -keysize 2048 -validity 10000
   ```

2. Para compilar localmente, proporcionar estas variables de entorno en la terminal mediante tu gestor de secretos (no escribir las contrasenas en el repo ni en el historial):

   | Variable | Contenido |
   | --- | --- |
   | `BW_ANDROID_KEYSTORE_PATH` | Ruta absoluta al JKS privado. |
   | `BW_ANDROID_STORE_PASSWORD` | Contrasena del almacen. |
   | `BW_ANDROID_KEY_ALIAS` | Alias de la clave (p. ej. `burger-wrapped-upload`). |
   | `BW_ANDROID_KEY_PASSWORD` | Contrasena de la clave. |

   Configurar tambien `.env.local` con los datos publicos del Supabase de produccion (ver Variables De Entorno).

3. Ejecutar:

   ```bash
   npm ci
   npm run android:check-release
   npm run android:bundle
   ```

   El script compila y sincroniza Android, ejecuta `gradlew :app:bundleRelease` (tambien funciona en Windows con `gradlew.bat`) y verifica que el AAB este firmado con el certificado de subida. Salida: `android/app/build/outputs/bundle/release/app-release.aab`. Si faltan credenciales o no coinciden las versiones del paquete, Android e iOS, la compilacion se detiene. Las builds debug no requieren estos secretos.

### GitHub Actions: compilacion y actualizaciones de Google Play

El workflow `.github/workflows/android-release.yml` compila y verifica un AAB firmado, ejecuta la suite de aplicacion y las pruebas de release, y guarda el AAB y su SHA-256 en los artefactos de la ejecucion durante 30 dias. La subida a Play es un trabajo independiente y **esta desactivada por defecto**. No requiere cambiar Vercel ni tener otro repositorio.

#### Configuracion inicial (solo una vez)

- Crear la cuenta de desarrollador en [Play Console](https://play.google.com/console) y registrar la aplicacion con el ID existente. Completar la ficha, declaraciones de contenido y privacidad, configuracion de Play App Signing y requisitos de pruebas/revision. Generar el primer AAB con la clave real y subirlo manualmente al canal elegido para completar el alta inicial. Las cuentas personales nuevas deben cumplir los requisitos de pruebas cerradas antes de solicitar produccion.
- En GitHub **Settings > Environments**, crear `android-release`. Limitar las ramas/etiquetas de despliegue a referencias de confianza (main y tags de version). Si se quiere firmar desde otra rama para pruebas, autorizarla expresamente.
- Añadir los siguientes **environment secrets** a `android-release` (o repository secrets equivalentes):

  | Secret | Contenido |
  | --- | --- |
  | `BW_ANDROID_KEYSTORE_B64` | Archivo JKS completo codificado en Base64 (no es cifrado). |
  | `BW_ANDROID_STORE_PASSWORD` | Contrasena del JKS. |
  | `BW_ANDROID_KEY_ALIAS` | Alias. |
  | `BW_ANDROID_KEY_PASSWORD` | Contrasena de la clave. |
  | `VITE_SUPABASE_URL` | URL HTTPS de Supabase de produccion. |
  | `VITE_SUPABASE_ANON_KEY` | Clave publica anon o publishable (no service_role). |

  Para copiar el JKS codificado al portapapeles desde PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes($keyPath)) | Set-Clipboard`. Pegar directamente en el secret de GitHub, vaciar el portapapeles despues y conservar el original y las contrasenas en un lugar seguro. No enviar el JKS, Base64 ni contrasenas por chat, issue o commit.
- Configurar las variables opcionales `VITE_ANNUAL_WRAPPED_ENABLED`, `VITE_HEART_AVATAR`, `VITE_NATIVE_PUSH_ENABLED` y `VITE_NATIVE_AUTH_ENABLED` en el entorno `android-release` o en las variables del repositorio, segun las funciones habilitadas; por defecto son `false`. Activar auth nativo solo despues de configurar y probar los callbacks de Supabase.
- Para habilitar la subida automatica, en Google Cloud activar **Google Play Android Developer API**, crear una cuenta de servicio y autorizarla en **Play Console > Usuarios y permisos** con acceso unicamente a Burger Wrapped y al canal que deba gestionar. Crear una clave JSON y guardarla como secret `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` en un segundo entorno de GitHub denominado `google-play`. No compartir el JSON ni guardar su fichero en el repo. Restringir dicho entorno a `main` y a tags de version de confianza; configurar aprobaciones requeridas si se desea una confirmacion humana.
- En **Settings > Secrets and variables > Actions > Variables** (variables de repositorio, no solo del entorno), crear:

  | Variable | Valor |
  | --- | --- |
  | `GOOGLE_PLAY_AUTO_PUBLISH` | `false` inicialmente. `true` permite enviar el AAB automaticamente cuando una nueva version llega a `main`. |
  | `GOOGLE_PLAY_TRACK` | `internal` por defecto. Se puede usar el ID de un canal cerrado existente; `production` debe elegirse explicitamente cuando Play conceda acceso y se quiera distribuir a todos los usuarios. |

#### Publicar nuevas versiones

Una vez integrado este workflow en `main`, para generar un AAB sin enviar nada a Play usar **Actions > Android release > Run workflow** y dejar `publish` desmarcado. Descargar el artefacto `burger-wrapped-<version>-aab`. La primera alta de la app y sus permisos se configuran manualmente en Play Console; no crear una cuenta, claves reales o una publicacion con el workflow.

En las siguientes versiones, actualizar una sola vez `package.json`, `package-lock.json`, `android/app/build.gradle` (versionName y versionCode creciente), `ios/App/App.xcodeproj/project.pbxproj` y el changelog. Al integrar la release en `main`, el workflow compara la version y el versionCode con el commit anterior al push. Si ambos aumentan, ejecuta las pruebas y genera el AAB firmado; con `GOOGLE_PLAY_AUTO_PUBLISH=true` lo envia al canal configurado. Si la version no cambia, omite la compilacion y la subida; si solo aumenta uno de los valores o retroceden, falla antes de utilizar secretos. Las etiquetas `vX.Y.Z` son opcionales y generan solamente un artefacto; no provocan una segunda subida automatica. Se puede solicitar esa subida explicitamente con el input manual `publish` desde main. Un tag que no pertenezca a main o que no coincida con la version no es valido.

### Notas de actualización multilingües

Cada nueva versión incluye `release-notes/X.Y.Z.json` con un resumen concreto de sus cambios, redactado y traducido durante la preparación del commit a partir del changelog. El archivo JSON tiene siete claves obligatorias: `en-US`, `es-ES`, `de-DE`, `fr-FR`, `it-IT`, `ja-JP` y `th`; los valores son textos de hasta 500 caracteres, sin espacios iniciales o finales. No se requiere ningún secreto adicional ni servicio externo de traducción. Antes de abrir una PR, ejecutar `python3 scripts/release_notes.py` (o `--version X.Y.Z` para comprobar una versión concreta). CI y el publicador rechazan notas ausentes, inválidas o incompletas. El publicador envía los siete textos en `releaseNotes` de la misma versión que el AAB, al canal configurado, sin cambiar el proceso de revisión de Google Play.

La subida valida el versionCode contra los bundles y todos los tracks de Play, no reemplaza borradores ni despliegues parciales en el destino y solicita que Google no cancele una revision existente. La API inicia la publicacion para el canal configurado con estado completed; la revision, el acceso a produccion y la disponibilidad final dependen de Google. Para produccion con porcentaje gradual usar Play Console manualmente. Promover el mismo AAB de una prueba a produccion se realiza desde Play Console, sin subir de nuevo el mismo versionCode. Si un AAB de vista previa se sube a una pista de Play antes del merge, reservar un versionCode superior para el AAB final de main o promocionar manualmente el AAB existente; no intentar re-subir un codigo utilizado.

Si falla la publicacion, revisar Play Console antes de reintentar: si el versionCode ya existe, no se puede volver a subir; conservar la release existente o preparar una nueva version creciente. La version web sigue desplegandose independientemente en Vercel. No etiquetar cambios sin revisar en main. No hay automatizacion de iOS en este workflow.

Referencias oficiales: [firma de apps Android](https://developer.android.com/studio/publish/app-signing), [Play Developer API](https://developers.google.com/android-publisher/getting_started), [canales de prueba de Play Console](https://support.google.com/googleplay/android-developer/answer/14151465), [GitHub Actions](https://docs.github.com/actions).

### Preparar iOS

El proyecto Xcode y la integracion Swift Package Manager estan incluidos. Para compilar y probar se necesita macOS con Xcode compatible con la version de Capacitor, un dispositivo o simulador y, para distribucion, un equipo de firma de Apple.

```bash
npm ci
npm run ios:sync
npm run ios:open
```

Configurar Signing & Capabilities en Xcode con el equipo apropiado. Los permisos de seleccion de fotos y camara tienen descripciones iniciales; validar su comportamiento y localizar los mensajes nativos antes de publicar.

### Alcance de la primera compilacion

- El login con email y contrasena utiliza el mismo cliente Supabase. La confirmacion y recuperacion por correo siguen pasando por la web hasta activar el flujo nativo.
- Google OAuth nativo requiere configurar primero los callbacks exactos `es.burgerwrapped.app://auth/login` y `es.burgerwrapped.app://auth/reset-password` en Supabase Authentication > URL Configuration > Redirect URLs. Despues establecer `VITE_NATIVE_AUTH_ENABLED=true` en `.env.local` y recompilar. El flujo nativo usa el navegador del sistema y PKCE; comprobar login, registro, reset y arranque en frio en dispositivos reales antes de activar la variable para usuarios. Web mantiene sus redirects y autenticacion actuales.
- El registro del Service Worker y Vercel Analytics se mantienen en web y se omiten en la app nativa. Las notificaciones in-app no cambian. El transporte nativo Android usa Firebase Cloud Messaging cuando se habilita expresamente y se configuran Firebase y las nuevas RPC; iOS requiere configurar APNs y su transporte antes de habilitarlo. Web Push mantiene VAPID.
- La app nativa conserva el perfil propio y las estadisticas anuales recientes en almacenamiento local; refresca los datos desde Supabase. Los avatares y las fotos propias/publicas que ya se han mostrado se guardan en la cache privada (limite 100 MiB, caducidad por inactividad de 30 dias). Si el sistema borra un archivo, se vuelve a descargar cuando se muestra. La cache se separa por cuenta y se descarta al cerrar sesion o cambiar de usuario. No es un modo offline completo, ni sustituye las comprobaciones de permisos del servidor.
- El enlace para compartir un post apunta al dominio publico y abre el dialogo de compartir nativo. Los PNG de Wrapped y fotos de posts se escriben en la cache privada mediante Capacitor Filesystem y se comparten con el selector nativo. Se conservan temporalmente para que la app receptora pueda leerlos y se limpian los archivos de mas de 24 horas cuando se vuelve a compartir. El manifiesto de privacidad iOS declara el acceso a fechas de archivos propios. Validar estos flujos, los selectores de fotos, teclado, barras del sistema, permisos y sesiones en dispositivos reales.
- `dist/`, los assets copiados por `cap sync`, los archivos locales de SDK, keystores, configuracion Firebase y artefactos de compilacion no deben subirse al repositorio.

La web sigue usando `npm run build` y Vercel; no hay cambios de despliegue. Para sincronizar ambas plataformas tras un build ejecutar `npm run mobile:sync`.

### Habilitar notificaciones Android

1. Registrar el ID Android `es.burgerwrapped.app` en Firebase Cloud Messaging. Guardar la configuracion cliente `android/app/google-services.json` localmente (no commitearla); en CI usar el secret `BW_FIREBASE_GOOGLE_SERVICES_JSON` del entorno de firma.
2. En un Supabase de prueba, aplicar la migracion `add_android_push_subscriptions`. Verificar aislamiento, rotacion, cierre de sesion y borrado en la integracion local. Las suscripciones nativas usan la misma cola de campanas y preferencias de Web Push.
3. Configurar el secreto de servidor `FCM_SERVICE_ACCOUNT_JSON` de una cuenta de servicio limitada a FCM. No reutilizar la clave de firma o de publicacion Play ni incluir la cuenta de servicio en el frontend. Desplegar las Edge Functions `send-push`, `preview-admin-push`, `send-admin-push-now` y `dispatch-admin-push` con sus controles existentes antes de registrar ningun dispositivo.
4. Para generar una build de pruebas firmada en GitHub Actions, ejecutar manualmente `Android release` desde la rama de desarrollo con `native_preview` marcado y `publish` desmarcado. Este modo activa exclusivamente para esa compilacion `VITE_NATIVE_PUSH_ENABLED=true` y `VITE_NATIVE_AUTH_ENABLED=true`, sin cambiar las variables globales ni publicar en Play; probar permiso, activacion manual desde ajustes, recepcion en segundo plano, tap, desactivacion y cierre de sesion. Probar tambien web y campanas administrativas. El texto Android de actividad es generico para no revelar nombres o contenido en pantalla bloqueada; el detalle se consulta autenticado. La prueba real de entrega FCM depende del proyecto Firebase y del dispositivo.
5. Revisar la declaracion de privacidad y los datos de seguridad Play para el nuevo proveedor e identificadores de dispositivo antes de publicar. No activar iOS hasta integrar APNs, entitlements y su firma real.

## Integracion Continua

El workflow `.github/workflows/ci.yml` se ejecuta en cada pull request y en los cambios de `main` con Node.js 22. Instala desde el lockfile mediante `npm ci`, ejecuta la suite completa con `npm run test` y solo construye la aplicacion con `npm run build` si los tests terminan correctamente.

El build no necesita credenciales para compilar. Una suite importa el cliente Supabase durante su inicializacion, por lo que el paso de tests usa `https://example.invalid` y una clave ficticia como placeholders no enrutables; no permiten acceder a ningun proyecto. Las variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` reales solo son necesarias al ejecutar la aplicacion contra Supabase, mientras que `VITE_HEART_AVATAR` y `VITE_VAPID_PUBLIC_KEY` son opcionales para sus funciones correspondientes. No se guardan credenciales ni secretos en el workflow.

## Variables De Entorno

Crear un `.env.local` local, sin subirlo al repositorio:

```env
VITE_SUPABASE_URL=https://PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=PUBLIC_SUPABASE_ANON_KEY
VITE_HEART_AVATAR=false
VITE_ANNUAL_WRAPPED_ENABLED=false
VITE_VAPID_PUBLIC_KEY=PUBLIC_VAPID_KEY
```

Variables usadas:

- `VITE_SUPABASE_URL`: URL publica del proyecto Supabase.
- `VITE_SUPABASE_ANON_KEY`: clave anon/public de Supabase. Es publica en frontend, por lo que la seguridad debe vivir en RLS y policies.
- `VITE_HEART_AVATAR`: feature flag opcional. Si es `true`, cambia la forma del avatar a corazon.
- `VITE_ANNUAL_WRAPPED_ENABLED`: activa el acceso a Wrapped desde Inicio y Mas, y habilita `/wrapped` cuando su valor es `true` y la fecha local esta entre el 15 de diciembre y el 31 de enero, ambos incluidos. En enero se muestra la edición del año anterior. Fuera de temporada, `/wrapped` redirige al inicio. En Inicio, Wrapped sustituye temporalmente al acceso al calendario. El valor por defecto es desactivado.
- `VITE_VAPID_PUBLIC_KEY`: clave publica VAPID usada por el navegador para crear la suscripcion Web Push.
- `VITE_NATIVE_PUSH_ENABLED`: opcional (por defecto `false`); activa las notificaciones Android solamente tras configurar Firebase, aplicar la migracion correspondiente, desplegar las funciones y validar el flujo. No activa iOS ni modifica Web Push.
- `VITE_NATIVE_AUTH_ENABLED`: opcional (por defecto `false`); activa PKCE y callbacks de auth nativos tras configurar los redirect URLs de Supabase. No afecta al flujo web.

Seguridad:

- No usar `service_role` en Vite ni en ningun archivo del cliente.
- No commitear `.env.local`.
- No documentar URLs reales de proyectos privados si no quieres asociarlas al repo publico.
- Asumir que cualquier variable `VITE_*` queda visible en el bundle final.

## Arranque De La App

`index.html` aplica `bw-theme` antes del primer render. El logo permanece mientras se resuelve la sesión. El generador conserva el contenido localizado en `#bw-static`, visible sin JavaScript o si el paquete inicial tarda más de 10 segundos en arrancar. Las rutas secundarias se cargan con `React.lazy` y `Suspense`.

Entrada principal:

- `src/main.tsx`

Responsabilidades:

- Importa CSS global.
- Inicializa i18n.
- Lee `VITE_HEART_AVATAR`.
- Monta `App` dentro de `BrowserRouter` y `PreferencesProvider`.
- En web, activa Vercel Analytics y registra `/sw.js` al cargar la pagina.
- En Android/iOS, monta el puente de Capacitor para navegacion y callbacks de auth (si estan configurados).
- El Service Worker recibe eventos `push`, muestra la notificacion del sistema y abre el deep link al pulsarla.

Cliente Supabase:

- `src/lib/supabaseClient.ts`

```ts
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
```

## Rutas

Definidas en `src/App.tsx`.

| Ruta               | Pantalla                               | Acceso esperado                  |
| ------------------ | -------------------------------------- | -------------------------------- |
| `/`                | Dashboard si hay sesion, landing si no | Mixto                            |
| `/home`            | Alias/navegacion hacia inicio          | Mixto                            |
| `/feed`            | Feed social                            | Mixto                            |
| `/search`          | Busqueda de usuarios, restaurantes y burgers | Mixto                       |
| `/burgers/:restaurantId/:burgerId` | Detalle publico accesible de una burger | Mixto con privacidad          |
| `/more`            | Hub de herramientas secundarias        | Autenticado                      |
| `/profile`         | Perfil propio                          | Autenticado                      |
| `/profile/settings`| Ajustes del perfil y de la cuenta      | Autenticado                      |
| `/groups`          | Listado y gestion de grupos            | Autenticado                      |
| `/ranking`         | Ranking global                         | Autenticado                      |
| `/groups/:groupId` | Detalle de grupo                       | Autenticado/miembro segun logica |
| `/users/:userId`   | Dashboard publico de usuario           | Mixto con privacidad             |
| `/posts/:entryId`  | Detalle de post                        | Mixto segun visibilidad          |
| `/saved`           | Posts guardados                        | Autenticado                      |
| `/burger-wishlist` | Burgers para probar                    | Autenticado                      |
| `/burger-calendar` | Calendario personal de hamburguesas    | Autenticado                      |
| `/restaurants`     | Redireccion legacy a `/search`         | Mixto                            |
| `/my-top-burgers`  | Ranking personal de hamburguesas       | Autenticado                      |
| `/wrapped`         | Historias y resumen anual de burgers   | Autenticado con el flag activo y en temporada |
| `/login`           | Login/signup/OAuth                     | Publico                          |
| `/auth`            | Redireccion a `/login`                 | Publico                          |
| `/privacy`         | Privacidad                             | Publico                          |
| `/setup-username`  | Configuracion inicial de username      | Autenticado                      |
| `/reset-password`  | Reset de password                      | Publico/con sesion de reset      |
| `/admin/feed`      | Moderacion feed                        | Admin                            |
| `/admin/users`     | Gestion de usuarios                    | Admin                            |
| `/admin/reports`   | Reportes                               | Admin                            |
| `/admin/notifications` | Campanas push administrativas      | Admin                            |
| `*`                | Redireccion a `/`                      | Publico                          |

### Landings Publicas Localizadas

La aplicacion sirve la landing en espanol desde `/` y las variantes `/en`, `/fr`, `/de`, `/it`, `/th` y `/ja` cuando no hay sesion. Estas rutas de un solo segmento se validan como idiomas soportados; cualquier otro segmento desconocido redirige a `/` y no sustituye las rutas funcionales como `/burgers/:restaurantId/:burgerId`.

Durante `npm run build`, Vite crea primero `dist/index.html` y `scripts/generate-localized-landing.mjs` lo completa con contenido HTML rastreable, metadatos localizados, canonical, `hreflang` y JSON-LD. El espanol conserva `dist/index.html`; los otros seis idiomas se escriben en `dist/<idioma>/index.html`. El mismo script regenera `dist/sitemap.xml` con las siete URLs publicas. La rewrite de `vercel.json` permite que React Router resuelva el resto de rutas profundas.

Buscar recuerda la ultima categoria seleccionada (usuarios, restaurantes o burgers) durante la sesion del navegador, tambien al volver con Back desde un detalle. Se guarda unicamente la categoria en `sessionStorage`, sin consultas ni resultados, y se actualiza la entrada actual del historial sin anadir pasos al boton Back. Los accesos que indican `activeSearchTab` tienen prioridad; si no hay una seleccion valida, se abre Usuarios. Los fallos al leer o guardar esta preferencia no bloquean el cambio de categoria.

## Modulos Principales

### `App.tsx`

Orquesta:

- Sesion Supabase (`auth.getSession`, `auth.onAuthStateChange`).
- Redirecciones de auth, setup de username y reset password.
- Rutas principales.
- Layouts bloqueados para usuarios no autenticados.
- Acceso admin mediante flags/perfil.

### Dashboard

Archivos:

- `src/components/Dashboard/Dashboard.tsx`
- `src/components/Dashboard/Dashboard.css`

Responsabilidades:

- Cargar entradas del usuario del año activo.
- Calcular estadisticas anuales.
- Calcular el gasto anual convirtiendo cada precio desde la moneda guardada en la entrada a la moneda seleccionada por el usuario antes de sumar, evitando mezclar importes nominales de monedas distintas.
- Mostrar filtros por mes, precio y tipo de carne.
- Mostrar historial mediante `FeedTabs`.
- Gestionar add/edit/delete de entradas.
- Cargar invitaciones, grupos, notificaciones y datos del perfil.
- El recordatorio de personalizacion incompleta del perfil se muestra desde la navegacion, no como modal de inicio.

Llamadas Supabase relevantes:

- `entries`: lectura, insercion indirecta via modal, soft delete.
- `groups`: conteo y metadata de grupos.
- `group_members`: membresia de grupos.
- `group_invitations`: invitaciones pendientes.
- `profiles`: username/display name.
- `entry_bookmarks`: deteccion de guardados.

### Mas

Archivos:

- `src/components/MorePage/MorePage.tsx`
- `src/components/MorePage/MorePage.css`

Responsabilidades:

- Agrupar en `/more` las herramientas personales y sociales que no forman parte de la navegacion principal.
- Mantener el indicador de invitaciones pendientes en el acceso a Grupos.
- Destacar temporalmente una herramienta mediante la propiedad `badge: 'new'` de su configuracion.

Regla para nuevas herramientas:

- Cuando se anada una nueva funcionalidad a la pagina Mas, su opcion debe marcarse con `badge: 'new'`.
- En ese mismo cambio se debe retirar el badge de la opcion que estaba marcada anteriormente, de modo que solo haya una funcionalidad con la etiqueta `Nuevo`.
- El badge es un destacado temporal del frontend y no requiere persistencia en Supabase.

### Feed

Archivos:

- `src/components/FeedTabs/useFeedEntries.ts`
- `src/components/FeedTabs/FeedTabs.tsx`
- `src/components/FeedTabs/FeedEntryCard.tsx`
- `src/components/FeedPage/FeedPage.tsx`

Responsabilidades:

- Cargar feed global, following, feed de usuario, grupos, guardados o filtros de restaurante.
- Aplicar privacidad de perfiles.
- Aplicar filtros de mes, precio y tipo de carne.
- Paginacion con cursor `datetime + id`.
- Realtime de `entries`.
- Likes, guardados, comentarios, reportes y compartir posts.

Tablas:

- `entries`
- `profiles`
- `follows`
- `entry_likes`
- `entry_bookmarks`
- `entry_reports` desde el flujo de reportar post

Notas de privacidad:

- Perfiles privados se filtran en cliente, pero esto no sustituye RLS.
- RLS debe impedir lectura de entradas privadas o perfiles no autorizados aunque alguien llame directamente a Supabase.

### Posts Guardados

Archivo:

- `src/components/SavedPostsPage/SavedPostsPage.tsx`

Responsabilidades:

- Cargar posts guardados por el usuario.
- Reutilizar `FeedTabs` con filtro por ids guardados.
- Refrescar la vista cuando cambian bookmarks desde otros componentes.
- Navegar a detalle de post manteniendo retorno a `/saved`.

Tablas:

- `entry_bookmarks`
- `entries` mediante `FeedTabs`

### Catalogo Y Detalle De Burgers

Archivos:

- `src/components/BurgerCatalog/BurgerCatalog.tsx`
- `src/components/BurgerCatalog/useBurgerEntries.ts`

Responsabilidades:

- Mostrar colecciones personales, descubrimiento de burgers y el detalle por restaurante y burger.
- Buscar burgers por su nombre o por el restaurante al que pertenecen, tanto desde el buscador unificado como desde el catalogo. Se admiten coincidencias parciales y se ignoran mayusculas, tildes latinas, signos y espacios sin perder caracteres japoneses ni tailandeses; se conservan la ordenacion y la navegacion a cada ficha.
- Respetar el idioma seleccionado y traducir etiquetas y estados en los siete idiomas.
- Marcar con candado tanto los posts privados como los posts de perfiles privados.
- Distinguir los posts propios en la lista bajo una ficha de burger con borde rosa, fondo suave y la etiqueta traducida "Tu publicacion", junto al aviso de privacidad cuando corresponda. La marca depende del usuario actual y desaparece al cambiar de sesion o entrar como visitante.
- Mostrar a otros usuarios una tarjeta privada sin foto, autor, fecha, puntuacion ni enlace al post. El propietario puede consultar sus propios posts con el indicador de privacidad.
- Excluir las publicaciones bloqueadas de las puntuaciones y evitar que sus fotos aparezcan como portada o destacadas.
- Elegir las portadas del catalogo, colecciones y detalle por likes entre las fotos publicas disponibles en cada vista, desempatando por fecha mas reciente y luego por ID de post. Si no hay fotos publicas, solo se permite una foto privada accesible para su propietario. Se completan todos los lotes y paginas de likes antes de mostrar resultados; sus errores admiten reintento.
- Mostrar la distribucion de notas exactas, incluidas medias estrellas desde 0,5 hasta 5 y otros decimales existentes, con las notas distribuidas horizontalmente en una escala numerica y columnas verticales. Una linea vertical discontinua marca la media sin redondearla a una categoria; la leyenda traducida muestra hasta dos decimales. Las barras y la media comparten la misma escala, incluso con notas intermedias, y las etiquetas conservan espacio mediante desplazamiento horizontal cuando sea necesario en movil. La media conserva las notas originales y excluye las mismas publicaciones bloqueadas y notas ausentes que el grafico; no redondear cada valoracion antes de agruparla.
- Mostrar solo el loader en el contenido hasta completar posts y likes, sin adelantar botones de wishlist ni una portada provisional. La foto principal aparece directamente con la seleccion definitiva por likes; los fallos de likes permiten reintentar y las respuestas de otra ficha o usuario se descartan.
- Consultar solo `id` e `is_private` de los perfiles y solicitar fotos unicamente de las publicaciones visibles.
- Guardar para probar desde una ficha con al menos un post accesible. Hasta completar las consultas de wishlist y posts propios, la accion permanece deshabilitada; una burger probada o con post propio no puede guardarse otra vez desde la ficha.
- Elegir `source_entry_id`, foto y moneda exclusivamente de un post accesible: al guardar desde la ficha se prioriza la foto publica con mas likes que se muestra en la portada y, si no existe, el primer post visible. Las fotos destacadas nunca incluyen contenido privado.
- Mostrar el estado pendiente tras guardar y confirmar su retirada. Los errores de consulta o escritura permiten reintentar y conservan el ultimo estado confirmado. Las peticiones de otro usuario o ficha no pueden restaurar datos anteriores.
- Agrupar bajo el resumen los botones de wishlist: guardar con fondo rosa y "Ver mi lista" con borde y fondo de superficie, adaptados al ancho movil y a ambos temas. En estados sin contenido accesible se conserva el acceso a la lista.
- Permitir que visitantes sin sesion consulten contenido accesible y abran login para guardar, sin consultar su wishlist ni escribir datos.
- Reintentar errores de carga del catalogo, colecciones y detalle sin recargar la app, conservando busqueda, orden y pestana, y volviendo a comprobar privacidad antes de pedir fotos.

Las consultas usan `entries`, `profiles` y `entry_likes` con los permisos RLS existentes. Las tarjetas privadas representan unicamente registros que Supabase permite consultar; no se amplian policies ni se infiere contenido que RLS oculta. Si no puede comprobarse la privacidad, el contenido permanece bloqueado.

### Entradas

Archivo principal:

- `src/components/AddEntryModal/AddEntryModal.tsx`

Responsabilidades:

- Crear entradas.
- Validar formulario con schema local.
- Comprimir/cropear imagenes.
- Subir foto a Supabase Storage.
- Insertar registro en `entries`.
- Anadir o quitar hasta tres fotos extra en el paso de foto o al editar un post propio. Si se seleccionan varias, se usa el mismo recortador para revisar cada foto en orden y decidir si se guarda o se omite. Las fotos extra se conservan al guardar un borrador y se pueden recorrer en el feed y en el detalle.

Storage:

- Bucket `food-photos`.
- Se usa `supabase.storage.from('food-photos').upload(...)`.
- Se obtiene URL con `getPublicUrl(...)`.
- Las fotos extra se guardan en el bucket privado `entry-extra-photos`. La aplicacion solicita URLs firmadas de cinco minutos para precargar las fotos cuando el post se acerca a la zona visible. La foto principal conserva su almacenamiento actual.
- Antes de desplegar el frontend, aplicar `supabase/migrations/20261201000100_add_entry_extra_photos.sql` al proyecto Supabase. La migracion agrega columnas a `entries` y `entry_drafts`, y crea el bucket y sus policies. Las entradas existentes siguen funcionando con sus fotos actuales.

Seguridad recomendada:

- Limitar tipos MIME en policies o validaciones backend si existen.
- Limitar tamano de archivo.
- Evitar buckets publicos si el producto requiere privacidad real de imagenes.
- Si el bucket es publico, cualquier URL publicada puede ser compartida.

### Perfil

Archivo:

- `src/components/ProfilePage/ProfilePage.tsx`

Responsabilidades:

- Editar username, display name, bio, avatar y preferencias burger.
- Mostrar progreso de personalizacion del perfil.
- Generar una frase de burger ideal desde claves traducibles, sin persistir texto localizado.
- Cambiar password via `supabase.auth.updateUser`.
- Refrescar sesion.
- Logout.
- Gestionar marcos/avatar frame.
- Consultar resultados mensuales para desbloquear marcos de avatar.

Storage:

- Bucket `avatars`.
- Sube avatar con `upsert: true`.
- Elimina avatar anterior cuando detecta path previo en URL publica.

Tablas:

- `profiles`
- `entries` para datos auxiliares de perfil y frames.
- `follows` para contadores y listas.
- `monthly_frame_results` para marcos mensuales desbloqueables.

### Grupos

Archivos:

- `src/components/GroupsPage/GroupsPage.tsx`
- `src/components/GroupPage/GroupPage.tsx`
- `src/components/CreateGroupModal/CreateGroupModal.tsx`
- `src/components/GroupManageModal/GroupManageModal.tsx`
- `src/components/GroupInvitesModal/GroupInvitesModal.tsx`
- `src/repos/groupRepository.ts`
- `src/usecases/useGroups.ts`

Responsabilidades:

- Crear grupos.
- Invitar amigos mutuos.
- Aceptar/rechazar invitaciones.
- Gestionar miembros.
- Mostrar feed y ranking/estadisticas de grupo.

Tablas:

- `groups`
- `group_members`
- `group_invitations`
- `profiles`
- `follows`
- `entries`

Reglas de negocio visibles:

- Solo se invitan usuarios relacionados por follows segun flujo actual.
- Hay limite de grupos (`MAX_GROUPS` en componentes/usecases).
- El frontend detecta errores de limite por texto, pero la restriccion debe estar reforzada en base de datos.

### My Top Burgers

Archivos:

- `src/components/MyTopBurgersPage/MyTopBurgersPage.tsx`
- `src/components/MyTopBurgersPage/MyTopBurgersPage.css`

Responsabilidades:

- Cargar entradas del usuario que sean hamburguesas de restaurante.
- Agrupar por restaurante y nombre de hamburguesa.
- Calcular rating medio.
- Mostrar precio:
  - Si solo hay una entrada: `Precio`.
  - Si hay varias entradas: `Mayor precio registrado`.
- Ordenar por nota o precio.
- Abrir modal con los posts de una burger.
- Abrir visor de foto desde el modal.

Query base:

- Tabla `entries`.
- Filtros:
  - `user_id = session.user.id`
  - `is_burger = true`
  - `burger_origin = restaurant`
  - `restaurant_id is not null`
  - `deleted_at is null` mediante `whereNotDeleted`
- Relaciones:
  - `restaurants(name)`
  - `burgers(name)`

### Burgers Para Probar

Archivo:

- `src/components/BurgerWishlistPage/BurgerWishlistPage.tsx`
- `src/components/BurgerCatalog/BurgerWishlistAction.tsx`
- `src/lib/burgerWishlist.ts` (consultas de estado y escritura de pendientes compartidas con el feed)

Responsabilidades:

- Mostrar la lista privada de hamburguesas de restaurante que el usuario quiere probar.
- Permitir quitar burgers pendientes.
- Permitir marcar una burger como probada con una nota privada.
- Guardar la foto del post elegido cuando se marca una burger como probada.
- Mostrar burgers probadas desde este flujo en la pagina de restaurantes como cards privadas diferenciadas.
- Mostrar en posts de otros usuarios si la burger esta pendiente o ya fue probada por el usuario.
- Abrir la ficha mediante `/burgers/:restaurantId/:burgerId` sin interferir con el visor de fotos ni con quitar/marcar como probada. La navegacion desde la lista guarda un retorno explicito a `/burger-wishlist`; la ficha tambien ofrece un enlace a la lista para accesos directos y errores de carga.
- Recordar en la interfaz que la lista es privada. La ruta `/burger-wishlist` sigue requiriendo sesion.

Tablas:

- `burger_wishlist`
- `entries` para detectar burgers ya registradas por el usuario sin duplicar posts ni estadisticas.
- Relaciones:
  - `restaurants(name)`
  - `burgers(name, meat_type)`

Regla de negocio visible:

- Marcar una burger como probada desde este flujo no inserta en `entries`, por lo que no cuenta como post ni afecta estadisticas basadas en posts.
- Guardar o quitar una pendiente desde la ficha escribe exclusivamente en `burger_wishlist`, usa la clave `user_id,restaurant_id,burger_id` y emite `bw-burger-wishlist-updated` para mantener las vistas sincronizadas. El guardado bloquea dobles envios y la retirada se limita a filas `want_to_try`.

La integracion reutiliza las policies RLS y la unicidad existentes. No requiere tablas, RPC ni permisos nuevos. Las pruebas locales con mocks no verifican las policies desplegadas, los constraints reales ni la privacidad del bucket de fotos.

Validacion manual pendiente, exclusivamente en un entorno de pruebas autorizado con datos ficticios:

1. En movil y en ingles, buscar una burger, abrir su ficha y guardarla para probar; comprobar una sola pendiente en la wishlist y ninguna entrada ni cambio en estadisticas.
2. Abrir la ficha desde la wishlist y volver; repetir con una URL directa y el enlace a la lista. Comprobar tambien el visor de fotos y la accion de marcar como probada que ya existe en la wishlist.
3. Quitar la pendiente con confirmacion y comprobar el estado de ficha y wishlist tras recargar.
4. Simular un fallo de red al cargar y al guardar; recuperar con Reintentar y comprobar que se mantienen busqueda y ordenacion.
5. Revisar teclado, foco, movil, light/dark mode y un caso con publicaciones bloqueadas; comprobar que estas no aportan referencias, fotos ni metadatos al guardado.

### Restaurantes

Archivo:

- `src/components/RestaurantSearchPage/RestaurantSearchPage.tsx`

Responsabilidades:

- Buscar/seleccionar restaurantes.
- Mostrar posts asociados.
- Navegar a detalle de post.
- Mostrar estados privados de burgers pendientes o probadas por el usuario.

Tablas:

- `entries`
- `restaurants`
- `burger_wishlist`
- `follows`
- `profiles`
- Relaciones de `burgers` segun selects de entradas.

### Rankings

Archivo:

- `src/components/GlobalRankingPage/GlobalRankingPage.tsx`

Responsabilidades:

- Mostrar ranking global.
- Navegar a perfiles de usuario.
- Calcular metricas a partir de entradas.

Tablas:

- `entries`
- `profiles`

### Comentarios

Archivos:

- `src/components/Comments/useEntryComments.ts`
- `src/components/Comments/EntryComments.tsx`
- `src/components/Comments/CommentConfirmDialog.tsx`

Responsabilidades:

- Cargar comentarios completos o previews por entrada.
- Crear comentarios autenticados con limite de longitud.
- Eliminar comentarios propios o moderados por administradores.
- Resolver perfiles, avatares y marcos de autores.

Tablas:

- `entry_comments`
- `profiles`

### Notificaciones

Archivo:

- `src/components/NotificationsDrawer/NotificationsDrawer.tsx`
- `src/components/PushNotifications/PushNotificationPrompt.tsx`
- `src/components/PushNotifications/PushNotificationSettings.tsx`
- `src/components/AdminNotificationsPage/AdminNotificationsPage.tsx`
- `src/lib/pushNotifications.ts`
- `public/sw.js`
- `supabase/functions/send-push/index.ts`
- `supabase/functions/preview-admin-push/index.ts`
- `supabase/functions/dispatch-admin-push/index.ts`
- `supabase/functions/send-admin-push-now/index.ts`

Responsabilidades:

- Mostrar notificaciones derivadas de likes, comentarios, follows, grupos o contexto de entradas.
- Resolver nombres de usuarios y grupos.
- Pedir permiso solo tras una accion explicita del usuario y mostrar antes un modal explicativo propio.
- Guiar a usuarios de iPhone/iPad para instalar la PWA antes de pedir permiso.
- Registrar y retirar suscripciones por dispositivo.
- Permitir elegir push de likes, comentarios, follows, invitaciones y avisos administrativos.
- Enviar Web Push desde una Edge Function; las claves privadas VAPID nunca se exponen al cliente.
- Permitir que un administrador cree, edite y cancele campañas push antes de que empiecen a enviarse.
- Permitir elegir entre envío inmediato con confirmación o programación por hora local.
- Programar cada entrega en la fecha y hora local IANA registrada por cada dispositivo.
- Previsualizar el título, mensaje y deep link exclusivamente en el dispositivo administrador actual.
- Procesar las campañas programadas mediante un Cron de Supabase protegido por secreto y conservar el estado de cada entrega.

Tablas:

- `profiles`
- `groups`
- `entries`
- `entry_likes`
- `entry_comments`
- `follows`
- `group_invitations`
- `notifications`
- `notification_preferences`
- `push_subscriptions`
- `admin_notification_campaigns`
- `admin_notification_deliveries`

La migracion, los triggers, las policies RLS y el backfill de la bandeja estan en
`supabase/migrations/20260714000100_add_web_push_notifications.sql`.

La programación administrativa, sus entregas por dispositivo y sus RPC protegidas están en
`supabase/migrations/20260714000200_add_scheduled_admin_push_notifications.sql`. La configuración
de secrets, despliegue y Cron está documentada en `supabase/README.md`.

El envío administrativo inmediato y su seguimiento reutilizando la cola están en
`supabase/migrations/20260714000300_add_immediate_admin_push_notifications.sql`.

La preferencia independiente para avisos administrativos está en
`supabase/migrations/20260714000400_add_admin_announcement_preference.sql`.

### Anuncios De Funcionalidad

Archivo:

- `src/components/FeatureAnnouncementModal/FeatureAnnouncementModal.tsx`

Responsabilidades:

- Mostrar novedades destacadas a usuarios autenticados.
- Persistir el anuncio visto por usuario en Supabase.
- Permitir navegar al feed desde el anuncio.

Tablas:

- `user_feature_announcements`

### Administracion

Archivos:

- `src/components/AdminFeedPage/AdminFeedPage.tsx`
- `src/components/AdminUsersPage/AdminUsersPage.tsx`
- `src/components/AdminReportsPage/AdminReportsPage.tsx`
- `src/components/AdminNotificationsPage/AdminNotificationsPage.tsx`

Responsabilidades:

- Activar modo admin desde el perfil si `profiles.is_admin` lo permite.
- Moderar publicaciones y comentarios desde el feed admin.
- Editar u ocultar posts mediante soft delete.
- Buscar usuarios y abrir sus dashboards en vista admin.
- Revisar reportes pendientes y marcarlos como resueltos o descartados.
- Enviar campañas push al instante o crear, previsualizar, editar y cancelar campañas programadas.

Tablas:

- `profiles`
- `entries`
- `entry_comments` mediante el feed admin.
- `entry_reports`
- `admin_notification_campaigns`
- `admin_notification_deliveries`

## Supabase: Tablas Usadas Por El Cliente

El cliente referencia estas tablas directamente:

- `burger_wishlist`
- `burgers`
- `entry_drafts`
- `entries`
- `entry_bookmarks`
- `entry_comments`
- `entry_likes`
- `entry_reports`
- `exchange_rates`
- `follows`
- `group_invitations`
- `group_members`
- `groups`
- `monthly_frame_results`
- `profiles`
- `notifications`
- `notification_preferences`
- `push_subscriptions`
- `admin_notification_campaigns`
- `admin_notification_deliveries`
- `restaurants`
- `user_feature_announcements`

Algunas de estas tablas tambien se usan como relaciones embebidas en selects, especialmente `restaurants` y `burgers`.

Si estas tablas existen en Supabase, sus policies deben considerarse parte critica de la seguridad.

## Supabase Auth

Flujos usados:

- `auth.getSession()`: recuperar sesion inicial.
- `auth.onAuthStateChange(...)`: reaccionar a login/logout/reset.
- `auth.signUp(...)`: registro con email/password.
- `auth.signInWithPassword(...)`: login email/password.
- `auth.signInWithOAuth(...)`: OAuth.
- `auth.resetPasswordForEmail(...)`: envio de reset.
- `auth.updateUser(...)`: actualizar password y metadata.
- `auth.refreshSession()`: refrescar datos de sesion.
- `auth.signOut()`: logout.
- `auth.getUser()`: validacion puntual del usuario autenticado.

Seguridad:

- No confiar en `user_metadata` para permisos sensibles.
- La UI puede ocultar admin, pero las policies/RPC/backend deben hacer cumplir permisos.
- Configurar redirects permitidos en Supabase Auth para dominios de produccion y desarrollo.
- Revisar expiracion de sesiones y proveedores OAuth desde Supabase Dashboard.

## Supabase Storage

Buckets usados:

- `food-photos`: fotos de entradas publicadas y fotos temporales de borradores.
- `entry-extra-photos`: fotos adicionales de entradas y borradores con acceso mediante URL firmada.
- `avatars`: avatares de usuario.

Operaciones:

- `upload(...)`
- `getPublicUrl(...)`
- `remove(...)` en avatar anterior

Recomendaciones para repo publico:

- Documentar nombres de buckets esta bien; no documentar URLs privadas ni tokens.
- Si los buckets son publicos, no subir contenido sensible.
- Si se requiere privacidad, usar buckets privados y URLs firmadas.
- Las policies de Storage deben impedir que un usuario sobrescriba o borre archivos de otro usuario.
- Usar paths que incluyan `user.id` y validar en policies.

## Supabase Exchange Rates

La tabla `exchange_rates` se usa para convertir importes entre las monedas soportadas por el cliente. El frontend puede convertir importes en memoria, pero Supabase debe tener tasas actualizadas para evitar depender solo de los fallbacks del bundle.

Monedas actuales:

- `EUR`
- `USD`
- `GBP`
- `AED`
- `THB`
- `JPY`

SQL de seed/update para generar todos los pares cruzados entre monedas soportadas:

```sql
with eur_rates as (
  select * from (values
    ('EUR', 1::numeric),
    ('AED', 4.27479::numeric),
    ('GBP', 0.86433::numeric),
    ('JPY', 186.08::numeric),
    ('THB', 37.987::numeric),
    ('USD', 1.164::numeric)
  ) as v(currency, eur_rate)
),
all_rates as (
  select
    base.currency as base_currency,
    target.currency as target_currency,
    target.eur_rate / base.eur_rate as rate
  from eur_rates base
  cross join eur_rates target
  where base.currency <> target.currency
)
insert into exchange_rates (base_currency, target_currency, rate, fetched_at)
select base_currency, target_currency, rate, now()
from all_rates
on conflict (base_currency, target_currency)
do update set rate = excluded.rate, fetched_at = excluded.fetched_at;
```

Antes de ejecutar el SQL en produccion, actualizar los valores de `eur_rates` con tasas recientes. `AED` puede derivarse de `EUR->USD * 3.6725` si la fuente usada no publica AED directamente.

## Realtime

El feed, dashboard, grupos, follows, perfil y la bandeja de notificaciones usan canales Supabase:

- `supabase.channel(...)`
- `postgres_changes` sobre `entries`, `groups`, `group_members`, `group_invitations`, `follows` y `notifications`

Uso:

- Refrescar feed cuando cambian entradas.
- Refrescar grupos e invitaciones cuando cambia la membresia o las invitaciones.
- Refrescar contadores/listas de follows cuando cambian relaciones entre usuarios.
- Refrescar el indicador de notificaciones cuando se inserta un aviso para el usuario actual.
- Evitar refrescos excesivos con throttling local.

Seguridad:

- Realtime tambien depende de RLS.
- No exponer canales que permitan inferir actividad privada.

## Caché En Cliente

Se usa `sessionStorage` para mejorar navegacion:

- Entradas del feed.
- Opciones de meses del feed.
- Entradas del dashboard.
- Follows del feed.
- Algunos datos de perfil/grupos segun modulo.

Implicaciones:

- El cache vive en el navegador del usuario.
- No guardar secretos en `sessionStorage` o `localStorage`.
- Al cambiar policies o datos sensibles, considerar invalidar claves de cache.
- El cache no sustituye controles de acceso.

## Internacionalizacion

Configuracion:

- `src/lib/i18n.ts`

Locales:

- `src/locales/es`
- `src/locales/en`
- `src/locales/fr`
- `src/locales/de`
- `src/locales/it`
- `src/locales/th`
- `src/locales/ja`

Cuando se anade texto visible:

- Crear la key en todos los idiomas.
- Usar `defaultValue` solo como fallback, no como unica fuente.
- Mantener nombres de namespace consistentes con el componente.

Idiomas soportados en selectores y deteccion:

- `en`, `es`, `fr`, `de`, `it`, `th`, `ja`.

Monedas soportadas:

- `EUR`, `USD`, `GBP`, `AED`, `THB`, `JPY`.

## Estilos

Estructura:

- `src/index.css`: tema global y variables CSS.
- `src/styles/shared.css`: primitivas compartidas, modales, skeletons, visor de foto.
- `src/styles/layout.css`: layout comun.
- CSS por componente en cada carpeta.

Convenciones:

- Prefijo `bw-` para clases.
- No usar Bootstrap.
- Reutilizar componentes comunes (`AppShell`, `PageHeader`, `ModalBase`, `ConfirmDialog`, `UserAvatar`, etc.).
- Usar `LoadingSpinner` de `components/common` para cargas y acciones en curso, reutilizando el anillo `bw-loader-spinner`: centrado en contenido, `inline` en botones y `large` en overlays. Las etiquetas traducidas permanecen disponibles para lectores de pantalla, sin texto de carga visible. Los colores siguen el tema y la animacion respeta `prefers-reduced-motion`. Los skeletons existentes siguen reservando espacio para posts y estadisticas.
- Los modales usan `.bw-modal-backdrop` con `z-index: 100`.
- El visor de foto usa `.bw-photo-viewer-backdrop` con `z-index: 120` para aparecer sobre modales.

## Tests

Stack:

- Vitest.
- Testing Library.
- jsdom.

Setup:

- `src/test/setup.ts`

Patrones:

- Mock de Supabase por test.
- Mock de iconos MUI cuando no son relevantes.
- Tests orientados a flujos funcionales.
- Tests unitarios en utilidades (`cropImage`, `image`, `datetime`, etc.).

Comandos:

```bash
npm run test
npm test -- MyTopBurgersPage
npm test -- FeedTabs
```

## Deploy

Configuracion Vercel:

- `vercel.json`

```json
{
  "rewrites": [{ "source": "/(.*)", "destination": "/" }]
}
```

La rewrite permite que React Router maneje rutas profundas como `/posts/:entryId`.

Variables necesarias en produccion:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_HEART_AVATAR` si se quiere activar el flag
- `VITE_ANNUAL_WRAPPED_ENABLED=true` para activar Wrapped. Configurar la variable en el entorno correspondiente de Vercel (Production o Preview) y lanzar un nuevo despliegue para que el build recoja el valor.
- `VITE_VAPID_PUBLIC_KEY` con la misma clave publica configurada en los secrets de la Edge Function

No configurar claves privadas en variables `VITE_*`.

## Seguridad Para Repositorio Publico

### Lo Que Puede Estar En El Repo

- Codigo frontend.
- Nombres de tablas y buckets.
- Variables de entorno sin valores.
- Documentacion de arquitectura.
- Clave anon solo si ya es publica y las policies estan bien configuradas, aunque es mejor no ponerla en docs.

### Lo Que No Debe Estar En El Repo

- `service_role` key.
- JWT secrets.
- Passwords.
- URLs internas privadas si no quieres divulgarlas.
- Dumps de base de datos con datos reales.
- Capturas con datos personales.
- `.env.local`.
- Logs con tokens o payloads de usuarios reales.

### Controles Que Deben Vivir En Supabase

Como el cliente es publico, cualquier usuario puede inspeccionar llamadas y replicarlas. Por eso:

- Activar RLS en tablas con datos de usuario.
- Definir policies por accion: `select`, `insert`, `update`, `delete`.
- Validar propiedad por `auth.uid()`.
- Validar roles admin en la base de datos, no solo en React.
- Impedir modificar `user_id` de entradas ajenas.
- Impedir borrar/actualizar grupos ajenos.
- Impedir aceptar invitaciones de otros usuarios.
- Impedir leer entradas privadas sin permiso.
- Impedir likes/bookmarks duplicados con constraints unicas.
- Usar soft delete (`deleted_at`) de forma consistente y reforzar visibilidad en policies o vistas.

### Ejemplos De Reglas Recomendadas

No son SQL final del proyecto, solo criterios que deberian existir:

- `entries.select`: publico solo si `visibility = 'public'` y `deleted_at is null`; propietario siempre puede leer sus entradas; amigos mutuos segun privacidad si aplica.
- `entries.insert`: `user_id = auth.uid()`.
- `entries.update/delete`: solo propietario o admin.
- `profiles.update`: solo `id = auth.uid()` para campos editables.
- `entry_likes` y `entry_bookmarks`: `user_id = auth.uid()`.
- `entry_drafts`: cada usuario solo puede leer, crear, actualizar y eliminar su único borrador.
- `notifications`: cada usuario solo puede leer, marcar como leidas o borrar las suyas; no puede crear avisos directamente.
- `notification_preferences`: cada usuario solo puede gestionar sus propias preferencias.
- `push_subscriptions`: el cliente solo registra y elimina su dispositivo mediante RPC autenticadas.
- `group_invitations`: invitado solo puede ver/aceptar sus invitaciones; owner/admin del grupo puede crear invitaciones.
- Storage `avatars`: usuario solo puede escribir en su prefijo.
- Storage `food-photos`: usuario solo puede subir fotos asociadas a sus propias entradas o a su prefijo.

## Checklist Antes De Publicar Cambios

- No hay secretos en `git diff`.
- Si no se ha pedido versionado, no se ha tocado `package.json` ni la version del changelog.
- Si se ha pedido versionado, `CHANGELOG.md`, `package.json` y `package-lock.json` tienen la misma version.
- Si no se ha pedido versionado, `CHANGELOG.md` tiene la entrada en `Unreleased`.
- Nuevos textos tienen traducciones.
- Nuevas llamadas Supabase dependen de RLS, no de ocultar botones.
- Tests focalizados pasan.
- Si se cambia flujo critico, correr `npm run test`.
- Si se cambia build/configuracion, correr `npm run build`.

## Convenciones Del Proyecto

- No usar Bootstrap.
- Seguir patrones existentes antes de crear abstracciones nuevas.
- Cada funcionalidad nueva debe documentarse en `CHANGELOG.md` bajo `Unreleased`.
- No cambiar version automaticamente salvo peticion expresa.
- Cuando se pida versionar, aplicar SemVer:
  - Cambios pequenos, fixes y bugs: subir patch (`x.y.Z`).
  - Funcionalidades grandes: subir minor (`x.Y.0`).
  - Cambios muy grandes de producto, imagen corporativa o funcionalidad que cambie mucho la app: subir major (`X.0.0`).
- Cuando se cambie version, actualizar `CHANGELOG.md`, `package.json` y `package-lock.json`.
- Mantener buenas practicas y estructura coherente con ejemplos existentes.

## Instrucciones Para Trabajar Con ChatGPT/Codex

- Leer este README y `CHANGELOG.md` antes de implementar cambios.
- Revisar primero patrones existentes en componentes, hooks, repositorios, estilos y tests.
- No usar Bootstrap.
- Si se anade una funcionalidad o se modifica comportamiento, registrar el cambio en `CHANGELOG.md` dentro de `Unreleased`.
- No cambiar `package.json` ni versiones del changelog salvo peticion expresa.
- Si el usuario pide versionar, clasificar el cambio como patch, minor o major segun las convenciones del proyecto y mantener sincronizados `CHANGELOG.md`, `package.json` y `package-lock.json`.
- Si se anade texto visible, crear las claves en todos los locales soportados.
- Si se anade una moneda, actualizar selectores, filtros, `PreferencesContext`, fallbacks de tasas y el SQL de `exchange_rates`.
- Si se anade un idioma, actualizar `src/lib/i18n.ts`, `PreferencesContext`, selectores de perfil y la lista de locales del README.
- Mantener los cambios acotados al objetivo pedido y no revertir cambios ajenos.
