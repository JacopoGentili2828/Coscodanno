const fs = require('node:fs');
const path = require('node:path');

const storageFile = path.join(__dirname, 'push-state.json');
const challengeLifetime = 5 * 60 * 1000;

function isPushEndpoint(value) {
  try {
    const url = new URL(value);
    const allowed = ['fcm.googleapis.com', 'push.services.mozilla.com', 'web.push.apple.com', 'notify.windows.com'];
    const hostAllowed = allowed.some(host => url.hostname === host || url.hostname.endsWith('.' + host));
    return url.protocol === 'https:' && hostAllowed && !url.username && !url.password && !url.port;
  } catch { return false; }
}

function createPushService() {
  const subject = process.env.COSCODANNO_VAPID_SUBJECT || (process.env.COSCODANNO_RENDER_TRIAL === '1' && process.env.RENDER_EXTERNAL_URL);
  if (!subject) return null;
  const webPush = require('web-push');
  const storage = fs.existsSync(storageFile)
    ? JSON.parse(fs.readFileSync(storageFile, 'utf8'))
    : { keys: webPush.generateVAPIDKeys(), subscriptions: {} };
  const inFlight = new Set();
  function save() {
    const temp = storageFile + '.tmp';
    fs.writeFileSync(temp, JSON.stringify(storage), {mode:0o600});
    fs.renameSync(temp, storageFile);
  }
  webPush.setVapidDetails(subject, storage.keys.publicKey, storage.keys.privateKey);
  save();

  function subscribe(name, subscription) {
    const {endpoint, keys} = subscription || {};
    if (!isPushEndpoint(endpoint) || !keys || typeof keys.auth !== 'string' || typeof keys.p256dh !== 'string' ||
        !/^[\w-]+$/.test(keys.auth) || !/^[\w-]+$/.test(keys.p256dh) ||
        Buffer.from(keys.auth,'base64url').length !== 16 || Buffer.from(keys.p256dh,'base64url').length !== 65) {
      throw Error('Sottoscrizione alle notifiche non valida.');
    }
    const old = storage.subscriptions[endpoint];
    if (old?.name === name && old.subscription.keys.auth === keys.auth && old.subscription.keys.p256dh === keys.p256dh) return;
    storage.subscriptions[endpoint] = {
      name, subscription: {endpoint, keys:{auth:keys.auth,p256dh:keys.p256dh}},
      since: Date.now(), sent: old?.sent || []
    };
    save();
  }
  function flush(state) {
    const now = Date.now();
    const recent = state.notifications.filter(item => item.type === 'challenge' && now - item.time < challengeLifetime);
    for (const [endpoint, entry] of Object.entries(storage.subscriptions)) {
      if (inFlight.has(endpoint) || !Object.hasOwn(state.people, entry.name) || !state.people[entry.name].challenges) continue;
      const item = recent.find(message => message.name === entry.name && message.time >= entry.since && !entry.sent.includes(message.id));
      if (!item) continue;
      const payload = JSON.stringify({id:item.id, name:item.name, message:item.message, time:item.time, type:'challenge'});
      const remaining = Math.max(1, Math.ceil((challengeLifetime - (now - item.time)) / 1000));
      inFlight.add(endpoint);
      Promise.resolve().then(() => webPush.sendNotification(entry.subscription, payload, {urgency:'high',TTL:remaining,timeout:10000}))
        .then(() => {
          if (storage.subscriptions[endpoint] !== entry) return;
          entry.sent = [...entry.sent, item.id].slice(-100);
          save();
        })
        .catch(error => {
          if (storage.subscriptions[endpoint] !== entry) return;
          if (error.statusCode === 404 || error.statusCode === 410) {
            delete storage.subscriptions[endpoint];
            save();
          } else {
            console.warn('Consegna Web Push non riuscita, nuovo tentativo al prossimo controllo.', error.statusCode || 'rete');
          }
        })
        .finally(() => inFlight.delete(endpoint));
    }
  }
  return {publicKey:storage.keys.publicKey, subscribe, flush};
}

module.exports = {createPushService, isPushEndpoint};
