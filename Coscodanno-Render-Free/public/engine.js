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
    const order = shuffle(state.config.names);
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
    const state = { config: clone(config), people: {}, pending: {}, completed: {}, notifications: [], nextChallenge: start + config.interval * 60000, round: null, challengeVersion: 1 };
    for (const name of config.names) {
      state.people[name] = { active: true, drink: [], shot: [], challenges: true, mission: null };
    }
    return state;
  }
  function tick(state, now = Date.now()) {
    const migrated = migrate(state);
    if (now < state.nextChallenge) return migrated;
    state.nextChallenge = now + state.config.interval * 60000 * (0.75 + Math.random() * 0.5);
    const eligible = state.config.names.filter(n => state.people[n].challenges);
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
    const active = Object.values(state.people).filter(p => p.active).length;
    const eliminated = state.round ? Object.values(state.people).filter(p => !p.active && !p.lateJoin).length : 0;
    const incoming = state.pending[name];
    return {
      name: person ? name : null, names: state.config.names, countdown: state.config.countdown, events: state.config.events,
      totals, active, eliminated, person: visiblePerson,
      round: state.round ? { ...state.round, revealed } : null,
      pool: { objects: state.config.objects, places: state.config.places },
      incoming: incoming ? { ...incoming, id: incoming.id || (state.round.id + ':' + incoming.attacker + ':' + incoming.target) } : null,
      outgoing: Object.values(state.pending).find(p => p.attacker === name) || null,
      notifications: state.notifications.filter(n => n.name === name),
      ...(admin ? {
        config: clone(state.config),
        scores: state.config.names.map(player => ({name: player, count: state.completed[player] || 0}))
      } : {})
    };
  }
  function join(state, requestedName) {
    if (typeof requestedName !== 'string') throw Error('Inserisci il tuo nome.');
    const name = requestedName.normalize('NFC').trim().replace(/\s+/g, ' ');
    if (!name || name.length > 40 || /[\u0000-\u001f]/.test(name) || Object.hasOwn(Object.prototype, name)) {
      throw Error('Inserisci un nome valido da 1 a 40 caratteri.');
    }
    const existing = state.config.names.find(n => n.toLocaleLowerCase('it-IT') === name.toLocaleLowerCase('it-IT'));
    if (existing) return existing;
    state.config.names.push(name);
    state.people[name] = { active: !state.round, lateJoin: Boolean(state.round), drink: [], shot: [], challenges: true, mission: null };
    return name;
  }
  function act(state, name, action, data = {}, admin = false, now = Date.now()) {
    migrate(state);
    if (action === 'join') return join(state, data.name);
    const person = Object.hasOwn(state.people, name) ? state.people[name] : null;
    if (['configure','saveEvents','startCluedo','resetCluedo','challenge'].includes(action)) {
      if (!admin) throw Error('Accesso amministratore richiesto.');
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
        if (state.config.names.length < 2) throw Error('Servono almeno due partecipanti per avviare il Cluedo.');
        draw(state);
        state.round = { id: String(now), startedAt: now, revealAt: now + 6500 };
      }
      if (action === 'resetCluedo') prepareCluedo(state);
      if (action === 'challenge') {
        if (!state.people[data.name] || !data.message?.trim()) throw Error('Scegli un destinatario e scrivi un messaggio.');
        if (!state.people[data.name].challenges) throw Error('Il destinatario ha disattivato le sfide.');
        state.notifications.push({
          id: 'challenge:' + now + ':' + Math.random().toString(36).slice(2, 8),
          type: 'challenge', name: data.name, message: data.message.trim(), time: now
        });
        state.notifications = state.notifications.slice(-100);
      }
      if (action === 'configure') {
        const c = data.config;
        c.events = state.config.events;
        if (!c.names || c.names.length < 2 || new Set(c.names).size !== c.names.length || !c.objects?.length || !c.places?.length || !Number.isFinite(Date.parse(c.countdown)) || !Number.isFinite(c.interval) || c.interval < 1 || !Array.isArray(c.events) || c.events.some(e => !e.title || !Number.isFinite(Date.parse(e.time))) || !Array.isArray(c.challenges)) throw Error('Controlla i dati inseriti (almeno due nomi univoci e tutti i campi obbligatori).');
        const next = make(c);
        for (const n of c.names) {
          if (state.people[n]) {
            next.people[n].drink = state.people[n].drink;
            next.people[n].shot = state.people[n].shot;
            next.people[n].challenges = state.people[n].challenges;
          }
        }
        Object.assign(state, next);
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
  const api = { demo, make, tick, snapshot, act };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Coscodanno = api;
})(globalThis);
