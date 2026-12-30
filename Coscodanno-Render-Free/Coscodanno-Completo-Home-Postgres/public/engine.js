(function (root) {
  const demo = {
    names: ['Andrea', 'Giulia', 'Marco', 'Sofia', 'Luca', 'Martina', 'Davide', 'Chiara'],
    objects: ['Cucchiaio', 'Palloncino', 'Tovagliolo', 'Cappellino', 'Cartoncino'],
    places: ['Cucina', 'Salotto', 'Ingresso', 'Terrazza', 'Sala karaoke'],
    countdown: '2027-01-01T00:00:00+01:00',
    events: [
      { title: 'Inizio festa', time: '2026-12-31T21:00:00+01:00', icon: 'party', description: 'Si dà il via al Coscodanno.' },
      { title: 'Apertura karaoke', time: '2026-12-31T22:30:00+01:00', icon: 'mic', description: 'Microfoni accesi!' },
      { title: 'Mezzanotte', time: '2027-01-01T00:00:00+01:00', icon: 'firework', description: 'Buon anno a tutti!' },
      { title: 'Fuochi d’artificio', time: '2027-01-01T00:15:00+01:00', icon: 'firework', description: 'Evento della serata.' }
    ],
    challenges: ['Ricordati di bere!'],
    interval: 35
  };
  const clone = value => JSON.parse(JSON.stringify(value));
  const random = list => list[Math.floor(Math.random() * list.length)];
  function shuffle(list) {
    const result = [...list];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }
  function draw(state) {
    const order = shuffle(registered(state));
    for (const n of state.config.names) {
      state.people[n].active = false;
      state.people[n].lateJoin = true;
      state.people[n].mission = null;
    }
    state.completed = {};
    state.pending = {};
    for (let i = 0; i < order.length; i++) {
      const name = order[i];
      state.people[name].active = true;
      state.people[name].lateJoin = false;
      state.people[name].mission = {
        target: order[(i + 1) % order.length],
        object: random(state.config.objects),
        place: random(state.config.places)
      };
    }
  }
  function prepareCluedo(state) {
    state.completed = {};
    state.round = null;
    state.pending = {};
    state.notifications = state.notifications.filter(item => !String(item.id).startsWith('cluedo:'));
    for (const person of Object.values(state.people)) {
      person.active = true;
      person.lateJoin = false;
      person.mission = null;
    }
  }
  function migrate(state) {
    let changed = false;
    if (!state.claims) {
      state.claims = {};
      changed = true;
    }
    if (!state.completed) {
      state.completed = {};
      changed = true;
    }
    if (!Object.hasOwn(state, 'round')) {
      prepareCluedo(state);
      changed = true;
    }
    if (!state.challengeVersion) {
      state.config.challenges = [...demo.challenges];
      state.notifications = state.notifications.filter(item => String(item.id).startsWith('cluedo:'));
      state.challengeVersion = 1;
      changed = true;
    }
    return changed;
  }
  function make(config = demo) {
    const firstEvent = Math.min(...config.events.map(event => Date.parse(event.time)));
    const start = Number.isFinite(firstEvent) ? Math.max(Date.now(), firstEvent) : Date.now();
    const state = { config: clone(config), people: {}, claims: {}, pending: {}, completed: {}, notifications: [], nextChallenge: start + config.interval * 60000, round: null, challengeVersion: 1 };
    for (const name of config.names) {
      state.people[name] = { active: true, drink: [], shot: [], challenges: true, mission: null };
    }
    return state;
  }
  function tick(state, now = Date.now()) {
    const migrated = migrate(state);
    if (now < state.nextChallenge) return migrated;
    state.nextChallenge = now + state.config.interval * 60000 * (0.75 + Math.random() * 0.5);
    const eligible = registered(state).filter(n => state.people[n].challenges);
    if (eligible.length && state.config.challenges.length) {
      state.notifications.push({ id: 'challenge:' + now, type: 'challenge', name: random(eligible), message: random(state.config.challenges), time: now });
      state.notifications = state.notifications.slice(-100);
    }
    return true;
  }
  function snapshot(state, name, admin = false, now = Date.now()) {
    migrate(state);
    const person = Object.hasOwn(state.people, name) ? state.people[name] : null;
    const revealed = Boolean(state.round && now >= state.round.revealAt);
    const visiblePerson = person ? clone(person) : null;
    if (visiblePerson && !revealed) visiblePerson.mission = null;
    const totals = { drink: 0, shot: 0 };
    for (const player of Object.values(state.people)) {
      totals.drink += player.drink.length;
      totals.shot += player.shot.length;
    }
    const active = (state.round ? Object.keys(state.people) : registered(state)).filter(n => state.people[n].active).length;
    const eliminated = state.round ? Object.values(state.people).filter(p => !p.active && !p.lateJoin).length : 0;
    const incoming = state.pending[name];
    return {
      name: person ? name : null, names: state.config.names, countdown: state.config.countdown, events: state.config.events,
      available: state.config.names.filter(n => !state.claims[n]),
      totals, active, eliminated, person: visiblePerson,
      round: state.round ? { ...state.round, revealed } : null,
      pool: { objects: state.config.objects, places: state.config.places },
      incoming: incoming ? { ...incoming, id: incoming.id || (state.round.id + ':' + incoming.attacker + ':' + incoming.target) } : null,
      outgoing: Object.values(state.pending).find(p => p.attacker === name) || null,
      notifications: state.notifications.filter(n => n.name === name),
      ...(admin ? {
        config: clone(state.config),
        roster: state.config.names.map(n => ({
          name:n, joined:Boolean(state.claims[n]), active:state.people[n].active,
          lateJoin:Boolean(state.people[n].lateJoin), mission:clone(state.people[n].mission),
          drink:state.people[n].drink.length, shot:state.people[n].shot.length,
          challenges:state.people[n].challenges, score:state.completed[n] || 0,
          pending:state.pending[n] || null
        })),
        scores: state.config.names.map(player => ({name: player, count: state.completed[player] || 0}))
      } : {})
    };
  }
  function registered(state) {
    return state.config.names.filter(n => state.claims[n]);
  }
  function checkedName(requestedName) {
    if (typeof requestedName !== 'string') throw Error('Inserisci il tuo nome.');
    const name = requestedName.normalize('NFC').trim().replace(/\s+/g, ' ');
    if (!name || name.length > 40 || /[\u0000-\u001f]/.test(name) || Object.hasOwn(Object.prototype, name)) {
      throw Error('Inserisci un nome valido da 1 a 40 caratteri.');
    }
    return name;
  }
  function owner(state, token) {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return '';
    return state.config.names.find(n => state.claims?.[n] === token) || '';
  }
  function session(state, token, action, data = {}, admin = false, now = Date.now()) {
    migrate(state);
    let player = owner(state,token);
    if (action === 'join') {
      if (!/^[a-f0-9]{64}$/.test(String(token)) || typeof token !== 'string') throw Error('Dispositivo non riconosciuto.');
      const selected = checkedName(data.name);
      if (!state.config.names.includes(selected)) throw Error('Scegli un nome presente nella lista.');
      if (state.claims[selected] && selected !== player) throw Error('Nome già scelto. Selezionane un altro.');
      if (player && player !== selected) throw Error('Chiedi all’organizzatore di liberare il tuo profilo prima di cambiarlo.');
      state.claims[selected] = token;
      player = selected;
    } else if (action) {
      act(state, player, action, data, admin, now);
      player = owner(state,token);
    }
    return snapshot(state, player, admin, now);
  }
  function saveRoster(state, requested) {
    if (!Array.isArray(requested)) throw Error('Inserisci la lista dei partecipanti.');
    const names = requested.map(checkedName);
    if (new Set(names.map(n=>n.toLocaleLowerCase('it-IT'))).size !== names.length) throw Error('Usa nomi distinti, anche per gli omonimi.');
    const removed = state.config.names.filter(n=>!names.includes(n));
    if (state.round && removed.some(n=>!state.people[n].lateJoin)) throw Error('Prima di rimuovere un giocatore della partita, azzera il Cluedo.');
    for (const n of removed) {
      delete state.people[n];
      delete state.completed[n];
      delete state.claims[n];
    }
    state.notifications = state.notifications.filter(item=>!removed.includes(item.name));
    for (const n of names) {
      if (!Object.hasOwn(state.people,n)) state.people[n] = {
        active:!state.round, lateJoin:Boolean(state.round), drink:[], shot:[], challenges:true, mission:null
      };
    }
    state.config.names = names;
  }
  function setParticipation(state,n,enabled) {
    if (!state.round || !state.config.names.includes(n)) throw Error('Partita non disponibile.');
    const person = state.people[n];
    if (typeof enabled !== 'boolean' || person.active===enabled) throw Error('Stato del giocatore già cambiato.');
    if (Object.keys(state.pending).length) throw Error('Prima risolvi le richieste di eliminazione.');
    const others = Object.entries(state.people).filter(([id,p])=>id!==n && p.active);
    if (!others.length) throw Error('Deve restare almeno un giocatore.');
    if (enabled) {
      if (!state.claims[n]) throw Error('Il giocatore deve prima entrare.');
      const [anchor,other] = others[0];
      person.mission = {target:other.mission?.target || anchor, object:random(state.config.objects), place:random(state.config.places)};
      if (other.mission) other.mission.target = n;
      else other.mission = {target:n,object:random(state.config.objects),place:random(state.config.places)};
    } else {
      const before = others.find(([,p])=>p.mission?.target===n);
      if (!before || !person.mission) throw Error('Missione non disponibile.');
      before[1].mission = others.length===1 ? null : clone(person.mission);
      person.mission = null;
    }
    person.active = enabled;
    person.lateJoin = false;
  }
  function editPlayer(state, data, now) {
    const n = data.name;
    if (!state.config.names.includes(n)) throw Error('Partecipante non trovato.');
    const person = state.people[n];
    const updated = checkedName(data.newName);
    if (state.config.names.some(p=>p!==n && p.toLocaleLowerCase('it-IT')===updated.toLocaleLowerCase('it-IT'))) throw Error('Nome già presente.');
    for (const key of ['drink','shot','score']) {
      if (!Number.isSafeInteger(data[key]) || data[key]<0 || data[key]>999) throw Error('Valori ammessi da 0 a 999.');
    }
    const mission = person.mission;
    if (mission && (!data.object?.trim() || !data.place?.trim())) throw Error('Completa oggetto e luogo.');
    if (mission && data.target !== mission.target) {
      if (Object.keys(state.pending).length) throw Error('Prima risolvi le richieste di eliminazione.');
      // Move the selected target immediately after this player in the same ring.
      const target = state.people[data.target];
      const before = Object.values(state.people).find(p=>p.mission?.target===data.target);
      if (!before || !target?.mission || data.target===n) throw Error('Bersaglio non valido.');
      before.mission.target = target.mission.target;
      target.mission.target = mission.target;
      mission.target = data.target;
    }
    if (mission) { mission.object = data.object.trim(); mission.place = data.place.trim(); }
    for (const kind of ['drink','shot']) {
      const list = person[kind];
      if (data[kind]<list.length) list.length = data[kind];
      else while (list.length<data[kind]) list.push(now);
    }
    state.completed[n] = data.score;
    person.challenges = Boolean(data.challenges);
    if (updated !== n) {
      state.config.names = state.config.names.map(p=>p===n?updated:p);
      for (const map of [state.people,state.claims,state.completed,state.pending]) {
        if (Object.hasOwn(map,n)) { map[updated] = map[n]; delete map[n]; }
      }
      for (const p of Object.values(state.people)) if (p.mission?.target===n) p.mission.target=updated;
      for (const request of Object.values(state.pending)) {
        if (request.attacker===n) request.attacker=updated;
        if (request.target===n) request.target=updated;
      }
      for (const item of state.notifications) if (item.name===n) item.name=updated;
    }
  }
  function act(state, name, action, data = {}, admin = false, now = Date.now()) {
    migrate(state);
    if (action === 'join') throw Error('Entra dalla lista dei partecipanti.');
    const person = Object.hasOwn(state.people, name) ? state.people[name] : null;
    if (['saveChallenges','configure','saveEvents','startCluedo','resetCluedo','challenge','saveRoster','editPlayer','releasePlayer','adminResolve','setParticipation'].includes(action)) {
      if (!admin) throw Error('Accesso amministratore richiesto.');
      if (action === 'setParticipation') setParticipation(state,data.name,data.active);
      if (action === 'saveRoster') {
        if (data.original && JSON.stringify(data.original)!==JSON.stringify(state.config.names)) throw Error('Lista cambiata. Riapri gli invitati.');
        saveRoster(state,data.names);
      }
      if (action === 'editPlayer') {
        const current = snapshot(state,name,true,now).roster.find(row=>row.name===data.name);
        if (data.original && JSON.stringify(data.original)!==JSON.stringify(current)) throw Error('I dati del partecipante sono cambiati. Riapri la scheda.');
        editPlayer(state,data,now);
      }
      if (action === 'releasePlayer') {
        if (!state.config.names.includes(data.name)) throw Error('Nome non trovato.');
        delete state.claims[data.name];
        state.notifications = state.notifications.filter(item=>item.name!==data.name);
      }
      if (action === 'adminResolve') act(state,data.name,'resolve',data,false,now);
      if (action === 'saveEvents') {
        if (JSON.stringify(data.original) !== JSON.stringify(state.config.events)) {
          throw Error('Il programma è cambiato. Riapri gli eventi per vedere le modifiche.');
        }
        if (!Array.isArray(data.events) || data.events.some(event =>
          typeof event?.title !== 'string' || !event.title.trim() ||
          typeof event.time !== 'string' || !Number.isFinite(Date.parse(event.time)) ||
          (event.description != null && typeof event.description !== 'string')
        )) throw Error('Controlla titolo, data e ora degli eventi.');
        const first = events => Math.min(...events.map(event => Date.parse(event.time)));
        const start = first(data.events);
        if (start !== first(state.config.events) && (start > now || first(state.config.events) > now)) {
          state.nextChallenge = (Number.isFinite(start) ? Math.max(now, start) : now) + state.config.interval * 60000;
        }
        state.config.events = clone(data.events).sort((a,b) => Date.parse(a.time) - Date.parse(b.time));
      }
      if (action === 'startCluedo') {
        if (state.round) throw Error('Il Cluedo è già stato avviato.');
        if (registered(state).length < 2) throw Error('Servono almeno due partecipanti entrati per avviare il Cluedo.');
        draw(state);
        state.round = { id: String(now), startedAt: now, revealAt: now + 6500 };
      }
      if (action === 'resetCluedo') prepareCluedo(state);
      if (action === 'challenge') {
        if (!state.claims[data.name] || !data.message?.trim()) throw Error('Scegli un partecipante entrato e scrivi un messaggio.');
        if (!state.people[data.name].challenges) throw Error('Il destinatario ha disattivato le sfide.');
        state.notifications.push({
          id: 'challenge:' + now + ':' + Math.random().toString(36).slice(2, 8),
          type: 'challenge', name: data.name, message: data.message.trim(), time: now
        });
        state.notifications = state.notifications.slice(-100);
      }
      if (action === 'saveChallenges') {
        if (!Array.isArray(data.challenges) || data.challenges.some(line => typeof line !== 'string')) throw Error('Controlla le sfide.');
        state.config.challenges = data.challenges.map(line => line.trim()).filter(Boolean);
      }
      if (action === 'configure') {
        const c = data.config;
        c.events = state.config.events;
        c.challenges = state.config.challenges;
        if (!Array.isArray(c.names) || !c.objects?.length || !c.places?.length || !Number.isFinite(Date.parse(c.countdown)) || !Number.isFinite(c.interval) || c.interval < 1 || !Array.isArray(c.challenges)) throw Error('Controlla i dati inseriti e tutti i campi obbligatori.');
        saveRoster(state,c.names);
        if (state.config.interval !== c.interval) state.nextChallenge = now + c.interval*60000;
        state.config = clone(c);
      }
      return;
    }
    if (!person) throw Error('Seleziona un partecipante.');
    if ((action === 'request' || action === 'resolve') && (!state.round || now < state.round.revealAt)) {
      throw Error('Attendi l’inizio del Cluedo.');
    }
    if (action === 'add' || action === 'undo') {
      const kind = data.kind;
      if (kind !== 'drink' && kind !== 'shot') throw Error('Tipo non valido.');
      const list = person[kind];
      if (action === 'undo') { list.pop(); return; }
      const delay = kind === 'drink' ? 60000 : 20000;
      if (now - (list[list.length - 1] || 0) < delay) throw Error('Attendi prima di registrare di nuovo.');
      list.push(now);
    } else if (action === 'request') {
      if (!person.active || !person.mission || state.pending[person.mission.target] || !state.people[person.mission.target]?.active || person.mission.target === name) throw Error('Eliminazione non disponibile.');
      state.round.requestSequence = (state.round.requestSequence || 0) + 1;
      state.pending[person.mission.target] = {
        id: state.round.id + ':' + state.round.requestSequence,
        attacker: name,
        target: person.mission.target
      };
    } else if (action === 'resolve') {
      const pending = state.pending[name];
      if (!pending) throw Error('Nessuna eliminazione in attesa.');
      const requestId = pending.id || (state.round.id + ':' + pending.attacker + ':' + pending.target);
      if (data.requestId !== undefined && data.requestId !== requestId) throw Error('La richiesta è cambiata. Controlla prima di confermare.');
      if (typeof data.accept !== 'boolean') throw Error('Scegli se confermare o rifiutare l’eliminazione.');
      const attacker = state.people[pending.attacker];
      if (data.accept) {
        if (!person.active || !attacker?.active || attacker.mission?.target !== name || !person.mission) throw Error('L’eliminazione non è più disponibile.');
        person.active = false;
        state.completed[pending.attacker] = (state.completed[pending.attacker] || 0) + 1;
        attacker.mission = person.mission.target === pending.attacker ? null : clone(person.mission);
        person.mission = null;
        for (const [target, request] of Object.entries(state.pending)) {
          if (request.attacker === name) delete state.pending[target];
        }
      }
      delete state.pending[name];
      state.notifications.push({
        id: 'cluedo:' + requestId,
        name: pending.attacker,
        message: data.accept
          ? name + ' ha confermato l’eliminazione.' + (attacker.mission ? ' Hai ereditato la sua missione. Apri Cluedo.' : ' Hai vinto il Cluedo!')
          : name + ' ha rifiutato la richiesta di eliminazione.',
        time: now
      });
      state.notifications = state.notifications.slice(-100);
    } else if (action === 'preference') {
      person.challenges = Boolean(data.enabled);
    } else {
      throw Error('Azione sconosciuta.');
    }
  }
  const api = { demo, make, tick, snapshot, act, session, owner };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Coscodanno = api;
})(globalThis);
