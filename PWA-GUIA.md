# Guía definitiva de aplicaciones web — criterios comunes (v1)

## Instalación y experiencia
- Manifest válido, iconos, invitación a instalar (oculta en modo instalado), service worker y funcionamiento offline después de preparar los recursos.
- Tema claro, oscuro y sistema, respetar preferencias y contraste. Diseño adaptable a pantallas pequeñas y grandes, orientación horizontal y vertical, teclado, foco, zoom y etiquetas accesibles.
- Diálogos propios accesibles para decisiones; avisos breves y no bloqueantes para acciones simples. Informar éxito solo después de guardar/copiar/sincronizar realmente. No simular permisos del navegador.
- Compartir por QR local, copiar solo enlace, compartir texto + enlace (Web Share o copia).

## Publicaciones
- Versión visible, versión de caché y metadatos de novedades coherentes; subirlas juntas. Buscar automáticamente al abrir, volver a foco o conexión y ofrecer búsqueda manual.
- Mostrar novedades de la versión pendiente en desplegable cerrado. Activar tras consentimiento; conservar los datos y el trabajo pendiente, no borrar indiscriminadamente cachés ni almacenamiento. Si falla una descarga, conservar la versión anterior.
- Ejecutar pruebas de regresión y control de publicación antes de integrar. No confundir CI aprobada con verificación real de Android/iOS. Probar offline, actualización pospuesta, restauración y temas.
- Mantener PLAN-CIERRE.md con decisiones, pendientes, avances y pruebas. No declarar verificado sin evidencia.

## Calidad, pruebas y validación de cambios (obligatorio)
- Identificar alcance, funcionalidades relacionadas y pruebas existentes antes de cambiar la aplicación. Ejecutar controles estáticos, lint, validación HTML/CSS, accesibilidad y Lighthouse cuando estén disponibles; no declarar resultados no ejecutados.
- Probar la función, casos de error y regresiones relacionadas. Para cambios de interfaz, verificar tamaños pequeños y grandes, ambas orientaciones, temas, límites reales de elementos y acceso por desplazamiento, no solo scrollWidth.
- Proteger datos al recargar, actualizar y reconectar. Usar registros de prueba; comprobar deduplicación y concurrencia cuando corresponda.
- Diferenciar revisión, pruebas unitarias, simulación/emulación, CI y verificación en dispositivos reales. Documentar resultados, fallos, limitaciones y pendientes en PLAN-CIERRE.md. No sacrificar integridad por simplicidad ni añadir infraestructura innecesaria.
- Aplicar independientemente del modelo de IA utilizado. Fuente: PWA-Standards, guía vigente v1.4.

## Datos (solo cuando corresponde)
- Guardar progreso y borradores de valor; recuperar al abrir. No bloquear offline por autenticación.
- Copia exportable con formato y versión propios; importación validada íntegramente antes de escribir. Advertir reemplazos, preservar conflictos y ofrecer respaldo previo. No exportar credenciales, tokens ni datos ajenos; no importar directamente a producción sin validación.
- Firebase opcional, recuperación de sesión autorizada y sincronización tras reconectar/abrir; separar perfiles. Informar conexión, persistencia local, pendientes, error y confirmación remota según estado real. Nunca usar navigator.onLine como confirmación de sincronización.
- Reglas de acceso verificadas y mínimo privilegio. No activar facturación ni cuentas innecesarias.
