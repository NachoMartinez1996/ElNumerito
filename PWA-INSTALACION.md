# Criterio común: instalación PWA

- Invitación persistente en navegación web, sin superponer contenido.
- Ocultar en modo standalone, minimal-ui, window-controls-overlay o navigator.standalone, y tras instalar desde el navegador.
- Usar beforeinstallprompt si está disponible; en caso contrario ofrecer instrucciones manuales.
- Una pestaña del navegador no permite siempre saber si la PWA se instaló previamente.
- Mantener identidad visual, no duplicar controles, no borrar datos y sincronizar versión visible con caché.
