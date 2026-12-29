# Preparación de publicación en Google Play

Rama de trabajo: `feature/play-store-compliance`. No fusionar a main ni publicar builds en Play hasta revisar esta lista. Las migraciones ya aplicadas constan en el apartado de auditoría. Esta guía describe el estado del código, no certifica el cumplimiento de políticas o legislación.

## Antes de la verificación de la cuenta

- [x] Configuración nativa Android/iOS y compilación AAB/automatización de releases (véase README). La subida automática permanece desactivada.
- [x] Páginas públicas `/privacy`, `/terms`, `/community-guidelines`, `/delete-account` y navegación desde ajustes y landing.
- [x] Aceptación explícita de términos, con versión y fecha guardadas en un registro privado con fecha de servidor y acceso limitado a la propia sesión; bloqueo de acceso a funciones comunitarias en el frontend hasta aceptar.
- [x] Denuncia de publicaciones con respuesta de éxito/error; denuncias de usuarios y comentarios y colas privadas de moderación. La retirada de comentarios y el cierre se verifican atómicamente.
- [x] Auditar permisos críticos de perfiles, denuncias, RPC internas y registros de publicaciones; aplicar las migraciones del apartado de auditoría y verificar los casos SQL con datos sintéticos.
- [ ] Completar auditoría de las RPC y políticas restantes, incluidos los avisos del asesor de seguridad.
- [x] Implementar bloqueo reversible a nivel de datos y UI: perfiles, posts, interacciones, relaciones, grupos, notificaciones. Pruebas SQL sintéticas aprobadas. Pendiente comprobar UI en Android y acceso a enlaces públicos.
- [x] Registro de consentimiento en servidor y políticas restrictivas preparadas para nuevas publicaciones, comentarios, catálogo, grupos y subidas. Exigencia de publicación desactivada hasta validar y distribuir clientes compatibles; la versión nueva consulta el registro del servidor y puede pedir aceptar otra vez.
- [ ] Revisar los textos de privacidad, términos y normas con el titular de la cuenta; confirmar responsable, jurisdicción, contacto, retenciones, proveedores, procedimiento real de privacidad y protección de menores.
- [ ] Verificar el flujo de eliminación de cuenta de principio a fin con una cuenta de prueba, incluido el correo de soporte. La solicitud por correo no equivale por sí sola a eliminación efectiva.
- [ ] Verificar que todas las denuncias llegan al admin (incluidos comentarios y contenido de usuarios), moderación efectiva, bloqueo, revisión del caso de perfiles privados y rutas públicas.
- [ ] Preparar icono y gráfico de ficha, capturas reales de la build Android y textos de ficha; completar las declaraciones con el inventario real del AAB.

## Auditoría necesaria de Supabase

Para auditorías posteriores, ejecutar `scripts/audit-google-play-schema.sql` en SQL Editor del proyecto. Es una transacción de solo lectura y devuelve un inventario JSON de estructura, relaciones, RLS/grants, firmas de RPC, triggers y configuración de buckets. No consulta registros de usuarios ni contenidos; revisar antes de compartir que los defaults y expresiones de políticas no contengan secretos. Si el editor solo muestra el resultado de COMMIT, ejecutar el SELECT por separado dentro de la transacción de solo lectura. No compartir service-role keys, tokens, contraseñas ni datos reales. Revisar también localmente cuerpos de RPC y funciones que accedan a datos, sobre todo SECURITY DEFINER. Con el inventario se podrá diseñar, probar y aplicar el bloqueo y las operaciones de eliminación. El repositorio no incluye el esquema original completo.

### Resultado de la auditoría y aplicación (29/12/2026)

Se confirmó el proyecto conectado de producción cotejando su URL con la configuración de la aplicación. La auditoría encontró que el rol `authenticated` podía escribir `profiles.is_admin` y ejecutar RPC internas que debían estar reservadas al servidor. POST/UPDATE de denuncias de publicaciones también necesitaban restricciones adicionales. Se detectó acceso directo a registros de posts eliminados mediante una consulta bajo el rol `anon`.

**Migraciones aplicadas y verificadas en Supabase** (los nombres de archivo coinciden con las versiones asignadas por el historial remoto; sustituyen a los dos nombres provisionales de la rama):

| Versión | Nombre | Resultado |
| --- | --- | --- |
| 20261229102723 | harden_admin_and_report_permissions | Rol admin protegido; RPC de envíos internos restringidas a service role; permisos de denuncias de posts y actor de resolución reforzados. |
| 20261229102737 | add_user_reports | Tabla, RLS, permisos y auditoría de resolución de perfiles. |
| 20261229102803 | prioritize_child_safety_reports | Unicidad por pareja y motivo pendiente; índice de la cola prioritaria. |
| 20261229103132 | enforce_moderation_removals_in_entries | Oculta registros retirados a terceros y al autor si los retira un moderador; impide su restauración por un usuario ordinario. La retirada propia sigue funcionando. |
| 20261229104508 | enforce_user_blocks_and_storage_ownership | Bloqueos mutuos mediante políticas restrictivas; privacidad de posts de perfiles privados; escrituras de fotos limitadas al propietario autenticado. |
| 20261229104757 | add_moderation_media_and_account_deletion_requests | Inventario privado service role, protección contra re-subida de archivos moderados, solicitudes privadas de eliminación y relaciones FK auditadas. |
| 20261229134542 | add_comment_reports_and_review | Denuncias de comentarios visibles, motivos independientes, cola privada y retirada/cierre atómico auditado. |
| 20261229134704 | guard_confirmed_account_erasure | Inicio de borrado exclusivamente por servicio autorizado; serialización de grupos, campañas y nuevas cargas con bloqueo de fila Auth. |
| 20261229134908 | restrict_internal_group_and_notification_rpcs | Consultas de pertenencia limitadas a la identidad actual y revocación de RPC internas; rutas de búsqueda fijadas. |
| 20261229135433 | record_community_terms_and_stage_enforcement | Consentimiento privado, versionado, fecha del servidor; restricciones preparadas pero desactivadas por compatibilidad. |

`scripts/test-google-play-moderation.sql` se ejecutó en una transacción con cuentas sintéticas y dos roles ordinarios y uno moderador. Se verificaron alta de perfiles, edición legítima, denegación de escalada de privilegios, dos motivos de denuncia por pareja, rechazo de duplicados/autodenuncia/falsificación, invisibilidad de denuncias de perfiles a usuarios normales, upsert de denuncias de posts del cliente existente, resolución y auditoría del actor por moderador. La migración de retirada incluyó una prueba atómica adicional de borrado lógico por autor y moderador y acceso posterior de usuario, tercero y anónimo. Se confirmó que quedaron cero cuentas y perfiles de prueba. No se usaron datos reales como fixtures, ni se creó una rama de pago de Supabase; las verificaciones SQL no sustituyen un E2E con la build Android y su sesión real.

**Todavía bloquea el lanzamiento:** los buckets `avatars` y `food-photos` conservan lectura pública por compatibilidad; `entry-extra-photos` es privado. Los enlaces públicos conocidos y las copias previas no quedan revocados mediante un bloqueo. La app deja de persistir nuevas fotos ajenas en la caché nativa. El bloqueo es reversible: las relaciones existentes se ocultan, no se borran, y pueden reaparecer al desbloquear. Las políticas y restricciones de escritura de Storage se comprobaron en SQL con datos sintéticos y rollback. 

Las Edge Functions `moderate-media` y `fulfill-account-deletion` están desplegadas en Supabase (ACTIVAS, JWT requerido). La segunda cuenta con el interruptor de activación y la lista exclusiva de prueba descrita más abajo; el borrado alojado todavía no está verificado. Ambas superaron las pruebas aisladas de Auth/Storage del commit `751b3d59`. Aún falta una prueba con cuenta desechable en el proyecto alojado y dispositivo real. Para retirar archivos, el moderador debe autenticar su rol; se valida bucket, origen y propietario, se registra el objeto moderado, se usa Storage API y se comprueba la ausencia. No se consideran suficientes los errores de red o una actualización de denuncia. La eliminación de cuentas permanece desactivada por defecto (`ENABLE_VERIFIED_ACCOUNT_DELETION`); no activar hasta validar también Auth y Storage en el proyecto alojado con una cuenta desechable; el nuevo claim del servidor ya serializa la creación de grupos/campañas y las cargas de Storage. Exige una solicitud autenticada, confirmación por el administrador, inventario de archivos y comprobaciones de Auth y perfil. Las cuentas administradoras y propietarias de grupos requieren revisión manual. No se han retirado archivos ni eliminado cuentas reales.

`scripts/test-google-play-account-and-blocking.sql` comprueba en una transacción revertida la privacidad y autenticidad de solicitudes, la protección de archivos moderados, inventario restringido al servicio, cascada de perfil/notificaciones/solicitud/marcador y conservación de catálogo sin atribución. No equivale a una prueba real de Auth/Storage API. Pendientes: verificar el despliegue controlado con una cuenta desechable alojada, revisar las RPC restantes y validar la transición de consentimiento, dispositivo Android y procedimiento jurídico/operativo. Mantener PR en borrador, sin fusionar ni certificar.

### Verificación adicional (29/12/2026)

Se ejecutaron con éxito `scripts/test-google-play-comment-reports.sql`, `scripts/test-google-play-erasure-guard.sql` y `scripts/test-google-play-group-rpcs.sql` en la base de producción usando exclusivamente fixtures sintéticos y rollback. Las consultas de grupos legítimos permanecen funcionales, un tercero no puede consultar pertenencias ajenas, y el bloqueo de nuevas cargas/grupos sólo comienza tras la confirmación del administrador y del servicio. No se han retirado archivos ni cuentas reales. El script `scripts/test-google-play-community-terms.sql` verificó aceptación por versión, aislamiento, rechazo de accesos anónimos y comportamiento con exigencia activada dentro de rollback. El indicador de producción sigue desactivado; no se crearon consentimientos reales.

La nueva CI `Moderation integration (local Supabase)` crea un proyecto efímero en el runner con un esquema mínimo documentado, aplica las migraciones relevantes, ejecuta las Edge Functions reales y prueba Auth + Storage + PostgREST mediante cuentas desechables. No enlaza a producción, no usa secretos de producción y la única activación de la eliminación automatizada es en el entorno de pruebas. Esta prueba complementa el SQL sobre el esquema real; no clona toda la base ni acredita el comportamiento de CDN de producción. En el commit `751b3d59`, la [integración aislada](https://github.com/jeromolinapuig/Food-Wrapped/actions/runs/52535922797) y la [CI general](https://github.com/jeromolinapuig/Food-Wrapped/actions/runs/52535922501) finalizaron correctamente. La integración verificó aceptación privada, Auth, retirada de foto de publicación/avatar y extra privado, reintento, denegación de re-subida, borrado de cuenta sintética, protección de grupos y preservación de catálogo. La función de moderación se desplegó con JWT requerido después de esas pruebas; no se han retirado archivos reales. La función de eliminación sigue sin desplegar. La prueba con cuenta desechable alojada y Android permanece pendiente.

El asesor de seguridad continúa señalando configuraciones preexistentes (funciones con `search_path` mutable, RPC SECURITY DEFINER todavía accesibles, extensión en public y protección de contraseñas filtradas, entre otras). La protección de las seis RPC internas se ha comprobado, incluyendo el mantenimiento de permisos del servicio. Revisar las restantes según su finalidad y dependencias; no interpretar este cambio como auditoría completa de seguridad.

## Eliminación de cuenta: procedimiento propuesto

Google Play admite una vía web para iniciar la solicitud; la página implementada ofrece un enlace al correo de soporte ya utilizado por Burger Wrapped (burgerwrapped@gmail.com). En la app aparece en ajustes. La versión en esta rama también registra una solicitud autenticada en Supabase para el administrador. No ejecuta un borrado automático; la función de tramitación está desactivada hasta las pruebas reales.

1. El responsable monitoriza el buzón y confirma recepción; comprueba la identidad y posesión de la cuenta sin pedir contraseñas, tokens ni datos innecesarios. Tramita también solicitudes de usuarios que no pueden acceder a la app.
2. Identificar con certeza el UUID de la cuenta. Inventariar todas las dependencias, contenido propio y referencias compartidas; definir las excepciones de conservación justificadas. Probar primero en staging con cuenta desechable.
3. Ejecutar mediante procedimientos autorizados de Supabase, invalidar sesiones y suscripciones push, retirar datos de perfil, publicaciones, comentarios, reacciones, seguimientos, invitaciones, grupos, listas, denuncias y otros datos propios que correspondan según relaciones y retenciones reales. No borrar datos de otros usuarios ni catálogos compartidos sin verificar propiedad. La lista es provisional hasta el inventario.
4. Inventariar y eliminar con Storage API los objetos asociados de todos los buckets (por ejemplo `avatars`, `food-photos` y fotos extras), incluidas referencias y cargas incompletas; no borrar directamente filas de Storage mediante SQL. A continuación eliminar la identidad de Auth según el orden definido por las FK. Verificar ausencia de acceso y de objetos/filas huérfanos. Revisar copias de seguridad y el plazo de caducidad; no prometer borrado inmediato de backups.
5. Registrar mínimamente la resolución y notificar al solicitante. Confirmar el plazo y la política efectiva de conservación antes de publicar los textos. No automatizar borrado en producción hasta validar estas pruebas.

URLs previstas tras desplegar la web: https://burger-wrapped.es/delete-account y https://burger-wrapped.es/privacy. Comprobar que son accesibles sin iniciar sesión, en móvil y desde el exterior antes de introducirlas en Console. Verificar que el correo recibe solicitudes. La eliminación no puede depender de desinstalar o reinstalar la app.

## Moderación

Las denuncias de perfil por seguridad infantil se consultan por separado y aparecen antes de la cola general. El formulario muestra instrucciones para enviar enlaces o referencias, sin adjuntar material, y ofrece el buzón de seguridad si hay duplicados o errores. La migración `20261229102803_prioritize_child_safety_reports.sql` aplicada permite una denuncia de seguridad infantil aunque exista una denuncia pendiente por otro motivo. Las restricciones y permisos SQL están verificados; falta probar el flujo completo de la interfaz con una sesión real y la retirada efectiva de contenido.

**Protocolo previo a certificación:** el titular debe confirmar el contacto y supervisar regularmente la cola y el buzón. Priorizar avisos de seguridad infantil; registrar sólo el identificador de incidencia y las acciones necesarias. No descargar ni reenviar contenido presuntamente ilegal. Restringir acceso y retirar contenido confirmado con los procedimientos autorizados; solicitar apoyo de las autoridades competentes en los casos exigidos por la normativa, y documentar esa comunicación de forma segura. No cerrar una denuncia como resuelta sólo por cambiar su estado. Validar que la retirada efectiva incluye las fotos públicas y privadas y los accesos directos. El titular debe confirmar el procedimiento y la autoridad correspondiente según su jurisdicción antes de certificar.

**Prueba de aceptación obligatoria (datos sintéticos):** crear denuncias de prueba de perfil con dos motivos distintos para la misma pareja, comprobar que la de seguridad infantil puede enviarse y aparece primero, que el usuario no puede leer ni resolver denuncias propias o ajenas, y que sólo el moderador autorizado puede actuar. Verificar también el flujo de denuncias de publicaciones y comentarios, la retirada efectiva y el bloqueo de usuarios. No usar materiales reales para las pruebas.

Si la publicación contempla menores, revisar adicionalmente las políticas correspondientes.

## Inventario provisional para Data safety / ficha

No rellenar las declaraciones automáticamente. Confirmar el comportamiento de la build **release**, dependencias SDK, transferencias, tratamiento por terceros, finalidad, carácter opcional/obligatorio, cifrado en tránsito y eliminación. Revisar al menos:

| Área | Datos o comportamiento que debe verificarse |
| --- | --- |
| Cuenta y perfil | Correo electrónico, identificador de cuenta, nombre/usuario, foto, preferencias y registro de aceptación |
| Comida y comunidad | Fotos, notas, puntuaciones, precio registrado (no implica transacción de pago), fecha, restaurante, burgers, relaciones sociales, comentarios, reacciones, listas y denuncias |
| Proveedores | Supabase Auth/DB/Storage, Vercel y cualquier analítica solo presente en la build inspeccionada; login de Google si se habilita |
| Dispositivo | Suscripciones push, caché local, logs de fallos o identificadores si existen en SDKs finales |
| Declaraciones | Acceso a la app por revisores, público objetivo real, clasificación de contenido, permisos de fotos, anuncios (confirmar que la build no los incorpora), privacidad y eliminación |

Borradores de ficha (revisar idiomas y funcionalidades del lanzamiento):

- ES: **Burger Wrapped**. Descripción corta: Registra, valora y descubre hamburguesas. Crea tu Wrapped anual.
- EN: **Burger Wrapped**. Short description: Track, rate and discover burgers. Create your yearly Wrapped.
- ES: Guarda cada hamburguesa con fotos, valoraciones, precio y restaurante. Consulta tu historial, estadísticas y hamburguesas favoritas, descubre las de otros usuarios y crea tu resumen anual para compartir.
- EN: Log burgers with photos, ratings, prices and restaurants. Explore your burger history, statistics and favorites, discover other users' burgers and create a shareable yearly recap.

Preparar recursos desde la build real, sin inventar perfiles ni capturas. No introducir datos de otros usuarios en las capturas promocionales sin autorización.

## Una vez verificada Play Console

1. Crear la app con el identificador existente del AAB firmado (comprobarlo frente a Play Console; el Gradle de esta rama declara `es.burgerwrapped.app`) y completar ficha, clasificación, público objetivo, acceso para revisores y declaraciones.
2. Revisar las instrucciones de pruebas que muestre la cuenta personal, incluyendo número mínimo de testers y plazo de prueba cerrada aplicable. Reclutar desde Reddit y otros canales; no pedir valoraciones a cambio de acceso.
3. Generar y conservar la clave de subida, configurar GitHub Secrets en el entorno de firma y compilar AAB firmado. No guardar secretos en el repositorio ni en un chat.
4. Crear pruebas, subir el primer AAB manualmente, verificar instalación y flujos reales en Android (especialmente autenticación, compartir, privacidad, bloqueo, denuncias y eliminación). Completar requisitos de producción y solicitar revisión cuando estén listos.
5. Tras validar el primer lanzamiento, configurar cuenta de servicio con permisos mínimos, y habilitar despliegue automatizado en el canal elegido si se desea. Véase README.

Documentación oficial: [Eliminación de cuentas](https://support.google.com/googleplay/android-developer/answer/13327111), [Centro de políticas de Google Play](https://play.google.com/about/developer-content-policy/). Revisar siempre los formularios y requisitos actuales de Play Console.

### Prueba de interfaz alojada: denuncias de publicaciones

La prueba con la cuenta desechable testVercel detectó que el feed registraba un motivo fijo y que la configuración i18n no resolvía claves que tenían un segundo punto. El selector abre un modal que exige confirmación explícita, usa las categorías comunes y el panel admin prioriza seguridad infantil. El resultado aparece en un snackbar después del cierre; los fallos conservan el formulario para reintentar. La tabla histórica conserva una única denuncia por pareja de publicación/denunciante para mantener compatibilidad con los clientes antiguos: el cliente nuevo permite clasificar un reporte genérico pendiente o elevarlo a seguridad infantil, pero no sustituye un caso clasificado ni reabre uno cerrado. Para avisos de seguridad infantil que no pueden registrarse, se muestra el contacto de seguridad. Antes de certificar, evaluar la separación de motivos en servidor y la protección frente a escrituras de clientes antiguos.

### Bloqueos con una cuenta de administración

La prueba funcional detectó que el bloqueo se registraba pero el administrador seguía viendo contenido por la excepción de moderación en RLS. El cliente nuevo indica el contexto de lectura en la Data API: en navegación social normal respeta los bloqueos; en rutas de administración y detalles abiertos desde ellas mantiene la revisión. El encabezado sólo restringe privilegios de un administrador comprobado por el servidor, no autentica ni otorga permisos. Los clientes anteriores sin encabezado conservan su compatibilidad hasta su actualización. La confirmación de bloqueo y desbloqueo se muestra en un snackbar global tras la respuesta del servidor, incluso al refrescar las rutas. La prueba SQL reversible está en `scripts/test-google-play-normal-admin-blocks.sql`.

### Prueba alojada de eliminación de cuenta

La función admite una variable de entorno temporal `VERIFIED_ACCOUNT_DELETION_TEST_USER_ID` para restringir la ejecución exclusivamente a la cuenta desechable identificada. Esta restricción prevalece incluso si el interruptor global está activado; con configuración inválida se rechaza la operación. Mantener `ENABLE_VERIFIED_ACCOUNT_DELETION` desactivado durante la prueba. Se verificó el registro de una única solicitud autenticada de la cuenta desechable y el inventario de un único objeto de Storage con ruta válida; la ejecución definitiva está pendiente. Retirar la variable temporal al finalizar. La solicitud y confirmación siguen siendo obligatorias, así como la verificación de identidad, permisos, inventario y retirada de archivos.
