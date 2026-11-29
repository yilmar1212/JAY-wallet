// Service worker de JAY-wallet: muestra las notificaciones (avisos de vencimiento)
// y abre la pantalla correcta cuando la persona toca el aviso.
// No guarda la app en caché: los datos de préstamos siempre se piden al servidor.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// Notificación enviada desde un servidor (Web Push). El cuerpo es JSON: { titulo, cuerpo, url }
self.addEventListener('push', (event) => {
  let datos;
  try { datos = event.data ? event.data.json() : {}; } catch { datos = { cuerpo: event.data?.text() }; }
  event.waitUntil(
    self.registration.showNotification(datos.titulo || 'JAY-wallet', {
      body: datos.cuerpo || '',
      icon: '/icono-192.png',
      badge: '/icono-192.png',
      data: { url: datos.url || '/' },
      lang: 'es',
    })
  );
});

// Al tocar el aviso: si la app ya está abierta la enfoca, si no la abre
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ventanas) => {
      const abierta = ventanas.find((v) => v.url.startsWith(self.location.origin));
      if (abierta) return abierta.navigate(url).then((v) => v?.focus());
      return self.clients.openWindow(url);
    })
  );
});
