# Sincronización de historial (4.8.1)

1. En Firebase Authentication habilitar Google, elegir correo de soporte y agregar nachomartinez1996.github.io en dominios autorizados.
2. Publicar database.transition.rules.json si aún no se verificó el cierre de partidas antiguas; database.rules.json solo después de verificar la migración. Ambas contienen historial_v1 privado.
3. En Numeritos: Mi historial y estadísticas > Conectar Google > Sincronizar > confirmar. En otro dispositivo repetir con la misma cuenta. El historial local se conserva; los IDs idénticos se deduplican y conflictos no se sobreescriben.

La identidad Google usa una FirebaseApp nombrada separada de la sesión anónima. El respaldo es append-only, privado al UID Google, y contiene registros de partidas terminadas, no secretos aparte ni partidas en curso. Las estadísticas son personales y no certificadas; el cliente puede modificarlas. No constituye un ranking. No se borra la nube al cerrar sesión. La sincronización automática se intenta al terminar/importar partidas, volver a la app o recuperar conexión tras vinculación explícita. La cuenta vinculada no se cambia desde el mismo perfil de navegador para evitar mezclar datos. El modo offline sigue disponible. Para eliminar definitivamente los registros remotos se requiere administración del proyecto por ahora.

El árbitro digital autoritativo no está implementado; partidas_v2 sigue siendo un protocolo de confianza entre participantes. No desplegar reglas definitivas de salas hasta probar ambos clientes.

## Sincronización automática y estado del botón

Cada apertura o recarga solicita una comprobación en segundo plano si hay una cuenta vinculada y no está pausada. También se comprueba al volver a la app, recuperar conexión y aproximadamente cada minuto mientras está visible. El botón muestra Sin cambios y queda desactivado después de una comprobación correcta; vuelve a estar habilitado al detectar registros nuevos, una comprobación pendiente o un error. No hay sesión automática de otra cuenta. El primer vínculo requiere consentimiento. Pausar y cerrar sesión impide la sincronización automática hasta reanudarla explícitamente. Las operaciones de red no bloquean la recuperación de partidas locales.

## v4.8.2: restauración independiente de Google

Al arrancar online se inicializa la identidad Google aunque aún no haya UID de historial vinculado. Se recupera la sesión persistida de Firebase, como en Lumina, sin abrir ventanas de acceso automáticamente. Si ya hay vínculo y coincide el UID, la sincronización arranca sola. Si todavía no hay vínculo, se conserva la sesión y se solicita consentimiento una sola vez. Si el usuario cerró sesión o el navegador eliminó la sesión, no se fuerza la autenticación; deberá reconectar explícitamente. Si falla la persistencia local, se intenta persistencia de sesión y se informa de la limitación. Nunca se bloquea la partida offline.

## v4.8.3
Se difiere la recuperación de Google hasta completar la recuperación local. Se limita la espera de autenticación y se permite reintentar ante fallos. Las pruebas de Firebase simulado aíslan el service worker para evitar interferencias con las rutas de prueba; el uso offline del service worker se sigue probando por separado. La validación con Google real sigue pendiente.
