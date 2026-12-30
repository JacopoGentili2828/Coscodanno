const engine = window.Coscodanno;
const icon = window.partyIcon;
const theme = window.partyTheme;
const alarm = window.partyAlarm;
const webPush = window.partyPush;
const local = location.protocol === 'file:';
const key = 'coscodanno-demo-v1';
const profileKey = 'coscodanno-profile-v2';
let name = localStorage.getItem(profileKey) ? localStorage.getItem('coscodanno-name') : '';
let chosenColor = theme.saved();
let view = ['home', 'cluedo', 'events', 'drinks'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home';
let state, adminPin = '', admin = false, previous = null, roulette = null, joining = false;
const main = document.querySelector('#main');
const dialog = document.querySelector('#dialog');
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clock = value => new Date(value).toLocaleTimeString('it-IT', {hour:'2-digit', minute:'2-digit',timeZone:'Europe/Rome'});
const eventDay = value => new Date(value).toLocaleDateString('it-IT', {day:'2-digit',month:'short',timeZone:'Europe/Rome'});
const localPinKey = 'coscodanno-admin-demo';
const getLocal = () => JSON.parse(localStorage.getItem(key) || 'null') || engine.make();
function toast(message) {
  if (dialog.open) {
    let feedback = dialog.querySelector('.dialog-feedback');
    if (!feedback) {
      feedback = document.createElement('p');
      feedback.className = 'dialog-feedback';
      feedback.setAttribute('role','status');
      dialog.append(feedback);
    }
    feedback.textContent = message;
    return;
  }
  const el = document.querySelector('#toast'); el.textContent = message; el.style.display = 'block';
  clearTimeout(toast.timer); toast.timer = setTimeout(() => el.style.display = 'none', 4500);
}
const deviceKey = 'party-device-id';
let device = localStorage.getItem(deviceKey);
if (!device) {
  device = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte=>byte.toString(16).padStart(2,'0')).join('');
  localStorage.setItem(deviceKey, device);
}
async function api(action, data = {}) {
  if (local) {
    const saved = getLocal();
    const changed = engine.tick(saved);
    const result = engine.session(saved,device,action,data,admin);
    if (changed || action || !localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(saved));
    return result;
  }
  const response = await fetch('/api', {method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({device, action, data, pin:adminPin})});
  if (response.status === 403) throw Error('Riapri l’invito completo in Chrome o Safari e consenti i cookie del sito.');
  if (response.ok && location.search.includes('test=')) history.replaceState(null,'',location.pathname+location.hash);
  const result = await response.json();
  if (!response.ok) throw Error(result.error);
  return result;
}
async function refresh(action, data) {
  if ((!name && !adminPin) || joining) return false;
  try {
    const requestedName = name;
    const requestedPin = adminPin;
    const previousRound = state?.round?.id;
    const hadState = Boolean(state);
    const next = await api(action, data);
    if (name !== requestedName || joining || requestedPin !== adminPin) return false;
    if (requestedPin && !next.config) throw Error('PIN amministratore errato.');
    if (!next.person && next.config) {
      state = next;
      name = '';
      localStorage.removeItem(profileKey);
      main.replaceChildren();
      updateScores();
      return true;
    }
    if (!next.person) {
      main.replaceChildren();
      document.querySelector('#profile').disabled = true;
      name = '';
      localStorage.removeItem(profileKey);
      state = null;
      onboarding();
      return false;
    } else state = next;
    if (name !== next.name) {
      name = next.name;
      localStorage.setItem('coscodanno-name',name);
      webPush.synchronize(name).catch(()=>{});
    }
    updateScores();
    if (hadState && state.round && state.round.id !== previousRound) {
      view = 'cluedo';
      location.hash = view;
    }
    checkNotifications();
    render();
    return true;
  } catch (error) { toast(error.message || 'Connessione non disponibile.'); return false; }
}
async function deviceNotification(title, options) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const registration = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
    if (registration) await registration.showNotification(title, options);
    else new Notification(title, options);
  } catch {}
}
function notify(message) {
  toast(message);
  deviceNotification('Coscodanno', {body:message, icon:'icon.svg', tag:message});
}
function notifyChallenge(item, fromPush = false) {
  if (!state?.person?.challenges || item.name !== name || Date.now() - item.time > 300000) return;
  alarm.show(item);
  if (!fromPush && !webPush.isActive()) {
    const body = item.message;
    deviceNotification('Coscodanno · Notifica personale', {body,icon:'icon.svg',tag:'coscodanno-'+item.id,requireInteraction:true,vibrate:[250,130,250,130,500]});
  }
}
function checkNotifications() {
  const marker = 'coscodanno-seen-' + name;
  const seen = new Set(JSON.parse(localStorage.getItem(marker) || '[]'));
  const events = state.events.filter(e => Date.parse(e.time) <= Date.now() && Date.now() - Date.parse(e.time) < 120000).map(e => ({id:'event-'+e.time+e.title,message:e.title+' · È il momento!'}));
  const messages = [...state.notifications, ...events];
  for (const item of messages) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      if (item.type === 'challenge') notifyChallenge(item);
      else notify(item.message);
    }
  }
  if (state.incoming && previous !== state.incoming.id) notify('Devi confermare una richiesta di eliminazione. Apri Cluedo.');
  previous = state.incoming?.id || null;
  localStorage.setItem(marker, JSON.stringify([...seen].slice(-150)));
}
function eventCard(event) {
  const open = Date.parse(event.time) <= Date.now();
  const eventIcons = {'🎤':'mic','🎉':'party','🎆':'firework','✨':'firework'};
  const eventIcon = eventIcons[event.icon] || event.icon || (/karaoke/i.test(event.title) ? 'mic' : /fuochi|mezzanotte/i.test(event.title) ? 'firework' : 'calendar');
  return `<article class="card event-row"><div class="event-icon">${icon(eventIcon)}</div><div class="event-info"><strong>${escape(event.title)}</strong><p>${escape(event.description || '')}</p></div><div style="text-align:right"><small>${eventDay(event.time)}</small><div class="time">${clock(event.time)}</div><span class="status ${open?'':'closed'}">${open?'Aperto':'In programma'}</span></div></article>`;
}
function stats() {
  return `<div class="stats"><article class="stat card"><p>${icon('drink')} Drink totali</p><strong>${state.totals.drink}</strong></article><article class="stat card"><p>${icon('shot')} Shottini totali</p><strong>${state.totals.shot}</strong></article></div>`;
}
function cluedoScore() {
  const total = state.active + state.eliminated;
  const progress = total ? (state.eliminated / total) * 100 : 0;
  return `<section class="card cluedo-score" aria-label="Contatore eliminazioni">
    <div class="score-numbers"><div><p>Eliminazioni confermate</p><strong class="eliminated-count">${state.eliminated}<small> / ${total}</small></strong></div>
      <div class="score-remaining"><p>${state.round?'Ancora in gioco':'Partecipanti'}</p><strong>${state.active}</strong></div></div>
    <div class="cluedo-progress" role="progressbar" aria-label="Partecipanti eliminati" aria-valuemin="0" aria-valuemax="${total || 1}" aria-valuenow="${state.eliminated}"><span style="width:${progress}%"></span></div>
  </section>`;
}
function home() {
  const next = [...state.events].sort((a,b)=>Date.parse(a.time)-Date.parse(b.time)).find(e=>Date.parse(e.time)>Date.now());
  return `<div class="intro"><p class="eyebrow">31 dicembre · 2026</p><h1>Ciao, ${escape(name)}!</h1><p>Ci siamo quasi.</p></div>
  <section class="countdown"><span class="star" aria-hidden="true">${icon('firework')}</span><p class="eyebrow">Verso il 2027</p><h2>Countdown a mezzanotte</h2><div class="digits">${['Giorni','Ore','Minuti','Secondi'].map((label,i)=>`<div class="digit"><b id="digit${i}">00</b><small>${label}</small></div>`).join('')}</div></section>
  <div class="section-head"><h2>Prossimo evento</h2><button data-tab="events">Tutti →</button></div>${next?eventCard(next):'<p class="card">Tutti gli eventi sono iniziati.</p>'}
  <div class="section-head"><h2>I numeri della serata</h2><button data-tab="drinks">Drink →</button></div>${stats()}
  <button class="link-button" data-action="notifications">${icon('bell')} ${window.isSecureContext && !local ? 'Attiva notifiche e suono' : 'Attiva il suono delle sfide'}</button>
  <button class="link-button" data-action="testAlarm">${icon('bell')} Prova l’allarme</button>
  <p class="demo">${local?'Anteprima locale · dati di prova':'Dati di prova'}</p>`;
}
function cluedo() {
  const person = state.person;
  if (!state.round) {
    return `<div class="intro"><p class="eyebrow">Cluedo IRL</p><h1>Cluedo</h1></div>
      ${cluedoScore()}
      <article class="card cluedo-wait"><div class="cluedo-symbol">${icon('target')}</div><h2>In attesa di iniziare</h2><p>Le missioni verranno sorteggiate quando l’organizzatore avvierà il gioco.</p><span class="status closed">In attesa</span></article>
      ${state.config?`<button class="primary cluedo-admin" data-action="startCluedo">Avvia Cluedo</button>`:''}`;
  }
  if (person.lateJoin) {
    return `<div class="intro"><p class="eyebrow">Cluedo IRL</p><h1>Cluedo</h1></div>${cluedoScore()}<article class="card cluedo-wait"><div class="cluedo-symbol">${icon('target')}</div><h2>Partita già in corso</h2><p>Parteciperai al prossimo sorteggio.</p></article>`;
  }
  if (roulette) {
    return `<div class="intro"><p class="eyebrow">Cluedo IRL</p><h1>Il sorteggio</h1><p>La tua missione sta per essere assegnata.</p></div>
      <article class="card roulette" aria-label="Sorteggio in corso"><div class="roulette-heading"><span class="roulette-wheel">${icon('firework')}</span><h2>Estrazione in corso</h2></div>
      ${[['Bersaglio','target'],['Oggetto','object'],['Luogo','place']].map(([label,kind])=>`<div class="roulette-row"><label>${label}</label><div class="roulette-slot" data-roll="${kind}" aria-hidden="true"><span>···</span></div></div>`).join('')}
      <div class="shuffle-progress" aria-hidden="true"><span></span></div><p class="roulette-caption">Attendi il risultato…</p></article>`;
  }
  return `<div class="intro"><p class="eyebrow">Cluedo IRL</p><h1>La tua missione</h1></div>
  ${cluedoScore()}
  ${state.incoming?`<article class="card confirmation-card"><span class="status">Conferma richiesta</span><h2>Sei stato eliminato?</h2><p><strong>${escape(state.incoming.attacker)}</strong> ha dichiarato di averti eliminato. Conferma se la missione è stata completata.</p><button class="primary" data-action="accept" data-request-id="${escape(state.incoming.id)}">Conferma la mia eliminazione</button><button class="secondary" data-action="reject" data-request-id="${escape(state.incoming.id)}">Rifiuta</button></article>`:''}
  ${!person.active?'<article class="card"><h2>Sei stato eliminato</h2><p>Puoi continuare a partecipare alla festa.</p></article>':!person.mission?'<article class="card"><h2>Hai vinto!</h2><p>Sei l’ultimo giocatore rimasto.</p></article>':`<article class="card mission-revealed"><span class="status">Solo per te</span>${[['target','Bersaglio',person.mission.target],['object','Oggetto',person.mission.object],['pin','Luogo',person.mission.place]].map(([iconName,label,value])=>`<div class="mission-row"><span>${icon(iconName)}</span><div><small>${label}</small><b>${escape(value)}</b></div></div>`).join('')}</article>
  ${state.outgoing?`<article class="card confirmation-card pending-confirmation"><span class="status">${icon('check')} Richiesta inviata</span><h2>In attesa di ${escape(state.outgoing.target)}</h2><p>La tua conferma è registrata. L’eliminazione verrà conteggiata quando il bersaglio confermerà.</p></article>`:`<p>Fai un tocco leggero e consensuale con l’oggetto nel luogo indicato, poi conferma la missione.</p><button class="primary" data-action="request">Conferma uccisione</button>`}`}
  `;
}
function events() {
  return `<div class="intro"><p class="eyebrow">Programma</p><h1>La serata</h1><p>Gli eventi si aprono all’orario previsto.</p></div>${[...state.events].sort((a,b)=>Date.parse(a.time)-Date.parse(b.time)).map(eventCard).join('') || '<p>Nessun evento in programma.</p>'}`;
}
function drinks() {
  return `<div class="intro"><p class="eyebrow">Drink counter</p><h1>Il tuo contatore</h1><p>Registra ciò che hai già bevuto.</p></div>${[['drink','Drink',60],['shot','Shottini',20]].map(([kind,label,seconds])=>`<article class="card"><div class="counter"><div class="event-icon">${icon(kind)}</div><div class="grow"><h2>${label}</h2><strong>${state.person[kind].length}</strong><br><small>Intervallo di registrazione: ${seconds}s</small></div><button class="add" data-add="${kind}" aria-label="Registra ${label}">+</button></div>${state.person[kind].length?`<button class="undo" data-undo="${kind}">Annulla ultima registrazione</button>`:''}</article>`).join('')}<p class="note">I timer limitano le registrazioni ravvicinate. Non indicano quando consumare un altro drink.</p><div class="section-head"><h2>Totali della festa</h2><span class="status">Live</span></div>${stats()}`;
}
function render() {
  if (!state?.person || !name) return;
  let justRevealed = false;
  document.querySelector('#avatar').textContent = name[0].toUpperCase();
  document.querySelector('#profileName').textContent = name;
  document.querySelector('#profile').disabled = false;
  document.querySelectorAll('nav button').forEach(button => button.classList.toggle('active', button.dataset.tab===view));
  const cluedoTab = document.querySelector('nav [data-tab="cluedo"]');
  cluedoTab.classList.toggle('has-request', Boolean(state.incoming));
  cluedoTab.setAttribute('aria-label', state.incoming ? 'Cluedo, richiesta di eliminazione da confermare' : 'Cluedo');
  if (view === 'cluedo' && state.round && !state.person.lateJoin) {
    const revealKey = 'coscodanno-revealed-' + state.round.id + '-' + name;
    if (roulette?.key !== revealKey) roulette = null;
    if (!roulette && (!state.round.revealed || !localStorage.getItem(revealKey))) {
      const start = Date.now();
      const minimum = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 3200;
      roulette = {key: revealKey, start, end: Math.max(start + minimum, state.round.revealAt), lastRoll: 0};
    }
    if (roulette?.key === revealKey && state.round.revealed && Date.now() >= roulette.end) {
      localStorage.setItem(revealKey, 'true');
      roulette = null;
      justRevealed = true;
    }
    if (roulette && main.querySelector('.roulette')?.dataset.revealKey === roulette.key) {
      clocks();
      return;
    }
  } else {
    roulette = null;
  }
  main.innerHTML = ({home,cluedo,events,drinks})[view]();
  if (roulette) main.querySelector('.roulette').dataset.revealKey = roulette.key;
  if (!justRevealed) main.querySelector('.mission-revealed')?.classList.remove('mission-revealed');
  clocks();
}
function clocks() {
  if (!state?.person) return;
  if (roulette && view === 'cluedo') {
    const now = Date.now();
    if (state.round.revealed && now >= roulette.end) { render(); return; }
    const progress = Math.min(1, (now - roulette.start) / Math.max(1, roulette.end - roulette.start));
    const bar = main.querySelector('.shuffle-progress span');
    if (bar) bar.style.width = (progress * 100) + '%';
    const interval = matchMedia('(prefers-reduced-motion: reduce)').matches ? Infinity : 100 + 320 * progress ** 2;
    if (now - roulette.lastRoll >= interval) {
      roulette.lastRoll = now;
      const candidates = { target: state.names.filter(n => n !== name), object: state.pool.objects, place: state.pool.places };
      for (const slot of main.querySelectorAll('[data-roll]')) {
        const values = candidates[slot.dataset.roll];
        const text = document.createElement('span');
        text.textContent = values[Math.floor(Math.random() * values.length)];
        slot.replaceChildren(text);
      }
    }
  }
  let seconds = Math.max(0, Math.floor((Date.parse(state.countdown)-Date.now())/1000));
  const amounts = [Math.floor(seconds/86400),Math.floor(seconds/3600)%24,Math.floor(seconds/60)%60,seconds%60];
  amounts.forEach((value,i)=> { const el=document.querySelector('#digit'+i); if(el) el.textContent=String(value).padStart(2,'0'); });
  for (const button of document.querySelectorAll('[data-add]')) {
    const kind = button.dataset.add;
    const last = state.person[kind].at(-1) || 0;
    const remaining = Math.max(0, Math.ceil((last+(kind==='drink'?60000:20000)-Date.now())/1000));
    button.disabled=remaining>0;
    button.textContent=remaining?remaining+'s':'+';
  }
}
function openDialog(html) {
  dialog.classList.remove('onboarding');
  dialog.innerHTML = html;
  dialog.scrollTop = 0;
  if (!dialog.open) dialog.showModal();
}
function colorPicker() {
  return `<span class="color-label">Il tuo colore preferito</span><div class="color-grid" role="group" aria-label="Colori disponibili">${theme.palette.map(([label,color])=>`<button type="button" class="color-swatch" data-color="${color}" aria-label="${label}" aria-pressed="${chosenColor===color}"><span class="swatch-fill" style="--swatch:${color}">${icon('check')}</span></button>`).join('')}</div>
    <div class="custom-color"><label for="customColor">Colore personalizzato</label><input id="customColor" type="color" value="${chosenColor}" aria-label="Colore personalizzato"></div>`;
}
function previewColor(value) {
  chosenColor = theme.normalize(value);
  theme.apply(chosenColor);
  for (const swatch of dialog.querySelectorAll('[data-color]')) swatch.setAttribute('aria-pressed', swatch.dataset.color === chosenColor);
  const custom = dialog.querySelector('#customColor');
  if (custom) custom.value = chosenColor;
}
async function loadChoices() {
  const select = dialog.querySelector('#joinName');
  if (!select || joining) return;
  try {
    const next = await api();
    if (!dialog.contains(select) || joining) return;
    if (next.person && !name) {
      name = next.name;
      localStorage.setItem(profileKey,'true');
      localStorage.setItem('coscodanno-name',name);
      dialog.close();
      await refresh();
      return;
    }
    const selected = select.value;
    const available = next.available;
    const options = available.map(n=>'<option value="'+escape(n)+'">'+escape(n)+'</option>').join('');
    const placeholder = !next.names.length ? 'Lista in preparazione' : !available.length ? 'Tutti i nomi sono occupati' : 'Scegli il tuo nome';
    const html = '<option value="">'+placeholder+'</option>'+options;
    if (select.dataset.options !== html) {
      select.innerHTML = html;
      select.dataset.options = html;
      if (available.includes(selected)) select.value = selected;
    }
    select.disabled = !available.length;
    dialog.querySelector('button[type="submit"]').disabled = !available.length;
  } catch (error) {
    if (dialog.contains(select)) dialog.querySelector('#joinError').textContent = error.message;
  }
}
function onboarding() {
  chosenColor = theme.saved();
  openDialog(`<form id="welcomeForm">
    <div class="onboarding-icon" aria-hidden="true">${icon('firework')}</div>
    <h2>Benvenuto al Coscodanno!</h2><p>Scegli il tuo nome tra quelli liberi. Se hai cambiato telefono, chiedi all’organizzatore di liberarlo.</p>
    <label for="joinName">Partecipante</label><select id="joinName" name="name" required disabled><option value="">Caricamento…</option></select>
    ${colorPicker()}<div class="form-error" id="joinError" role="alert"></div>
    <button class="primary" type="submit" disabled>Entra al Coscodanno</button>
    <button type="button" class="secondary" data-action="admin">Amministratore</button>
    </form>`);
  dialog.classList.add('onboarding');
  loadChoices();
}
function profile() {
  if (!state?.person) return;
  chosenColor = theme.saved();
  openDialog(`<h2>Il tuo profilo</h2><div class="profile-name">${escape(name)}</div>${colorPicker()}<label><input id="pref" type="checkbox" style="width:auto" ${state.person.challenges?'checked':''}> Ricevi sfide sporadiche</label><button class="primary" data-action="saveProfile">Salva</button><button class="secondary" data-action="admin">Amministratore</button><button class="link-button" data-action="close">Chiudi</button>`);
}
const romeDate = new Intl.DateTimeFormat('sv-SE', {
  year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit',
  hourCycle:'h23', timeZone:'Europe/Rome'
});
function eventDateTime(value) {
  return romeDate.format(new Date(value)).replace(' ', 'T');
}
function eventInstant(wallTime, previousTime) {
  if (previousTime && eventDateTime(previousTime) === wallTime) return previousTime;
  for (const zone of ['+02:00','+01:00']) {
    const instant = wallTime + ':00' + zone;
    if (Number.isFinite(Date.parse(instant)) && eventDateTime(instant) === wallTime) return instant;
  }
  throw Error('Scegli un orario valido per il fuso italiano.');
}
function editEvent(index) {
  const original = state.config.events;
  const item = original[index];
  const last = Math.max(...original.map(e => Date.parse(e.time)));
  const defaultTime = Number.isFinite(last) ? last + 30 * 60000 : Date.parse(state.countdown);
  const symbols = {calendar:'Calendario',party:'Festa',mic:'Karaoke',firework:'Fuochi',drink:'Drink',bell:'Avviso',target:'Cluedo'};
  const selectedIcon = Object.hasOwn(symbols,item?.icon) ? item.icon : 'calendar';
  openDialog(`<form id="eventForm">
    <button class="link-button" type="button" data-action="backAdmin">← Amministratore</button>
    <h2>${item?'Modifica evento':'Nuovo evento'}</h2>
    <label for="eventTitle">Titolo</label><input id="eventTitle" type="text" required value="${escape(item?.title)}" placeholder="Es. Karaoke">
    <label for="eventTime">Data e ora · Roma</label><input id="eventTime" type="datetime-local" required value="${eventDateTime(item?.time || defaultTime)}">
    <label for="eventDescription">Descrizione (facoltativa)</label><textarea id="eventDescription" placeholder="Dove ci troviamo?">${escape(item?.description)}</textarea>
    <fieldset class="event-symbols"><legend>Icona</legend>${Object.entries(symbols).map(([id,label])=>`<label><input type="radio" name="symbol" value="${id}" ${id===selectedIcon?'checked':''}><span>${icon(id)}${label}</span></label>`).join('')}</fieldset>
    <button class="primary" type="submit">Salva evento</button>
    ${item?'<button type="button" class="danger" id="deleteEvent">Elimina evento</button>':''}
  </form>`);
  const form = dialog.querySelector('#eventForm');
  async function save(remove) {
    const events = original.slice();
    if (remove) {
      if (!confirm('Eliminare «'+item.title+'» dal programma?')) return;
      events.splice(index,1);
    } else {
      const title = form.querySelector('#eventTitle').value.trim();
      if (!title) return toast('Scrivi il titolo dell’evento.');
      const symbol = form.elements.symbol.value;
      const event = {
        ...item, title,
        time:eventInstant(form.querySelector('#eventTime').value, item?.time),
        description:form.querySelector('#eventDescription').value.trim(),
        icon:item?.icon && symbol===selectedIcon ? item.icon : symbol
      };
      if (item) events[index] = event;
      else events.push(event);
    }
    const controls = form.querySelectorAll('button');
    controls.forEach(button => button.disabled = true);
    if (await refresh('saveEvents',{original,events}) && dialog.contains(form)) {
      adminPanel();
      toast(remove?'Evento eliminato.':'Evento salvato.');
    } else controls.forEach(button => button.disabled = false);
  }
  form.addEventListener('submit', event => {
    event.preventDefault();
    save(false).catch(error=>toast(error.message));
  });
  form.querySelector('#deleteEvent')?.addEventListener('click',()=>save(true).catch(error=>toast(error.message)));
}
function rosterPanel() {
  openDialog(`<button class="link-button" data-action="backAdmin">← Amministratore</button><h2>Lista degli invitati</h2>
    <p>Un nome per riga. Distingui gli omonimi, ad esempio Luca B. e Luca R.</p>
    <label for="guestList">Partecipanti</label><textarea id="guestList" rows="10" placeholder="Andrea&#10;Giulia">${escape(state.names.join('\n'))}</textarea>
    <p class="muted">Togliendo un nome elimini anche i suoi dati. Per rinominarlo usa la sua scheda.</p>
    <button class="primary" data-action="saveRoster">Salva lista</button>`);
}
function updateRoster() {
  const root=dialog.querySelector('#rosterList');
  if (!root || !state.roster) return;
  const rows=state.roster;
  const recipient = dialog.querySelector('#recipient');
  if (recipient) {
    const selected = recipient.value;
    const options = rows.filter(p=>p.joined && p.challenges).map(p=>'<option>'+escape(p.name)+'</option>').join('');
    if (recipient.dataset.roster !== options) {
      recipient.innerHTML = options;
      recipient.dataset.roster = options;
      if (rows.some(p=>p.joined && p.challenges && p.name===selected)) recipient.value = selected;
    }
  }
  dialog.querySelector('#joinedCount').textContent=rows.filter(p=>p.joined).length+' / '+rows.length+' entrati';
  const html=rows.map(p=>{
    const status = !p.joined?'Libero':p.lateJoin?'In attesa':!p.active?'Eliminato':'Entrato';
    return `<article class="player-row"><button type="button" class="edit-event" data-player="${escape(p.name)}"><span><b>${escape(p.name)}</b><small>${status} · ${p.drink} drink · ${p.shot} shottini · ${p.score} obiettivi</small>
       ${p.mission?`<small>→ ${escape(p.mission.target)} · ${escape(p.mission.object)} · ${escape(p.mission.place)}</small>`:''}</span>${icon('arrow')}</button>
       ${p.pending?`<p>${escape(p.pending.attacker)} chiede di eliminare ${escape(p.name)}</p><button class="secondary" data-decision="yes" data-victim="${escape(p.name)}" data-id="${escape(p.pending.id)}">Conferma eliminazione</button><button class="link-button" data-decision="no" data-victim="${escape(p.name)}" data-id="${escape(p.pending.id)}">Rifiuta</button>`:''}</article>`;
  }).join('') || '<p>Aggiungi i nomi prima di invitare gli amici.</p>';
  if(root.innerHTML!==html) root.innerHTML=html;
}
function playerEditor(player) {
  const mission = player.mission;
  const input = (id,label,value) => `<label for="${id}">${label}</label><input id="${id}" type="number" min="0" max="999" required value="${value}">`;
  const targets = state.roster.filter(row=>row.name!==player.name && row.active && row.mission);
  openDialog(`<form id="playerForm"><button type="button" class="link-button" data-action="backAdmin">← Amministratore</button>
    <h2>Modifica partecipante</h2><p>${player.joined?'Nome occupato':'Nome disponibile'}</p>
    <label for="playerName">Nome</label><input id="playerName" maxlength="40" required value="${escape(player.name)}">
    <div class="player-counts"><div>${input('playerDrink','Drink',player.drink)}</div><div>${input('playerShot','Shottini',player.shot)}</div><div>${input('playerScore','Obiettivi',player.score)}</div></div>
    <label><input id="playerEnabled" type="checkbox" style="width:auto" ${player.challenges?'checked':''}> Sfide attive</label>
    ${mission?`<h3>Missione in corso</h3><label for="playerTarget">Bersaglio</label><select id="playerTarget">${targets.map(row=>`<option ${row.name===mission.target?'selected':''}>${escape(row.name)}</option>`).join('')}</select>
      <label for="playerObject">Oggetto</label><input id="playerObject" required value="${escape(mission.object)}">
      <label for="playerPlace">Luogo</label><input id="playerPlace" required value="${escape(mission.place)}">`:''}
    <button class="primary" type="submit">Salva modifiche</button>
    ${player.joined?'<button class="secondary" type="button" id="freeName">Libera nome per un altro telefono</button>':''}
    ${state.round && (player.active || player.joined)?`<button class="secondary" type="button" id="togglePlayer">${player.active?'Elimina dalla partita':'Rimetti in gioco'}</button>`:''}
  </form>`);
  const form=dialog.querySelector('#playerForm');
  form.querySelector('#togglePlayer')?.addEventListener('click',async()=>{
    if (confirm('Modificare lo stato di '+player.name+' e aggiornare le missioni collegate? Nessun punto verrà assegnato automaticamente.') &&
        await refresh('setParticipation',{name:player.name,active:!player.active})) adminPanel();
  });
  const value=id=>form.querySelector('#'+id)?.value;
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const data={name:player.name,newName:value('playerName'),drink:Number(value('playerDrink')),shot:Number(value('playerShot')),score:Number(value('playerScore')),challenges:form.querySelector('#playerEnabled').checked,target:value('playerTarget'),object:value('playerObject'),place:value('playerPlace')};
    data.original = player;
    if (await refresh('editPlayer',data)) adminPanel();
  });
  form.querySelector('#freeName')?.addEventListener('click', async()=>{
    if (confirm('Scollegare il dispositivo di '+player.name+'? I dati e la missione resteranno associati al nome.') && await refresh('releasePlayer',{name:player.name})) adminPanel();
  });
}
function updateScores() {
  updateRoster();
  const rows = dialog.querySelector('#adminScores');
  if (!rows || !state.scores) return;
  const scores = [...state.scores].sort((a,b) => b.count-a.count || a.name.localeCompare(b.name,'it'));
  rows.innerHTML = scores.map(player => `<li><span>${escape(player.name)}</span><b>${player.count}</b></li>`).join('') || '<li>Ancora nessun partecipante</li>';
}
function adminPanel() {
  if (!state?.config) {
    const setup = local && !localStorage.getItem(localPinKey);
    openDialog(`<form id="adminLogin"><h2>Amministratore</h2><label for="pin">${setup?'Crea il PIN dell’anteprima (almeno 4 cifre)':'PIN amministratore'}</label><input id="pin" type="password" inputmode="numeric" required><button class="primary" type="submit">${setup?'Imposta PIN':'Accedi'}</button><button type="button" class="link-button" data-action="close">Chiudi</button></form>`);
    return;
  }
  const c = state.config;
  openDialog(`<div class="admin-heading"><h2>Amministratore</h2><button class="link-button" data-action="close">Chiudi</button></div>
  <div class="card"><h2>Salvataggio</h2>
    <p>${state.persistence==='PostgreSQL'?'PostgreSQL collegato · Dati salvati tra i riavvii.':state.persistence==='Temporaneo'?'Memoria temporanea · I dati si perdono al riavvio.':'Salvataggio locale sul dispositivo o sul PC.'}</p>
  </div>
  <div class="card"><h2>Partecipanti</h2><p id="joinedCount"></p>
  <button class="primary" data-action="roster">Gestisci lista invitati</button><div id="rosterList"></div></div>
  <div class="card"><h2>Eventi</h2><p>Orari italiani · Roma</p>
    ${c.events.map((event,index)=>({event,index})).sort((a,b)=>Date.parse(a.event.time)-Date.parse(b.event.time)).map(({event,index})=>`<button class="edit-event" data-event-index="${index}">${icon(event.icon)}<span><b>${escape(event.title)}</b><small>${eventDay(event.time)} · ${clock(event.time)}</small></span>${icon('arrow')}</button>`).join('') || '<p>Nessun evento in programma.</p>'}
    <button class="primary" data-action="addEvent">+ Aggiungi evento</button>
  </div>
  <div class="card"><h2>Cluedo IRL</h2><p>${state.round?'Il gioco è stato avviato.':'Le missioni saranno estratte all’avvio.'}</p>
  <details class="admin-details"><summary>Obiettivi completati · Solo admin</summary><ul id="adminScores"></ul><p class="muted">Solo eliminazioni confermate nella partita corrente.</p></details>
  ${state.round?'<button class="secondary" data-action="resetCluedo">Riporta il Cluedo in attesa</button>':'<button class="primary" data-action="startCluedo">Avvia Cluedo</button>'}</div>
  <details class="card admin-details"><summary>Configurazione della festa</summary>
  <p>Le impostazioni non azzerano la partita. I nuovi oggetti e luoghi entrano nel prossimo sorteggio.</p>
  ${[['objects','Oggetti'],['places','Luoghi']].map(([key,label])=>`<label for="cfg-${key}">${label} (uno per riga)</label><textarea id="cfg-${key}">${escape(c[key].join('\n'))}</textarea>`).join('')}
  <label for="cfg-countdown">Mezzanotte (ISO con fuso orario)</label><input id="cfg-countdown" value="${escape(c.countdown)}">
  <label for="cfg-interval">Intervallo medio sfide (minuti)</label><input id="cfg-interval" type="number" min="1" value="${c.interval}">
  <button class="primary" data-action="configure">Salva configurazione</button></details>
  <details class="card admin-details"><summary>Sfide automatiche</summary>
  <label for="cfg-challenges">Una sfida per riga. Lascia vuoto per sospenderle.</label>
  <textarea id="cfg-challenges">${escape(c.challenges.join('\n'))}</textarea>
  <button class="primary" data-action="saveChallenges">Salva sfide</button></details>
  <label for="recipient">Sfida manuale</label><select id="recipient">${c.names.filter(n=>!state.available.includes(n)).map(n=>`<option ${n===name?'selected':''}>${escape(n)}</option>`).join('')}</select><label for="message">Messaggio</label><input id="message" value="${escape(c.challenges[0] || '')}"><button class="secondary" data-action="challenge">Invia sfida</button><button class="link-button" data-action="close">Chiudi</button>`);
  updateScores();
}
document.addEventListener('click', async event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.color) { previewColor(button.dataset.color); return; }
  if (button.dataset.tab) { if(state){view=button.dataset.tab; location.hash=view; render();} return; }
  if (button.id==='profile') { profile(); return; }
  if (button.dataset.add) { button.disabled=true; await refresh('add',{kind:button.dataset.add}); clocks(); return; }
  if (button.dataset.undo) { await refresh('undo',{kind:button.dataset.undo}); return; }
  const action = button.dataset.action;
  if (action==='request') {
    button.disabled = true;
    if (!await refresh('request')) button.disabled = false;
  }
  if (action==='accept'||action==='reject') {
    for (const control of button.parentElement.querySelectorAll('button')) control.disabled = true;
    const success = await refresh('resolve',{accept:action==='accept',requestId:button.dataset.requestId});
    if (!success) for (const control of button.parentElement.querySelectorAll('button')) control.disabled = false;
  }
  if (action==='close') { if (name) dialog.close(); else { clearAdmin(); onboarding(); } }
  if (action==='notifications') {
    alarm.armAudio();
    if (local || !window.isSecureContext) {
      toast('Allarmi con app aperta. '+(navigator.vibrate?'Vibrazione richiesta se consentita dal telefono.':'Vibrazione non supportata dal browser.'));
      return;
    }
    if (!('Notification' in window)) { toast('Su iPhone aggiungi Coscodanno alla schermata Home e riaprilo dalla sua icona per attivare le notifiche.'); return; }
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') return toast('Permesso non concesso. Controlla le notifiche di Coscodanno nelle impostazioni del telefono.');
      const delivery = await webPush.synchronize(name, true);
      toast(delivery ? 'Notifiche push e allarmi attivati.' : 'Iscrizione push non riuscita. Riapri l’app dalla Home e riprova.');
    } catch { toast('Iscrizione push non riuscita. Controlla la connessione e riprova.'); }
  }
  if (action==='testAlarm') { alarm.armAudio(); alarm.show({message:'Prova allarme'}); }
  if (action==='saveProfile') {
    const enabled=document.querySelector('#pref').checked;
    theme.save(chosenColor);
    if (await refresh('preference',{enabled})) dialog.close();
  }

  if (action==='admin') {
    adminPanel();
  }
  if (action==='roster') rosterPanel();
  if (action==='saveRoster') {
    const names=dialog.querySelector('#guestList').value.split('\n').map(s=>s.trim()).filter(Boolean);
    const removed=state.names.filter(n=>!names.includes(n));
    if (removed.length && !confirm('Rimuovere dalla festa e cancellare i dati di: '+removed.join(', ')+'?')) return;
    if (await refresh('saveRoster',{names,original:state.names})) adminPanel();
  }
  if (button.dataset.player) {
    const player=state.roster?.find(row=>row.name===button.dataset.player);
    if (player) playerEditor(player);
  }
  if (button.dataset.decision && confirm('Confermi la decisione per '+button.dataset.victim+'?')) {
    await refresh('adminResolve',{name:button.dataset.victim,accept:button.dataset.decision==='yes',requestId:button.dataset.id});
  }
  if (action==='addEvent') editEvent();
  if (button.dataset.eventIndex !== undefined) editEvent(Number(button.dataset.eventIndex));
  if (action==='backAdmin') adminPanel();
  if (action==='startCluedo') {
    button.disabled = true;
    if (await refresh('startCluedo')) {
      if (!name) { adminPanel(); return; }
      if (dialog.open) dialog.close();
      view = 'cluedo';
      location.hash = view;
      render();
    } else button.disabled = false;
  }
  if (action==='resetCluedo' && confirm('Azzerare i punteggi e annullare tutte le missioni?')) {
    if (await refresh('resetCluedo')) adminPanel();
  }
  if (action==='configure') {
    try {
      const config={};
      config.names=state.names;
      for (const key of ['objects','places']) config[key]=document.querySelector('#cfg-'+key).value.split('\n').map(s=>s.trim()).filter(Boolean);
      config.countdown=document.querySelector('#cfg-countdown').value;
      config.interval=Number(document.querySelector('#cfg-interval').value);

      if (await refresh('configure',{config})) dialog.close();
    } catch (error) { toast(error.message); }
  }
  if (action==='saveChallenges') {
    const challenges = dialog.querySelector('#cfg-challenges').value.split('\n').map(line => line.trim()).filter(Boolean);
    if (await refresh('saveChallenges',{challenges})) {
      adminPanel();
      toast(challenges.length ? 'Sfide salvate' : 'Sfide automatiche sospese');
    }
    return;
  }
  if (action==='challenge') {
    if (await refresh('challenge',{name:document.querySelector('#recipient').value,message:document.querySelector('#message').value})) dialog.close();
  }
});
dialog.addEventListener('input', event => {
  if (event.target.id === 'customColor') previewColor(event.target.value);
});
dialog.addEventListener('submit', async event => {
  if (event.target.id === 'adminLogin') {
    event.preventDefault();
    const pin = dialog.querySelector('#pin').value;
    if (local) {
      const current = localStorage.getItem(localPinKey);
      if (!current && !/^[0-9]{4,}$/.test(pin)) return toast('Scegli un PIN di almeno 4 cifre.');
      if (current && current !== pin) return toast('PIN errato.');
      if (!current) localStorage.setItem(localPinKey,pin);
      admin = true;
    }
    adminPin = pin;
    if (await refresh() && state?.config) adminPanel();
    else { adminPin = ''; admin = false; toast('Accesso non riuscito. Controlla il PIN.'); }
    return;
  }
  if (event.target.id !== 'welcomeForm') return;
  event.preventDefault();
  if (joining) return;
  joining = true;
  const button = event.target.querySelector('button[type="submit"]');
  const error = event.target.querySelector('#joinError');
  button.disabled = true;
  error.textContent = '';
  try {
    const enteredName = event.target.querySelector('#joinName').value;
    const next = await api('join', {name: enteredName});
    if (!next.person || !next.name) throw Error('Impossibile trovare il partecipante.');
    name = next.name;
    state = next;
    previous = null;
    roulette = null;
    localStorage.setItem('coscodanno-name', name);
    localStorage.setItem(profileKey, 'true');
    theme.save(chosenColor);
    view = 'home';
    location.hash = view;
    dialog.close();
    checkNotifications();
    render();
    webPush.synchronize(name).catch(() => {});
  } catch (problem) {
    error.textContent = problem.message;
    button.disabled = false;
  } finally { joining = false; }
});
dialog.addEventListener('cancel', event => {
  if (!name || joining) { event.preventDefault(); if (!name && !joining && !dialog.querySelector('#welcomeForm')) { clearAdmin(); onboarding(); } }
});
function clearAdmin() {
  adminPin = ''; admin = false;
  if (state) { delete state.scores; delete state.roster; delete state.config; }
}
dialog.addEventListener('close', () => {
  theme.apply(theme.saved());
  if (adminPin || admin) {
    clearAdmin();
    if (state?.person) render();
  }
  if (!dialog.open) { dialog.replaceChildren(); if (!name) onboarding(); }
});
window.addEventListener('hashchange',()=> { const tab=location.hash.slice(1); if(['home','cluedo','events','drinks'].includes(tab)&&tab!==view){view=tab; if(state)render();} });
window.addEventListener('storage', event => { if(local && event.key === key) refresh(); });
setInterval(clocks, 100);
setInterval(()=>dialog.querySelector('#joinName') ? loadChoices() : refresh(), 2000);
if (!local && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').then(()=>webPush.synchronize(name)).catch(()=>{});
  navigator.serviceWorker.addEventListener('message', event => {
    const item = event.data?.item;
    if (event.data?.type !== 'challenge-push' || !item || item.name !== name || !state?.person) return;
    const marker = 'coscodanno-seen-' + name;
    const seen = new Set(JSON.parse(localStorage.getItem(marker) || '[]'));
    if (seen.has(item.id)) return;
    seen.add(item.id);
    localStorage.setItem(marker, JSON.stringify([...seen].slice(-150)));
    notifyChallenge(item, true);
  });
}
if (name) refresh();
else if (document.querySelector('#welcome').hidden) onboarding();
else window.addEventListener('coscodanno:welcome-complete', onboarding, {once:true});

for (const eventName of ['gesturestart', 'gesturechange', 'touchmove']) {
  document.addEventListener(eventName, event => {
    if (event.touches?.length === 1) return;
    event.preventDefault();
  }, {passive:false});
}
