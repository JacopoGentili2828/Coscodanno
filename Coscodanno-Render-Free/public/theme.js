(function () {
  const storageKey = 'coscodanno-preferred-color';
  const defaultColor = '#ffdc38';
  const palette = [
    ['Giallo', '#ffdc38'], ['Arancione', '#ff9d48'], ['Rosso', '#ff6569'],
    ['Rosa', '#ff84d2'], ['Viola', '#b299ff'], ['Azzurro', '#72c7ff'],
    ['Turchese', '#63efdf'], ['Verde', '#a8ef73'], ['Bianco', '#f5f5f5']
  ];
  function normalize(value) {
    return /^#[0-9a-f]{6}$/i.test(value || '') ? value.toLowerCase() : defaultColor;
  }
  function readable(value) {
    const rgb = normalize(value).slice(1).match(/../g).map(v => parseInt(v, 16));
    const luminance = channels => channels.map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
      .reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
    let result = rgb;
    for (let amount = .05; luminance(result) < .24 && amount <= 1.01; amount += .05) {
      result = rgb.map(v => Math.round(v + (255 - v) * Math.min(amount, 1)));
    }
    return '#' + result.map(v => v.toString(16).padStart(2, '0')).join('');
  }
  function apply(value) {
    document.documentElement.style.setProperty('--accent', readable(value));
  }
  function saved() { return normalize(localStorage.getItem(storageKey)); }
  function save(value) {
    value = normalize(value);
    localStorage.setItem(storageKey, value);
    apply(value);
  }
  window.partyTheme = {palette, normalize, readable, saved, save, apply};
  apply(saved());
})();
