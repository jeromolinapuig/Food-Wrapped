# Preparación de publicación en Google Play

Rama de trabajo: `feature/play-store-compliance`. No aplicar migraciones a producción ni publicar builds en Play hasta revisar esta lista. Esta guía describe el estado del código, no certifica el cumplimiento de políticas o legislación.

## Antes de la verificación de la cuenta

- [x] Configuración nativa Android/iOS y compilación AAB/automatización de releases (véase README). La subida automática permanece desactivada.
- [x] Páginas públicas `/privacy`, `/terms`, `/community-guidelines`, `/delete-account` y navegación desde ajustes y landing.
- [x] Aceptación explícita de términos, con versión y fecha guardadas en los metadatos de sesión de Supabase; bloqueo de acceso a funciones comunitarias en el frontend hasta aceptar.
- [x] Denuncia de publicaciones con respuesta de éxito/error; formulario para denunciar usuarios y cola de moderación de perfiles preparada.
- [ ] Auditar esquema y RLS reales, incluidas las restricciones de escritura de `profiles.is_admin` y RPCs. Probar y aplicar la migración de denuncias solo tras dicha revisión.
- [ ] Implementar y probar bloqueo de usuarios a nivel de datos, no solo en la interfaz; cubrir feed, búsqueda, perfiles, posts directos, comentarios, grupos, notificaciones, relaciones y acceso a fotos según las reglas de privacidad.
- [ ] Reforzar aceptación de términos a nivel de servidor/RLS si procede, especialmente creación de contenidos. La puerta de acceso actual es una medida de interfaz, no una política de seguridad de base de datos. No aprobar lanzamiento basándose únicamente en el frontend.
- [ ] Revisar los textos de privacidad, términos y normas con el titular de la cuenta; confirmar responsable, jurisdicción, contacto, retenciones, proveedores, procedimiento real de privacidad y protección de menores.
- [ ] Verificar el flujo de eliminación de cuenta de principio a fin con una cuenta de prueba, incluido el correo de soporte. La solicitud por correo no equivale por sí sola a eliminación efectiva.
- [ ] Verificar que todas las denuncias llegan al admin (incluidos comentarios y contenido de usuarios), moderación efectiva, bloqueo, revisión del caso de perfiles privados y rutas públicas.
- [ ] Preparar icono y gráfico de ficha, capturas reales de la build Android y textos de ficha; completar las declaraciones con el inventario real del AAB.

## Auditoría necesaria de Supabase

Ejecutar `scripts/audit-google-play-schema.sql` en SQL Editor del proyecto. Es una transacción de solo lectura y devuelve un inventario JSON de estructura, relaciones, RLS/grants, firmas de RPC, triggers y configuración de buckets. No consulta registros de usuarios ni contenidos; revisar antes de compartir que los defaults y expresiones de políticas no contengan secretos. Si el editor solo muestra el resultado de COMMIT, ejecutar el SELECT por separado dentro de la transacción de solo lectura. No compartir service-role keys, tokens, contraseñas ni datos reales. Revisar también localmente cuerpos de RPC y funciones que accedan a datos, sobre todo SECURITY DEFINER. Con el inventario se podrá diseñar, probar y aplicar el bloqueo y las operaciones de eliminación. El repositorio no incluye el esquema original completo.

La migración `supabase/migrations/20261228000100_add_user_reports.sql` **no se ha aplicado**. Añade una tabla, permisos y RLS para denuncias de usuarios; el admin puede gestionar el estado. Es imprescindible comprobar que un usuario ordinario no puede escalar privilegios a través de perfiles, RPC u otras políticas. Probar con dos cuentas normales y una administrativa en staging: autosolicitud rechazada, falsificación de reporter/status rechazada, duplicados pendientes, lectura de denuncias prohibida para denunciantes/terceros, admin autorizado a resolver y auditoría del actor.

## Eliminación de cuenta: procedimiento propuesto

Google Play admite una vía web para iniciar la solicitud; la página implementada ofrece un enlace al correo de soporte ya utilizado por Burger Wrapped (burgerwrapped@gmail.com). En la app aparece en ajustes. No ejecuta un borrado automático.

1. El responsable monitoriza el buzón y confirma recepción; comprueba la identidad y posesión de la cuenta sin pedir contraseñas, tokens ni datos innecesarios. Tramita también solicitudes de usuarios que no pueden acceder a la app.
2. Identificar con certeza el UUID de la cuenta. Inventariar todas las dependencias, contenido propio y referencias compartidas; definir las excepciones de conservación justificadas. Probar primero en staging con cuenta desechable.
3. Ejecutar mediante procedimientos autorizados de Supabase, invalidar sesiones y suscripciones push, retirar datos de perfil, publicaciones, comentarios, reacciones, seguimientos, invitaciones, grupos, listas, denuncias y otros datos propios que correspondan según relaciones y retenciones reales. No borrar datos de otros usuarios ni catálogos compartidos sin verificar propiedad. La lista es provisional hasta el inventario.
4. Inventariar y eliminar con Storage API los objetos asociados de todos los buckets (por ejemplo `avatars`, `food-photos` y fotos extras), incluidas referencias y cargas incompletas; no borrar directamente filas de Storage mediante SQL. A continuación eliminar la identidad de Auth según el orden definido por las FK. Verificar ausencia de acceso y de objetos/filas huérfanos. Revisar copias de seguridad y el plazo de caducidad; no prometer borrado inmediato de backups.
5. Registrar mínimamente la resolución y notificar al solicitante. Confirmar el plazo y la política efectiva de conservación antes de publicar los textos. No automatizar borrado en producción hasta validar estas pruebas.

URLs previstas tras desplegar la web: https://burger-wrapped.es/delete-account y https://burger-wrapped.es/privacy. Comprobar que son accesibles sin iniciar sesión, en móvil y desde el exterior antes de introducirlas en Console. Verificar que el correo recibe solicitudes. La eliminación no puede depender de desinstalar o reinstalar la app.

## Moderación

Las denuncias de perfil por seguridad infantil se consultan por separado y aparecen antes de la cola general. El formulario muestra instrucciones para enviar enlaces o referencias, sin adjuntar material, y ofrece el buzón de seguridad si hay duplicados o errores. La migración de seguimiento `20261229000100_prioritize_child_safety_reports.sql` permite una denuncia de seguridad infantil aunque exista una denuncia pendiente por otro motivo. Ambas migraciones deben auditarse y probarse en staging antes de activar el flujo.

**Protocolo previo a certificación:** el titular debe confirmar el contacto y supervisar regularmente la cola y el buzón. Priorizar avisos de seguridad infantil; registrar sólo el identificador de incidencia y las acciones necesarias. No descargar ni reenviar contenido presuntamente ilegal. Restringir acceso y retirar contenido confirmado con los procedimientos autorizados; solicitar apoyo de las autoridades competentes en los casos exigidos por la normativa, y documentar esa comunicación de forma segura. No cerrar una denuncia como resuelta sólo por cambiar su estado. Validar que la retirada efectiva incluye las fotos públicas y privadas y los accesos directos. El titular debe confirmar el procedimiento y la autoridad correspondiente según su jurisdicción antes de certificar.

**Prueba de aceptación obligatoria (datos sintéticos):** crear denuncias de prueba de perfil con dos motivos distintos para la misma pareja, comprobar que la de seguridad infantil puede enviarse y aparece primero, que el usuario no puede leer ni resolver denuncias propias o ajenas, y que sólo el moderador autorizado puede actuar. Verificar también el flujo de denuncias de publicaciones y comentarios, la retirada efectiva y el bloqueo de usuarios. No usar materiales reales para las pruebas.

Si la publicación contempla menores, revisar adicionalmente las políticas correspondientes.

## Inventario provisional para Data safety / ficha

No rellenar las declaraciones automáticamente. Confirmar el comportamiento de la build **release**, dependencias SDK, transferencias, tratamiento por terceros, finalidad, carácter opcional/obligatorio, cifrado en tránsito y eliminación. Revisar al menos:

| Área | Datos o comportamiento que debe verificarse |
| --- | --- |
| Cuenta y perfil | Correo electrónico, identificador de cuenta, nombre/usuario, foto, preferencias y metadatos de aceptación |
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

1. Crear la app con el identificador existente `es.burgerwrapped.app` y completar ficha, clasificación, público objetivo, acceso para revisores y declaraciones.
2. Revisar las instrucciones de pruebas que muestre la cuenta personal, incluyendo número mínimo de testers y plazo de prueba cerrada aplicable. Reclutar desde Reddit y otros canales; no pedir valoraciones a cambio de acceso.
3. Generar y conservar la clave de subida, configurar GitHub Secrets en el entorno de firma y compilar AAB firmado. No guardar secretos en el repositorio ni en un chat.
4. Crear pruebas, subir el primer AAB manualmente, verificar instalación y flujos reales en Android (especialmente autenticación, compartir, privacidad, bloqueo, denuncias y eliminación). Completar requisitos de producción y solicitar revisión cuando estén listos.
5. Tras validar el primer lanzamiento, configurar cuenta de servicio con permisos mínimos, y habilitar despliegue automatizado en el canal elegido si se desea. Véase README.

Documentación oficial: [Eliminación de cuentas](https://support.google.com/googleplay/android-developer/answer/13327111), [Centro de políticas de Google Play](https://play.google.com/about/developer-content-policy/). Revisar siempre los formularios y requisitos actuales de Play Console.
