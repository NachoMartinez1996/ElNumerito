# Plan de cierre de Numeritos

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


## v4.8.22 — regresión visual móvil (19/12/2026)
- Diagnóstico: `323e3bfd` (4.8.18) introdujo la búsqueda manual en un div hijo directo de body; `d9089f5b` (4.8.19) añadió Contacto y sugerencias; `12368ff3` (4.8.21) agregó details de preparación offline como otro hijo directo. `a94b8908` (4.8.20) mantuvo esa estructura. El body seguía siendo flex horizontal con centrado en ambos ejes, altura fija y overflow-x oculto. El lobby, las acciones y el panel offline se comprimían en una fila y la pantalla alta se centraba con coordenadas negativas. En Chromium a 320×568, lobby x=-77, y=-272; a 360×700, x=-58, y=-206. El scrollWidth por sí solo no evidenciaba el recorte. La captura coincide con el defecto reproducido con recursos coherentes de 4.8.21; no fue necesario atribuirlo a caché corrupta.
- Se conserva la identidad gráfica. Pie vertical semántico, acciones con clases existentes, panel offline plegable, versión en flujo, body flexible en columna con altura mínima y desplazamiento vertical; pestañas 3+2 en móvil y 5 en pantallas anchas. Avisos de actualización en flujo para no cubrir contenido; mejora del contraste del botón principal en claro y de los diálogos en orientación baja. No se modificaron app.js, reglas Firebase, esquema de datos ni mecanismos de sincronización.
- Publicación: 4.8.22 en meta, texto visible, script de contacto, consultas CSS/JS, caché, protocolo de comprobación y pwa-release.json. Notas acumulativas anteriores conservadas. Los recursos se publican en el mismo commit, sin borrar storage, IndexedDB ni datos de usuario.
- Pruebas nuevas en tests/responsive.spec.ts: 7 aprobadas (6 de diseño y 1 de caché). 6 tamaños (320×568, 360×740, 390×844, 844×390, 768×1024, 1280×800), claro, oscuro y sistema con ambas preferencias; 24 combinaciones, cinco pestañas, posiciones y recortes, pie, diálogos QR/contacto/historial/favoritas y partida de entrenamiento. Prueba adicional de recurso offline faltante. Cuatro capturas de página completa revisadas en Chromium. Se ajustó la distribución 3+2 para evitar una palabra partida en la pestaña Legendario a 320 px.
- Prueba local de actualización real del service worker mediante servidor HTTP localhost con los archivos de 4.8.21 y sustitución por 4.8.22: instalación, caché lista, partida de entrenamiento y registros de prueba, posponer, reabrir, ver notas, confirmar, recargar, conservar exactamente partida cifrada, historial, favorita y tema, caché nueva y anterior retirada, reapertura offline, búsqueda con error de red y detección de CSS faltante. Sin usar datos reales ni Firebase remoto.
- Suite previa Chromium: 23 aprobadas, 1 falló (Conserva la sesión online al recargar sin conexión: se obtuvo "No se pudo recuperar la sesión. Reintentando…" en lugar de "Sin conexión"). Repetida sobre 4.8.21 con el mismo fallo; no es regresión atribuible a la corrección. El arranque offline local, sincronización Google simulada y exportación/restauración de favoritas sí pasaron. Pendiente revisar esa prueba de reconexión y repetir con Chromium oficial/Android.
- Control estático tools/check_pwa.py, sintaxis JS y análisis HTML local (sin IDs duplicados ni errores del analizador) aprobados. No se ejecutaron W3C en línea, Lighthouse ni auditoría completa de accesibilidad. Pendientes CI remota, Firefox/WebKit, instalación física Android/iOS, OAuth/partida multijugador/sincronización real entre dispositivos y verificación del despliegue público. Los tamaños probados son viewports emulados en Chromium 143, no dispositivos físicos.


## v4.8.23 — entrenador lógico pedagógico (22/12/2026)
- Prioriza la sustitución de un dígito (B+R), el dígito restante entre dos grupos disjuntos con tres aciertos y la diferencia de buenos que satura las posiciones cambiadas. Se comparan intentos no consecutivos y se permiten reordenamientos. Las relaciones complementarias aparecen después de las razones. El recurso por eliminación deja de enumerar cantidades de alternativas contradictorias. Sin cambios en candidatos, Minimax, datos guardados ni el repaso opcional.
- Reproducción del caso 0123/4567/0182: 24 a 2 posibilidades, 3 y 9 presentes, 8 ausente y posiciones 3ª = 2, 4ª = 3, sin revelar candidatos. Comprobación pura con 30.240 pares de pistas; prueba Playwright añadida, ejecución de CI pendiente.


## v4.8.24 — sugerencias sin redundancias (22/12/2026)
- Con dos candidatos, ambas estrategias recomiendan uno compatible; si no acierta, el otro es la solución. No se revela la segunda combinación. Cuando todos los grupos tienen igual tamaño, se expresa una cantidad garantizada (sin promedios ni máximos duplicados). Se conserva la estadística cuando realmente varía según la respuesta.
- El mismo formateo se usa en el análisis final y el historial; singular de una combinación/posibilidad y de un bit. Algoritmos y datos sin cambios. Verificación pura de ambas estrategias con dos y 360 candidatos; caso Playwright añadido, CI pendiente.


## v4.8.25 — enviar con Intro (22/12/2026)
- Enter (incluido teclado numérico) desde las casillas de intento activa el mismo botón y las mismas validaciones de todos los modos. Ignora pulsaciones sostenidas, deshabilitación y estados fuera de turno; evita envíos concurrentes. Se conserva la navegación con retroceso y avance automático. Añadida pista de teclado móvil enterkeyhint y accesibilidad aria-keyshortcuts.
- Prueba Playwright: intento incompleto, dígito repetido, tecla sostenida, envío correcto y victoria desde otra casilla. CI pendiente.


## v4.8.26 — deducción por saturación y contradicción (22/12/2026)
- Saturación con solapamiento: si la suma de aciertos es 4 + cantidad de dígitos comunes, todos los comunes están presentes y los exteriores descartados. Con cero regulares, si un dígito ya está confirmado, también lo está su posición. La prueba por contradicción propaga presencias y ausencias con B+R y comprueba restricciones de posiciones (0 B, 0 R, posiciones confirmadas y casillas únicas), sin enumerar secretos en la explicación. Si no obtiene una prueba breve, conserva la eliminación como alternativa. El repaso acumulado sigue siendo opcional.
- Caso 0123/4567/4235/1046: 28 a 2 candidatos; explica 4, 7, 3ª=4, 1 y 2. Verificación pura de 20.160 pares de pistas, 696 saturaciones y 1.200 hipótesis verdaderas sin contradicciones falsas; regresiones de casos anteriores verificadas. Prueba Playwright añadida, CI pendiente.

## 24/12/2026 · 4.8.27
- Migración al pie fijo de PWA-Standards 1.6: versión, compartir y búsqueda manual; preferencias, instalación, contacto y diagnóstico sin conexión en un diálogo independiente. Se reutilizan los controles anteriores y se reserva la altura real del pie.
- Pruebas: revisión de estructura y versión; verificar CI y comprobación visual en navegador antes de certificar. No modificado el almacenamiento ni el motor.
