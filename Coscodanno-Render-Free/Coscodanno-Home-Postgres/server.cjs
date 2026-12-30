const http = require('node:http');
const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');
const engine = require('./public/engine.js');
const {createPushService} = require('./push.cjs');

const publicDir = path.join(__dirname, 'public');
const dataFile = path.join(__dirname, 'party-state.json');
const renderTrial = process.env.COSCODANNO_RENDER_TRIAL === '1';
const inviteCode = process.env.COSCODANNO_INVITE;
const pin = process.env.COSCODANNO_PIN || '2027';
const testMode = process.env.COSCODANNO_TEST_MODE === '1';
if (renderTrial && (testMode || !inviteCode || inviteCode.length < 8 || !process.env.COSCODANNO_PIN ||
    !/^[0-9]{6,}$/.test(pin) || pin === inviteCode)) {
  throw Error('Per la prova Render servono un invito di almeno 8 caratteri e un PIN diverso di almeno 6 cifre. Disattiva il test LAN.');
}
const testAccess = process.env.COSCODANNO_TEST_ACCESS;
const testResume = process.env.COSCODANNO_TEST_RESUME;
const host = process.env.COSCODANNO_HOST || '0.0.0.0';
const testSubnet = testMode && process.env.COSCODANNO_TEST_SUBNET ? new net.BlockList() : null;
if (testSubnet) {
  const [address, prefix] = process.env.COSCODANNO_TEST_SUBNET.split('/');
  testSubnet.addSubnet(address, Number(prefix), 'ipv4');
  for (const address of (process.env.COSCODANNO_TEST_ALLOWED_IPS || '').split(',').map(value => value.trim()).filter(Boolean)) {
    if (!net.isIPv4(address)) throw Error('Indirizzo IPv4 di test non valido.');
    testSubnet.addAddress(address, 'ipv4');
  }
}
const testStart = Date.now();
const testConfig = {
  ...engine.demo,
  names: [],
  interval: 1,
  events: [
    {title:'Apertura karaoke (test)',time:new Date(testStart + 120000).toISOString(),icon:'mic',description:'Evento di prova'},
    {title:'Fuochi d’artificio (test)',time:new Date(testStart + 300000).toISOString(),icon:'firework',description:'Evento di prova'}
  ]
};
let state = testMode
  ? (testResume ? JSON.parse(fs.readFileSync(testResume, 'utf8')) : engine.make(testConfig))
  : renderTrial ? engine.make({...engine.demo,names:[],events:[],challenges:[]})
  : fs.existsSync(dataFile) ? JSON.parse(fs.readFileSync(dataFile, 'utf8')) : engine.make();
const databaseURL = !testMode && process.env.DATABASE_URL;
const database = databaseURL ? require('./party-store.cjs').connect(databaseURL) : null;
let push;

async function initialize() {
  let stored;
  if (database) {
    const initial = await database.initialize(state, require('web-push').generateVAPIDKeys());
    stored = initial.push_state;

    console.log('PostgreSQL collegato: archivio della festa pronto.');
  }
  push = testMode ? null : createPushService(database,stored);
  if (renderTrial && !push) throw Error('Configura il contatto VAPID o il dominio pubblico di Render.');
}
async function processParty(write, callback) {
  if (database) {
    if (write) return database.change(callback);
    const row = await database.snapshot();

    return callback(row.party);
  }
  if (!write) return callback(state);
  const backup = JSON.stringify(state);
  try {
    const value = callback(state);
    if (backup !== JSON.stringify(state)) save();
    return value;
  } catch (error) {
    state = JSON.parse(backup);
    throw error;
  }
}
let flushing = false;
async function deliver() {
  if (!push || flushing) return;
  flushing = true;
  try {
    if (database) {
      const row = await database.read();
      push.flush(row.party,row.push_state);
    } else push.flush(state);
  } catch { console.warn('Invio notifiche rimandato: archivio non disponibile.'); }
  finally { flushing = false; }
}
function apiError(response,error) {
  if (database && (error.code || error.severity || /connection|timeout|pool|database/i.test(error.message))) {
    return json(response,503,{error:'Archivio non raggiungibile. Riprova tra poco.'});
  }
  json(response,400,{error:error.message});
}

function save() {
  if (testMode || renderTrial) return;
  const temp = dataFile + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(state));
  fs.renameSync(temp, dataFile);
}
function json(response, status, value) {
  response.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
  response.end(JSON.stringify(value));
}
async function readJson(request) {
  let raw = '';
  for await (const chunk of request) {
    raw += chunk;
    if (raw.length > 100000) throw Error('Richiesta troppo grande.');
  }
  return JSON.parse(raw);
}
const types = {'.png':'image/png','.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.json':'application/json; charset=utf-8'};
const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  if (renderTrial) {
    response.setHeader('Cache-Control','no-store');
    response.setHeader('Referrer-Policy','no-referrer');
    response.setHeader('X-Robots-Tag','noindex, nofollow');
    if (url.pathname === '/healthz' && request.method === 'GET') return json(response,200,{ok:true});
    const cookie = 'coscodanno_trial=' + encodeURIComponent(inviteCode);
    const authorized = (request.headers.cookie || '').split(';').some(value => value.trim() === cookie);
    if (request.method === 'POST' && url.pathname === '/enter') {
      try {
        let body = '';
        for await (const chunk of request) {
          body += chunk;
          if (body.length > 1024) throw Error();
        }
        if (new URLSearchParams(body).get('code') === inviteCode) {
          response.writeHead(303,{'Set-Cookie':cookie+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=86400',Location:'/'});
          response.end();
          return;
        }
      } catch {}
      response.writeHead(403,{'Content-Type':'text/html; charset=utf-8'});
      response.end('Codice non valido. <a href="/">Riprova</a>');
      return;
    }
    if (!authorized && ['/', '/index.html'].includes(url.pathname)) {
      response.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
      fs.createReadStream(path.join(publicDir,'invite.html')).pipe(response);
      return;
    }
    if (!authorized && url.pathname.startsWith('/api')) {
      json(response,403,{error:'Inserisci il codice di invito.'});
      return;
    }
  }
  if (testMode && testAccess) {
    const remote = (request.socket.remoteAddress || '').replace(/^::ffff:/, '');
    if (testSubnet && (!net.isIPv4(remote) || !testSubnet.check(remote, 'ipv4'))) {
      response.writeHead(403, {'Content-Type':'text/plain; charset=utf-8'});
      response.end('Questo dispositivo non è ancora autorizzato al test.');
      return;
    }
    const invited = request.method === 'GET' && url.pathname === '/' && url.searchParams.get('test') === testAccess;
    if (invited) {
      response.setHeader('Set-Cookie','coscodanno_test=' + testAccess + '; Path=/; HttpOnly; SameSite=Strict');
      response.setHeader('Referrer-Policy','no-referrer');
      response.setHeader('Cache-Control','no-store');
    }
    const authorized = (request.headers.cookie || '').split(';').some(value => value.trim() === 'coscodanno_test=' + testAccess);
    if (!authorized && !invited) {
      response.writeHead(403, {'Content-Type':'text/plain; charset=utf-8'});
      response.end('Apri il link di invito del test Coscodanno.');
      return;
    }
  }
  if (url.pathname === '/api/push/key' && request.method === 'GET') {
    json(response, 200, {publicKey:push?.publicKey || null});
    return;
  }
  if (url.pathname === '/api/push/subscribe' && request.method === 'POST') {
    try {
      if (!push) throw Error('Web Push non configurato.');
      const {name, subscription, device} = await readJson(request);
      await processParty(true,(party,storage) => {
        if (!name || engine.owner(party,device) !== name) throw Error('Partecipante non trovato.');
        push.subscribe(name, subscription, device, storage);
      });
      json(response, 200, {ok:true});
    } catch (error) { apiError(response,error); }
    return;
  }
  if (url.pathname === '/api' && request.method === 'POST') {
    try {
      const {device, action, data, pin: providedPin} = await readJson(request);
      const admin = providedPin === pin;
      const result = await processParty(Boolean(action), party => {
        if (action) engine.tick(party);
        return engine.session(party, device, action, data, admin);
      });
      if (admin) result.persistence = database ? 'PostgreSQL' : (renderTrial || testMode ? 'Temporaneo' : 'File locale');
      json(response, 200, result);
      if (action) void deliver();
    } catch (error) { apiError(response,error); }
    return;
  }
  const file = path.resolve(publicDir, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
  if (!file.startsWith(publicDir + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    response.writeHead(404); response.end('Pagina non trovata'); return;
  }
  response.writeHead(200, {'Content-Type':types[path.extname(file)] || 'application/octet-stream'});
  fs.createReadStream(file).pipe(response);
});
let checking = false;
async function checkParty() {
  if (checking) return;
  checking = true;
  try {
    await processParty(true,party=>engine.tick(party));
    await deliver();
  } catch { console.warn('Archivio non disponibile, controllo rimandato.'); }
  finally { checking = false; }
}
function start() {
  const timer = setInterval(checkParty,15000);
  timer.unref();
  server.once('close',()=>clearInterval(timer));
  server.listen(Number(process.env.PORT || 8080), host, () => {
    const address = testMode ? host : 'localhost';
    const invite = testMode && testAccess ? '?test=' + testAccess : '';
    console.log('Coscodanno: http://' + address + ':' + server.address().port + '/' + invite);
    if (testMode) console.log('PIN amministratore: ' + pin + '  |  Chiudi con Ctrl+C per terminare il test.');
  });
}
initialize().then(start).catch(error=>{
  if (database) console.error('Avvio PostgreSQL non riuscito. Controlla DATABASE_URL, regione e stato del database.',error.code || '');
  else console.error(error.message);
  process.exit(1);
});
module.exports = server;
