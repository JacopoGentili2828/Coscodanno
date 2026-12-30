(function () {
  const paths = {
    home:'<path d="M3 11 12 3l9 8v9h-6v-6H9v6H3z"/>',
    target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-14 5h4m3 0h3"/>',
    mic:'<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11v1a7 7 0 0 0 14 0v-1m-7 8v3m-4 0h8"/>',
    drink:'<path d="M3 4h18l-9 10L3 4Zm9 10v7m-5 0h10m-9-13h8"/>',
    shot:'<path d="M6 4h12l-2 16H8L6 4Zm1 7h10"/>',
    firework:'<path d="M12 2v7m0 6v7M2 12h7m6 0h7M5 5l5 5m4 4 5 5m0-14-5 5m-4 4-5 5"/><circle cx="12" cy="12" r="1.5"/>',
    party:'<path d="m3 21 5-15 10 10-15 5Zm5-15 1 11m6-13 1-2m4 5 2-1m-3 5 3 1"/><circle cx="19" cy="4" r="1"/>',
    bell:'<path d="M18 8a6 6 0 0 0-12 0c0 6-3 7-3 9h18c0-2-3-3-3-9m-8 12a2 2 0 0 0 4 0"/>',
    object:'<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 5v8l9 5 9-5V8m-9 5v8"/>',
    pin:'<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
    chevron:'<path d="m6 9 6 6 6-6"/>',
    arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',
    check:'<path d="m5 12 5 5L19 7"/>',
    palette:'<circle cx="12" cy="12" r="9"/><circle cx="8" cy="7" r="1"/><circle cx="15" cy="6.5" r="1"/><circle cx="17.5" cy="12.5" r="1"/><path d="M5 16h6a2 2 0 0 1 0 4"/>'
  };
  window.partyIcon = function (name) {
    return '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (Object.hasOwn(paths, name) ? paths[name] : paths.calendar) + '</svg>';
  };
  for (const element of document.querySelectorAll('[data-icon]')) element.innerHTML = window.partyIcon(element.dataset.icon);
})();
