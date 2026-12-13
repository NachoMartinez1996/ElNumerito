# Plan de cierre de Numeritos

## Revisión PWA del 13/12/2026 · 4.8.20

- [x] Se conserva la recuperación de historial y favoritas por perfil. La función de compartir permite copiar por separado la URL y la invitación. Las claves de sala y los números secretos quedan fuera del módulo de borradores.
- [x] Pruebas locales con datos ficticios. Playwright con 24 casos aprobados en Chromium, 23 en Firefox y 22 en WebKit. Se omitieron uno en Firefox y dos en WebKit. Motor minimax y tres pruebas de reglas locales aprobados.
- [x] Guía común v1.1, versión visible, caché y novedades comprobadas. En Chromium se probaron los tres temas, la copia de enlace e invitación, los enlaces de contacto sin envío, teclado y foco del diálogo, reapertura sin red y actualización fallida y pospuesta.
- [ ] Instalar en Android e iOS y validar orientación, zoom, lector de pantalla, compartir y apertura de canales externos. Validar juego entre dos dispositivos antes de cerrar las salas heredadas o modificar las reglas activas.

Los resultados corresponden a la rama de trabajo. La revisión no modifica las reglas ni los datos de producción.

## 1. Sincronización y experiencia de uso
- [x] Historial privado por UID Google, importación/exportación y deduplicación.
- [x] Sincronización automática al abrir, F5, reconectar y volver a una pestaña visible; botón desactivado al estar al día (v4.8.1, CI superada).
- [x] Restauración de sesión Google independiente de la vinculación al abrir o F5 (v4.8.2: 49 pruebas aprobadas, 2 fallos WebKit; ajuste v4.8.3 pendiente de CI).
- [ ] Comprobar con la misma cuenta en dos dispositivos, recuperar una partida creada offline y verificar pausa de sincronización.
- [ ] Si aparecen conflictos, conservar ambos registros en sus respectivos almacenamientos y documentar una resolución; no sobrescribir automáticamente.

## 2. Reglas de Firebase
- [ ] Verificar partidas actuales con dos usuarios y la sincronización privada.
- [ ] Publicar database.rules.json (cierra partidas legado sin afectar historial_v1 ni partidas_v2). Conservar copia de reglas transitorias para una eventual reversión.
- [x] Probar acceso no autorizado al historial y salas en el emulador (CI v4.8.2 aprobada); pendiente comprobación en producción. Las partidas_v2 siguen siendo de confianza entre participantes; no afirmar que el cliente es un árbitro seguro.

## 3. Árbitro opcional
- [x] Prototipo PR #3 de Cloudflare en rama separada, pruebas puras del motor aprobadas; sin despliegue ni integración.
- [ ] Pruebas de runtime, identidad, concurrencia, reconexión, turnos, secretos, límites de abuso e idempotencia. Integrar solo si resulta proporcionado al uso real.
- [ ] Mantener el PvP actual y los modos offline si el prototipo no resulta viable. No activar facturación.
- [ ] Si se migra, cerrar partidas_v2 solo tras verificar la nueva modalidad.

No se añade desafío diario ni ranking. El entrenador sigue siendo exclusivo de entrenamiento.

## Criterios de aceptación antes de cerrar Firebase

- [ ] En versión 4.8.3 o posterior, entrar una vez con Google y vincular historial si es necesario. F5 y cerrar/reabrir: sesión recuperada sin intervención; el botón termina en Sin cambios.
- [ ] En dispositivo A, completar una partida sin red. Reconectar y comprobar que se sincroniza. En dispositivo B, con la misma cuenta, comprobar que aparece exactamente una vez. Repetir en sentido inverso.
- [ ] Pausar y cerrar sesión; F5 no debe volver a conectarla. Iniciar de nuevo con la misma cuenta y confirmar recuperación.
- [ ] Con dos sesiones anónimas diferentes, crear sala normal, unirse, completar partida, probar última chance, revancha y reconexión. Repetir modo legendario.
- [ ] Tras pruebas satisfactorias, guardar las reglas que estén publicadas y aplicar database.rules.json. Repetir una partida nueva y comprobar el historial. Si falla, restaurar la copia de reglas anterior.

### Registro de decisiones
- Google e identidad anónima separadas, sincronización opcional y offline primero.
- No asumir que pruebas simuladas de Google equivalen a verificar OAuth en dispositivos reales.
- El árbitro se mantiene experimental, sin facturación, hasta decidir si conviene integrarlo.
- Mantener la hoja de ruta en el repositorio, con estados y evidencias de pruebas, como patrón para las demás PWAs. Actualizarla al cerrar cada etapa, no marcar como verificado lo que solo está implementado.

- Entrenador v4.8.5: priorizar reglas deductivas humanas (0/4 aciertos, saturación con dos intentos sin dígitos comunes, cobertura de diez dígitos) antes del recuento exhaustivo. La regla suma B + R y no requiere intentos consecutivos. Verificación pura de 20.160 pares de pistas; prueba de navegador añadida, CI pendiente de confirmar. Los candidatos manuales y la estrategia competitiva no cambian.

- v4.8.6: partidas guardadas (favoritas) desde resultado final o historial, filtro y acceso directo. Recuerdo completo del duelo solo al guardar desde el resultado; partidas antiguas conservan los intentos disponibles. Marcas y recuerdos locales incluidos en exportación/importación JSON; no modificar historial append-only ni reglas Firebase. Pendiente sincronizar marcas/recuerdos entre dispositivos con un diseño compatible y probar CI.

- v4.8.7: ampliar la regla de grupos disjuntos del entrenador. Si dos intentos sin dígitos comunes suman exactamente 2 B+R, los dos dígitos exteriores están confirmados; si suman 4, están descartados. Incluye 0+2, 1+1, 2+0 e intentos no consecutivos. Verificación de la regla con 20.160 pares de pistas (cuatro pares de intentos para cada uno de los 5.040 secretos); tres pruebas de navegador añadidas, CI pendiente. No cambiar candidatos manuales ni modos competitivos.

- v4.8.8: pista lógica separa el avance del último intento de deducciones acumuladas. Explica relaciones entre grupos con un acierto, pares de dígitos (exclusión, disyunción, equivalencia, implicación) y nuevas restricciones posicionales; informa si un intento no reduce posibilidades. Sin revelar la solución única. Verificación de 696 historiales de prueba, incluida la partida real; prueba Playwright añadida, CI pendiente. No cambia Minimax, candidatos manuales ni competición.

- v4.8.9: vista predeterminada de pista limitada al último intento, con explicaciones de las deducciones recién obtenidas. Repaso de confirmaciones, descartes y posiciones acumuladas plegable y calculado bajo demanda; se cierra al cambiar de intento o ayuda. No se revela la solución única. Pruebas de interfaz adaptadas; CI pendiente.
