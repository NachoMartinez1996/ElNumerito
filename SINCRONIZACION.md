# Sincronización de historial (4.8.0)

1. En Firebase Authentication habilitar Google, elegir correo de soporte y agregar nachomartinez1996.github.io en dominios autorizados.
2. Publicar database.transition.rules.json si aún no se verificó el cierre de partidas antiguas; database.rules.json solo después de verificar la migración. Ambas contienen historial_v1 privado.
3. En Numeritos: Mi historial y estadísticas > Conectar Google > Sincronizar > confirmar. En otro dispositivo repetir con la misma cuenta. El historial local se conserva; los IDs idénticos se deduplican y conflictos no se sobreescriben.

La identidad Google usa una FirebaseApp nombrada separada de la sesión anónima. El respaldo es append-only, privado al UID Google, y contiene registros de partidas terminadas, no secretos aparte ni partidas en curso. Las estadísticas son personales y no certificadas; el cliente puede modificarlas. No constituye un ranking. No se borra la nube al cerrar sesión. La sincronización automática se intenta al terminar/importar partidas, volver a la app o recuperar conexión tras vinculación explícita. La cuenta vinculada no se cambia desde el mismo perfil de navegador para evitar mezclar datos. El modo offline sigue disponible. Para eliminar definitivamente los registros remotos se requiere administración del proyecto por ahora.

El árbitro digital autoritativo no está implementado; partidas_v2 sigue siendo un protocolo de confianza entre participantes. No desplegar reglas definitivas de salas hasta probar ambos clientes.
