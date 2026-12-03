# Multijugador autenticado — etapa 1

Esta rama se apoya en el PR de almacenamiento offline. No fusionar hasta validar reglas en el emulador y habilitar el proveedor anónimo.

- Las partidas nuevas usan partidas_v2, códigos de seis caracteres y UID autenticados automáticamente, sin correo ni contraseña. La identidad persiste con Firebase Auth en el navegador; si se eliminan sus datos no se recupera la identidad anónima.
- Solo los participantes pueden leer la sala. Un invitado autenticado reclama exclusivamente el asiento vacío, sin descargar la sala previamente. El anfitrión puede cerrar la sala. Las identidades quedan protegidas frente a sustitución por terceros.
- El modo Legendario inicia cuando se incorpora el segundo jugador. Los modos locales no requieren Firebase.
- Todavía NO es un árbitro confiable: los participantes leen los secretos y pueden modificar resultados compartidos. La etapa siguiente separará secretos y validará jugadas en un backend. No presentar esta versión como antitrampas.

## Activación sin interrumpir la versión pública
1. Exportar una copia de Realtime Database. En Authentication > Sign-in method, habilitar Anonymous (Anónimo).
2. Probar reglas con Firebase Emulator o Rules Playground. Publicar database.transition.rules.json (conserva las reglas antiguas de /partidas y agrega /partidas_v2 protegida).
3. Fusionar primero el PR offline y luego llevar este PR a main (cambiar base si fuera necesario). Actualizar GitHub Pages y recargar la PWA en ambos dispositivos. Crear salas nuevas de seis caracteres; las antiguas no se migran porque no tienen UID autenticado. No se borra ninguna partida de la base.
4. Probar creación, ingreso, turno, revancha, salida, Legendario, recuperación tras recarga y tercero sin permiso. Verificar los modos offline.
5. Solo cuando los clientes actualizados funcionen, publicar database.rules.json para cerrar /partidas antiguo. No se corta la funcionalidad online nueva. La regla de transición NO protege las salas antiguas.

## Límites
No se publicaron reglas ni se habilitó Auth desde GitHub. No se implementó una transacción autoritativa de turnos; clientes maliciosos o concurrentes pueden alterar resultados. Firebase Auth anónimo no limita por sí solo el abuso de creación de salas. El cierre final de la ruta vieja se hace manualmente.
