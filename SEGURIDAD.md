# Protección de partidas locales

Los modos Máquina, Entrenamiento y Legendario siguen funcionando sin internet. El estado completo se guarda cifrado con AES-GCM y una clave CryptoKey no exportable de IndexedDB. Cada escritura usa un IV nuevo. Se migra el estado anterior sin borrar el original antes de guardar el cifrado. Si falla el cifrado, se avisa al jugador; no se escribe una nueva copia en claro. Los secretos se muestran en la interfaz solo al terminar. El secreto se genera mediante Web Crypto.

Esto no constituye protección contra un jugador que controla el navegador: la clave puede usarse desde el mismo origen y el estado descifrado existe en memoria. El bot elige sus intentos usando pistas previas y dificultad, no consultando directamente el secreto rival. No se cambian las reglas del juego, el algoritmo de pistas ni el multijugador online.

Antes de fusionar, verificar los tests de Playwright, recuperar una partida anterior y probar sin red. El multijugador sigue requiriendo autenticación anónima, autorización y un árbitro confiable (backend); no se han cambiado sus reglas ni su protocolo. No usar el modo online como sistema competitivo hasta resolverlo.
