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

function createPushService(database = null, stored = null) {
  const subject = process.env.COSCODANNO_VAPID_SUBJECT || (process.env.COSCODANNO_RENDER_TRIAL === '1' && process.env.RENDER_EXTERNAL_URL);
  if (!subject) return null;
  const webPush = require('web-push');
  const storage = stored || (fs.existsSync(storageFile)
    ? JSON.parse(fs.readFileSync(storageFile, 'utf8'))
    : { keys: webPush.generateVAPIDKeys(), subscriptions: {} });
  const inFlight = new Set();
  function save() {
    if (database) return;
    const temp = storageFile + '.tmp';
    fs.writeFileSync(temp, JSON.stringify(storage), {mode:0o600});
    fs.renameSync(temp, storageFile);
  }
  webPush.setVapidDetails(subject, storage.keys.publicKey, storage.keys.privateKey);
  save();

  function subscribe(name, subscription, device, store = storage) {
    const {endpoint, keys} = subscription || {};
    if (!isPushEndpoint(endpoint) || !keys || typeof keys.auth !== 'string' || typeof keys.p256dh !== 'string' ||
        !/^[\w-]+$/.test(keys.auth) || !/^[\w-]+$/.test(keys.p256dh) ||
        Buffer.from(keys.auth,'base64url').length !== 16 || Buffer.from(keys.p256dh,'base64url').length !== 65) {
      throw Error('Sottoscrizione alle notifiche non valida.');
    }
    const old = store.subscriptions[endpoint];
    if (old?.name === name && old.device === device && old.subscription.keys.auth === keys.auth && old.subscription.keys.p256dh === keys.p256dh) return;
    store.subscriptions[endpoint] = {
      name, device, subscription: {endpoint, keys:{auth:keys.auth,p256dh:keys.p256dh}},
      since: Date.now(), sent: old?.sent || []
    };
    save();
  }
  function updateEntry(endpoint, entry, edit) {
    function apply(store) {
      const current = store.subscriptions[endpoint];
      if (!current || current.device !== entry.device || current.name !== entry.name || current.since !== entry.since) return;
      edit(store,current);
      save();
    }
    if (database) return database.change((party, store) => apply(store));
    apply(storage);
  }
  function flush(state, store = storage) {
    const now = Date.now();
    const recent = state.notifications.filter(item => item.type === 'challenge' && now - item.time < challengeLifetime);
    for (const [endpoint, entry] of Object.entries(store.subscriptions)) {
      if (!entry.device || state.claims?.[entry.name] !== entry.device) {
        if (database) {
          database.change((party, latest) => {
            const current = latest.subscriptions[endpoint];
            if (current && (!current.device || party.claims?.[current.name] !== current.device)) delete latest.subscriptions[endpoint];
          }).catch(()=>console.warn('Pulizia delle sottoscrizioni rimandata.'));
        } else {
          delete storage.subscriptions[endpoint];
          save();
        }
        continue;
      }
      if (inFlight.has(endpoint) || !Object.hasOwn(state.people, entry.name) || !state.people[entry.name].challenges) continue;
      const item = recent.find(message => message.name === entry.name && message.time >= entry.since && !entry.sent.includes(message.id));
      if (!item) continue;
      const payload = JSON.stringify({id:item.id, name:item.name, message:item.message, time:item.time, type:'challenge'});
      const remaining = Math.max(1, Math.ceil((challengeLifetime - (now - item.time)) / 1000));
      inFlight.add(endpoint);
      Promise.resolve().then(() => webPush.sendNotification(entry.subscription, payload, {urgency:'high',TTL:remaining,timeout:10000}))
        .then(() => updateEntry(endpoint, entry, (currentStore, current) => {
          current.sent = [...current.sent, item.id].slice(-100);
        }), error => {
          if (error.statusCode === 404 || error.statusCode === 410) {
            return updateEntry(endpoint, entry, currentStore => { delete currentStore.subscriptions[endpoint]; });
          }
          console.warn('Consegna Web Push non riuscita, riprovo al prossimo controllo.', error.statusCode || 'rete');
        })
        .catch(() => console.warn('Impossibile registrare l’esito della push.'))
        .finally(() => inFlight.delete(endpoint));
    }
  }
  return {publicKey:storage.keys.publicKey, subscribe, flush};
}

module.exports = {createPushService, isPushEndpoint};
