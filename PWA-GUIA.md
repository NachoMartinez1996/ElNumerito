# Guía definitiva de aplicaciones web — criterios comunes (v1.1)

## Instalación y experiencia
- Manifest válido, iconos, invitación a instalar (oculta en modo instalado), service worker y funcionamiento offline después de preparar los recursos.
- Tema claro, oscuro y sistema, respetar preferencias y contraste. Diseño adaptable a pantallas pequeñas y grandes, orientación horizontal y vertical, teclado, foco, zoom y etiquetas accesibles.
- Diálogos propios accesibles para decisiones; avisos breves y no bloqueantes para acciones simples. Informar éxito solo después de guardar/copiar/sincronizar realmente. No simular permisos del navegador.
- Compartir por QR local, copiar solo enlace, copiar texto + enlace y compartir texto + enlace por Web Share.

## Publicaciones
- Versión visible, versión de caché y metadatos de novedades coherentes; subirlas juntas. Buscar automáticamente al abrir, volver a foco o conexión y ofrecer búsqueda manual.
- Mostrar novedades de la versión pendiente en desplegable cerrado. Activar tras consentimiento; conservar los datos y el trabajo pendiente, no borrar indiscriminadamente cachés ni almacenamiento. Si falla una descarga, conservar la versión anterior.
- Ejecutar pruebas de regresión y control de publicación antes de integrar. No confundir CI aprobada con verificación real de Android/iOS. Probar offline, actualización pospuesta, restauración y temas.
- Mantener PLAN-CIERRE.md con decisiones, pendientes, avances y pruebas. No declarar verificado sin evidencia.

## Datos (solo cuando corresponde)
- Guardar progreso y borradores de valor; recuperar al abrir. No bloquear offline por autenticación.
- Copia exportable con formato y versión propios; importación validada íntegramente antes de escribir. Advertir reemplazos, preservar conflictos y ofrecer respaldo previo. No exportar credenciales, tokens ni datos ajenos; no importar directamente a producción sin validación.
- Firebase opcional, recuperación de sesión autorizada y sincronización tras reconectar/abrir; separar perfiles. Informar conexión, persistencia local, pendientes, error y confirmación remota según estado real. Nunca usar navigator.onLine como confirmación de sincronización.
- Reglas de acceso verificadas y mínimo privilegio. No activar facturación ni cuentas innecesarias.

## Contacto y participación
- Toda PWA destinada a usuarios debe ofrecer un acceso estable y fácil de encontrar, llamado «Contacto y sugerencias», también en modo instalado. Puede estar en Ajustes, Acerca de o el pie de página; no interrumpir el uso.
- Ofrecer canales configurables de WhatsApp, Telegram y correo electrónico, según la aplicación. Respetar los canales de soporte existentes (por ejemplo, Lumina y los contactos comerciales de Tours); distinguir soporte técnico de consultas comerciales.
- Permitir sugerencias, mejoras, informes de errores y consultas. Preparar voluntariamente un mensaje con nombre y versión de la aplicación, tipo de consulta y descripción editable. No adjuntar automáticamente datos personales, registros, ubicación, notas, credenciales ni capturas.
- No exigir cuenta ni Firebase para contactar; los enlaces abren el canal externo y el envío queda a cargo del usuario. Avisar si no hay conexión y permitir copiar el mensaje. No afirmar que se envió al abrir un enlace.
- Usar únicamente datos de contacto autorizados para publicación. Mantener los datos reales del desarrollador en el repositorio privado; configurar explícitamente los canales públicos de cada aplicación antes de publicar. Comprobar enlaces, modo offline, accesibilidad y adaptación móvil.
