# Plan de cierre de Numeritos

## 1. Sincronización y experiencia de uso
- [x] Historial privado por UID Google, importación/exportación y deduplicación.
- [x] Sincronización automática al abrir, F5, reconectar y volver a una pestaña visible; botón desactivado al estar al día (v4.8.1, CI superada).
- [x] Restauración de sesión Google independiente de la vinculación al abrir o F5 (v4.8.2, pendiente de CI).
- [ ] Comprobar con la misma cuenta en dos dispositivos, recuperar una partida creada offline y verificar pausa de sincronización.
- [ ] Si aparecen conflictos, conservar ambas copias y documentar una resolución; no sobrescribir automáticamente.

## 2. Reglas de Firebase
- [ ] Verificar partidas actuales con dos usuarios y la sincronización privada.
- [ ] Publicar database.rules.json (cierra partidas legado sin afectar historial_v1 ni partidas_v2). Conservar copia de reglas transitorias para una eventual reversión.
- [ ] Probar acceso no autorizado al historial y salas. Las partidas_v2 siguen siendo de confianza entre participantes; no afirmar que el cliente es un árbitro seguro.

## 3. Árbitro opcional
- [ ] Evaluar prototipo PR #3 de Cloudflare únicamente en plan gratuito y rama separada.
- [ ] Pruebas de runtime, identidad, concurrencia, reconexión, turnos, secretos, límites de abuso e idempotencia. Integrar solo si resulta proporcionado al uso real.
- [ ] Mantener el PvP actual y los modos offline si el prototipo no resulta viable. No activar facturación.
- [ ] Si se migra, cerrar partidas_v2 solo tras verificar la nueva modalidad.

No se añade desafío diario ni ranking. El entrenador sigue siendo exclusivo de entrenamiento.
