self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('push', event => {
  event.waitUntil((async () => {
    let item;
    try { item = event.data?.json(); } catch { return; }
    if (!item || item.type !== 'challenge' || typeof item.message !== 'string') return;
    const body = item.message === 'Ricordati di bere!' ? item.message + ' Fai una pausa e bevi un bicchiere d’acqua.' : item.message;
    await self.registration.showNotification('Coscodanno · Notifica personale', {
      body, icon:'icon.svg', tag:'coscodanno-' + item.id,
      requireInteraction:true, vibrate:[250,130,250,130,500], data:{type:'challenge',id:item.id}
    });
    const clients = await self.clients.matchAll({type:'window', includeUncontrolled:true});
    for (const client of clients) client.postMessage({type:'challenge-push', item});
  })());
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({type:'window', includeUncontrolled:true}).then(clients => {
    if (clients.length) return clients[0].focus();
    return self.clients.openWindow('./');
  }));
});
