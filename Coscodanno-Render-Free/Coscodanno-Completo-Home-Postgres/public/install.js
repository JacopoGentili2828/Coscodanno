(() => {
  const scripts = document.currentScript.dataset.start;
  const standalone = matchMedia('(display-mode: standalone)');
  const installed = () => navigator.standalone === true || standalone.matches;
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(navigator.userAgent);
  if ((!ios && !android) || installed() || location.protocol !== 'https:') {
    // Load in the original order, only after the installation check.
    for (const file of scripts?.split(' ') || []) {
      const script = document.createElement('script');
      script.async = false;
      script.src = file;
      document.body.append(script);
    }
    return;
  }

  const guide = document.createElement('main');
  guide.className = 'install-guide';
  guide.innerHTML = `<header><img src="/icon-180.png" alt="" width="44" height="44"><b>coscodanno.</b></header>
    <h1>Aggiungi l’app alla Home</h1>
    <p>Per partecipare, apri Coscodanno dalla sua icona. Potrai attivare le notifiche delle sfide dopo l’ingresso.</p>
    <div class="guide-platform" role="group" aria-label="Tipo di telefono">
      <button type="button" data-os="ios">iPhone</button>
      <button type="button" data-os="android">Android</button>
    </div>
    <section id="iosSteps">
      <ol>
        <li>Apri questo link in <b>Safari</b>.</li>
        <li>Tocca <b>Condividi</b>, se necessario dal menu <b>…</b>.</li>
        <li>Scegli <b>Aggiungi alla schermata Home</b>, attiva <b>Apri come app web</b> se presente e tocca <b>Aggiungi</b>.</li>
      </ol>
      <details><summary>Non trovi la voce?</summary><p>Scorri in fondo al menu Condividi, tocca Modifica azioni e aggiungi “Aggiungi alla schermata Home”.</p></details>
    </section>
    <section id="androidSteps">
      <ol>
        <li>Apri questo link in <b>Chrome</b>.</li>
        <li>Tocca <b>⋮</b> e scegli <b>Aggiungi a schermata Home</b> oppure <b>Installa e crea scorciatoia</b>.</li>
        <li>Scegli <b>Installa app</b> e conferma con <b>Installa</b>.</li>
      </ol>
      <button type="button" class="primary" id="installNow" hidden>Installa Coscodanno</button>
      <details><summary>Vedi solo “Crea scorciatoia”?</summary><p>Apri il link direttamente in Chrome, fuori da WhatsApp o Instagram. Una scorciatoia che riapre una scheda del browser non basta.</p></details>
    </section>
    <div class="guide-end" role="status"><b>Per entrare</b><p>Torna alla schermata Home del telefono e tocca l’icona di Coscodanno.</p></div>`;
  document.body.replaceChildren(guide);
  const install = guide.querySelector('#installNow');
  function choose(platform) {
    for (const button of guide.querySelectorAll('[data-os]')) {
      button.setAttribute('aria-pressed',String(button.dataset.os===platform));
    }
    guide.querySelector('#iosSteps').hidden = platform !== 'ios';
    guide.querySelector('#androidSteps').hidden = platform !== 'android';
  }
  for (const button of guide.querySelectorAll('[data-os]')) {
    button.addEventListener('click',()=>choose(button.dataset.os));
  }
  choose(ios?'ios':'android');
  let prompt;
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    prompt = event;
    install.hidden = false;
  });
  install.addEventListener('click',async()=>{
    if (!prompt) return;
    const request = prompt;
    prompt = null;
    install.hidden = true;
    try { await request.prompt(); } catch { choose('android'); }
  });
  window.addEventListener('appinstalled',()=> {
    install.hidden = true;
    guide.querySelector('.guide-end b').textContent = 'Installazione avviata';
  });
  standalone.addEventListener?.('change',()=>{ if (installed()) location.reload(); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(()=>{});
})();
