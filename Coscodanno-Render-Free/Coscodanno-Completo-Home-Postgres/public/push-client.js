(function () {
  let active = false;
  const supported = () => window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window;
  async function synchronize(name, create = false) {
    active = false;
    if (!name || !supported() || !('Notification' in window) || Notification.permission !== 'granted' || location.protocol === 'file:') return false;
    const response = await fetch('/api/push/key', {cache:'no-store'});
    const {publicKey} = await response.json();
    if (!publicKey) return false;
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) return false;
    const serviceWorker = await navigator.serviceWorker.ready;
    let subscription = await serviceWorker.pushManager.getSubscription();
    const applicationServerKey = Uint8Array.from(atob(publicKey.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(publicKey.length / 4) * 4,'=')), c => c.charCodeAt(0));
    if (subscription && subscription.options.applicationServerKey) {
      const actual = new Uint8Array(subscription.options.applicationServerKey);
      if (applicationServerKey.length !== actual.length || applicationServerKey.some((value, i) => value !== actual[i])) {
        if (!create) return false;
        await subscription.unsubscribe();
        subscription = null;
      }
    }
    if (!subscription && create) {
      subscription = await serviceWorker.pushManager.subscribe({userVisibleOnly:true, applicationServerKey});
    }
    if (!subscription) return false;
    const result = await fetch('/api/push/subscribe', {
      method:'POST', headers:{'content-type':'application/json'},
      body:JSON.stringify({name,device:localStorage.getItem('party-device-id'),subscription:subscription.toJSON()})
    });
    active = result.ok;
    return active;
  }
  window.partyPush = {synchronize, isActive:()=>active};
})();
