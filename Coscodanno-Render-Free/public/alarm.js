(function () {
  const dialog = document.querySelector('#alarmDialog');
  const title = document.querySelector('#alarmTitle');
  const description = document.querySelector('#alarmDescription');
  let audio, soundTimer, stopTimer;
  const tones = new Set();
  function armAudio() {
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      if (!audio || audio.state === 'closed') audio = new Audio();
      if (audio.state !== 'running') audio.resume().catch(() => {});
    } catch {}
  }
  function beep(frequency, delay) {
    if (audio?.state !== 'running') return;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    const start = audio.currentTime + delay;
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    oscillator.connect(gain);
    gain.connect(audio.destination);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(.18, start + .025);
    gain.gain.setValueAtTime(.18, start + .13);
    gain.gain.exponentialRampToValueAtTime(.0001, start + .20);
    oscillator.start(start);
    oscillator.stop(start + .22);
    tones.add(oscillator);
    oscillator.onended = () => { tones.delete(oscillator); oscillator.disconnect(); gain.disconnect(); };
  }
  function chime() {
    if (navigator.vibrate && !document.hidden) navigator.vibrate([300, 150, 300, 150, 460]);
    beep(659, 0);
    beep(880, .28);
    beep(659, .56);
  }
  function stop() {
    clearInterval(soundTimer);
    clearTimeout(stopTimer);
    for (const oscillator of tones) {
      try { oscillator.stop(); } catch {}
    }
    tones.clear();
    if (navigator.vibrate) navigator.vibrate(0);
  }
  function show(item) {
    stop();
    title.textContent = item.message;
    description.textContent = item.message === 'Ricordati di bere!'
      ? 'Fai una pausa e bevi un bicchiere d’acqua.'
      : 'Hai ricevuto una sfida personale.';
    if (!dialog.open) dialog.showModal();
    armAudio();
    chime();
    soundTimer = setInterval(chime, 1850);
    stopTimer = setTimeout(stop, 8000);
  }
  document.querySelector('#alarmDismiss').addEventListener('click', () => { stop(); dialog.close(); });
  dialog.addEventListener('close', stop);
  dialog.addEventListener('cancel', stop);
  document.addEventListener('click', armAudio, {capture:true});
  document.addEventListener('keydown', armAudio, {capture:true});
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && audio) armAudio();
  });
  window.partyAlarm = {armAudio, show, stop};
})();
