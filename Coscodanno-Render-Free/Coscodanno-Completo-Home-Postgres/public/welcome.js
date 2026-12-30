(function () {
  const overlay = document.querySelector('#welcome');
  // Keep the intro to the first visit, even if Safari reloads the document.
  try {
    if (localStorage.getItem('coscodanno-intro-seen') || localStorage.getItem('coscodanno-profile-v2')) return;
    localStorage.setItem('coscodanno-intro-seen', '1');
  } catch {
    if (location.hash) return;
  }
  const canvas = document.querySelector('#fireworks');
  const context = canvas.getContext('2d');
  if (!context || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const duration = 3400;
  const bursts = [
    { time: 160, x: .23, y: .29 },
    { time: 600, x: .78, y: .33 },
    { time: 1050, x: .48, y: .17 },
    { time: 1550, x: .20, y: .64 },
    { time: 1750, x: .83, y: .63 },
    { time: 2200, x: .52, y: .74 }
  ];
  const particles = [];
  let width, height, frame, lastTime, nextBurst = 0;
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ffdc38';
  const colors = [accent, accent, '#fff1aa', '#fff9df'];
  function resize() {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    width = overlay.clientWidth;
    height = overlay.clientHeight;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
  }
  function burst(x, y) {
    const scale = Math.max(.65, Math.min(1.3, width / 500));
    for (let i = 0; i < 72; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (1.25 + Math.random() * 4.1) * scale;
      particles.push({
        x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        life: 0, max: 35 + Math.random() * 43,
        color: colors[Math.floor(Math.random() * colors.length)],
        size: .7 + Math.random() * 1.4
      });
    }
  }
  function stop() {
    cancelAnimationFrame(frame);
    overlay.hidden = true;
    window.removeEventListener('resize', resize);
    window.dispatchEvent(new Event('coscodanno:welcome-complete'));
  }
  function animate(now) {
    if (lastTime === undefined) lastTime = now;
    const elapsed = now - start;
    const step = Math.min(2, (now - lastTime) / 16.67);
    lastTime = now;
    context.fillStyle = 'rgba(0,0,0,.19)';
    context.fillRect(0, 0, width, height);
    while (nextBurst < bursts.length && elapsed >= bursts[nextBurst].time) {
      const item = bursts[nextBurst++];
      burst(item.x * width, item.y * height);
    }
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += step;
      if (p.life >= p.max) { particles.splice(i, 1); continue; }
      const oldX = p.x, oldY = p.y;
      p.vx *= Math.pow(.982, step);
      p.vy = p.vy * Math.pow(.982, step) + .043 * step;
      p.x += p.vx * step; p.y += p.vy * step;
      context.globalAlpha = Math.pow(1 - p.life / p.max, .6) * .9;
      context.strokeStyle = p.color;
      context.lineWidth = p.size;
      context.beginPath();
      context.moveTo(oldX, oldY);
      context.lineTo(p.x, p.y);
      context.stroke();
    }
    context.globalAlpha = 1;
    if (elapsed < duration) frame = requestAnimationFrame(animate);
    else stop();
  }
  overlay.hidden = false;
  resize();
  window.addEventListener('resize', resize);
  document.querySelector('#skipWelcome').addEventListener('click', stop, {once:true});
  const start = performance.now();
  frame = requestAnimationFrame(animate);
})();
