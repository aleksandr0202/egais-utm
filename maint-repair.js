/* ЕГАИС Cloud — окно «Ведутся технические работы»: мультяшные коты-ремонтники.
   Версия 2 — надёжная подмена: отдельный скрипт, подключается из last-order.js
   как maint-repair.js?v=2 (сброс кэша). Заменяет SVG внутри .maint-art при
   загрузке и при каждом открытии модалки, ставит маркер <html data-maint-repair="2">. */
(function () {
  'use strict';

  var VER = '2';
  var STYLE_ID = 'maintRepairStyle';
  var SVG_ID = 'maintRepairSvg';

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function injectStyles() {
    var css = [
      '#maintModal .mr-scene{width:100%;height:auto;display:block;border-radius:14px;border:1px solid #c9dcef;box-shadow:0 2px 6px rgba(16,42,76,.10),0 10px 24px rgba(16,42,76,.14)}',
      '@keyframes mrSway{0%,100%{transform:rotate(-2.2deg)}50%{transform:rotate(2.2deg)}}',
      '@keyframes mrSwaySlow{0%,100%{transform:translateY(0)}50%{transform:translateY(-2.5px)}}',
      '@keyframes mrSmoke{0%{opacity:.9;transform:translate(0,0) scale(.6)}100%{opacity:0;transform:translate(6px,-26px) scale(1.6)}}',
      '@keyframes mrSpark{0%,60%,100%{opacity:0;transform:scale(.4)}70%{opacity:1;transform:scale(1.15)}80%{opacity:.7;transform:scale(.9)}90%{opacity:.3;transform:scale(1)}}',
      '@keyframes mrBlink{0%,100%{opacity:1}50%{opacity:.25}}',
      '@keyframes mrSweat{0%{opacity:0;transform:translateY(0)}30%{opacity:1}100%{opacity:0;transform:translateY(14px)}}',
      '@keyframes mrSwing{0%,100%{transform:rotate(-6deg)}50%{transform:rotate(6deg)}}',
      '.mr-sway{transform-origin:center bottom;animation:mrSway 2.6s ease-in-out infinite}',
      '.mr-sway-2{animation-duration:3.1s;animation-delay:.35s}',
      '.mr-sway-3{animation-duration:2.2s;animation-delay:.7s}',
      '.mr-bob{animation:mrSwaySlow 2.4s ease-in-out infinite}',
      '.mr-bob-2{animation-delay:.5s}',
      '.mr-smoke circle{animation:mrSmoke 2.2s ease-out infinite}',
      '.mr-smoke circle:nth-child(2){animation-delay:.7s}',
      '.mr-smoke circle:nth-child(3){animation-delay:1.4s}',
      '.mr-spark{transform-origin:center;animation:mrSpark 1.8s linear infinite}',
      '.mr-spark-2{animation-delay:.5s}',
      '.mr-spark-3{animation-delay:1s}',
      '.mr-blink{animation:mrBlink 1.1s ease-in-out infinite}',
      '.mr-blink-2{animation-delay:.4s}',
      '.mr-blink-3{animation-delay:.8s}',
      '.mr-sweat{animation:mrSweat 2.6s ease-out infinite}',
      '.mr-sweat-2{animation-delay:.9s}',
      '.mr-tool{transform-origin:72% 88%;animation:mrSwing 1.9s ease-in-out infinite}',
      '@media (prefers-reduced-motion: reduce){.mr-sway,.mr-bob,.mr-smoke circle,.mr-spark,.mr-blink,.mr-sweat,.mr-tool{animation:none}}'
    ].join('\n');

    var old = document.getElementById(STYLE_ID);
    if (old && old.textContent !== css) { old.textContent = css; return; }
    if (old) return;

    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = css;
    document.head.appendChild(st);
  }

  function svgScene() {
    return '' +
'<svg id="' + SVG_ID + '" class="mr-scene" viewBox="0 0 340 210" fill="none" role="img" aria-label="Коты-ремонтники чинят сервер">' +
  '<defs>' +
    '<linearGradient id="mrBg" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#eaf3fd"/><stop offset="1" stop-color="#d9e8f7"/>' +
    '</linearGradient>' +
    '<linearGradient id="mrVest" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#ffb347"/><stop offset="1" stop-color="#f28c1a"/>' +
    '</linearGradient>' +
    '<linearGradient id="mrSrv" x1="0" y1="0" x2="1" y2="0">' +
      '<stop offset="0" stop-color="#3f78b8"/><stop offset="1" stop-color="#234c7c"/>' +
    '</linearGradient>' +
  '</defs>' +

  /* фон и пол */
  '<rect x="0" y="0" width="340" height="210" rx="14" fill="url(#mrBg)"/>' +
  '<rect x="0" y="176" width="340" height="34" fill="#c9dcef"/>' +
  '<rect x="0" y="176" width="340" height="4" fill="#b7cfe6"/>' +

  /* сервер */
  '<g class="mr-bob">' +
    '<rect x="18" y="44" width="66" height="132" rx="10" fill="url(#mrSrv)"/>' +
    '<rect x="26" y="54" width="50" height="22" rx="5" fill="#4d86c4"/>' +
    '<rect x="26" y="82" width="50" height="22" rx="5" fill="#4d86c4"/>' +
    '<rect x="26" y="110" width="50" height="22" rx="5" fill="#4d86c4"/>' +
    '<circle class="mr-blink" cx="33" cy="65" r="3" fill="#7fe3a1"/>' +
    '<circle class="mr-blink mr-blink-2" cx="33" cy="93" r="3" fill="#f2a20c"/>' +
    '<circle class="mr-blink mr-blink-3" cx="33" cy="121" r="3" fill="#7fe3a1"/>' +
    '<path d="M44 65h24M44 93h24M44 121h24" stroke="#a9c9ee" stroke-width="2.4" stroke-linecap="round"/>' +
    '<rect x="26" y="142" width="50" height="18" rx="4" fill="#17365a"/>' +
    '<path d="M33 151h10M48 151h20" stroke="#6fd39a" stroke-width="2" stroke-linecap="round"/>' +
  '</g>' +
  /* табличка «РЕМОНТ» */
  '<g transform="rotate(-3 50 36)">' +
    '<rect x="20" y="24" width="62" height="20" rx="4" fill="#ffd84d" stroke="#c99a00" stroke-width="1.4"/>' +
    '<text x="51" y="38" font-size="10" font-weight="700" text-anchor="middle" fill="#5a4200" font-family="Arial, sans-serif">РЕМОНТ</text>' +
  '</g>' +

  /* облачко-реплика */
  '<g class="mr-bob mr-bob-2">' +
    '<path d="M112 22c0-8 7-13 15-13 5-6 15-7 22-2 8-4 17 1 18 9 6 1 10 5 10 10 0 6-6 10-13 10h-41c-7 0-11-5-11-14z" fill="#ffffff" stroke="#bcd3e8" stroke-width="1.6"/>' +
    '<text x="145" y="31" font-size="9" text-anchor="middle" fill="#2b4a6b" font-family="Arial, sans-serif">Кто выдернул вилку?!</text>' +
  '</g>' +

  /* КОТ 1 — с паяльником */
  '<g class="mr-sway">' +
    '<ellipse cx="124" cy="180" rx="30" ry="7" fill="#b7cfe6"/>' +
    '<ellipse cx="124" cy="150" rx="22" ry="27" fill="#ef9d4d"/>' +
    '<path d="M104 138c4-14 12-20 20-20s16 6 20 20l-5 30h-30l-5-30z" fill="url(#mrVest)"/>' +
    '<rect x="101" y="150" width="46" height="6" rx="3" fill="#f7f7f7" opacity=".85"/>' +
    '<circle cx="124" cy="116" r="18" fill="#f5b26b"/>' +
    '<path d="M106 110l-2-16 14 8zM142 110l2-16-14 8z" fill="#f5b26b"/>' +
    '<path d="M108 108l-1-11 10 6zM140 108l1-11-10 6z" fill="#f7c9a1"/>' +
    '<circle cx="117" cy="114" r="2.4" fill="#22303e"/>' +
    '<circle cx="131" cy="114" r="2.4" fill="#22303e"/>' +
    '<circle cx="117.8" cy="113" r=".8" fill="#fff"/>' +
    '<circle cx="131.8" cy="113" r=".8" fill="#fff"/>' +
    '<path d="M121 121l3 2.6 3-2.6" stroke="#7a4a1e" stroke-width="1.6" stroke-linecap="round" fill="none"/>' +
    '<path d="M124 124v3M124 127c-2 3-5 3-7 2M124 127c2 3 5 3 7 2" stroke="#7a4a1e" stroke-width="1.2" stroke-linecap="round" fill="none"/>' +
    '<path d="M108 122h10M108 126h9M140 122h-10M140 126h-9" stroke="#ffffff" stroke-width="1.2" stroke-linecap="round" opacity=".9"/>' +
    /* рука с паяльником */
    '<g class="mr-tool">' +
      '<rect x="142" y="136" width="44" height="7" rx="3.5" fill="#5b6b7c" transform="rotate(-24 142 136)"/>' +
      '<path d="M182 122l10-4 2 5-10 4z" fill="#c8d2dc"/>' +
      '<circle cx="196" cy="118" r="3.4" fill="#ff8a3d"/>' +
    '</g>' +
    '<g class="mr-smoke">' +
      '<circle cx="200" cy="112" r="4" fill="#ffffff" opacity=".9"/>' +
      '<circle cx="204" cy="104" r="3" fill="#ffffff" opacity=".8"/>' +
      '<circle cx="209" cy="96" r="2.2" fill="#ffffff" opacity=".7"/>' +
    '</g>' +
    '<g class="mr-sweat"><path d="M148 100c2-4 4-6 4-8 0 2 2 4 4 8 0 3-2 5-4 5s-4-2-4-5z" fill="#6fc3ff"/></g>' +
  '</g>' +

  /* КОТ 2 — запутался в проводах */
  '<g class="mr-sway mr-sway-2">' +
    '<ellipse cx="196" cy="180" rx="30" ry="7" fill="#b7cfe6"/>' +
    '<ellipse cx="196" cy="152" rx="22" ry="26" fill="#9aa7b8"/>' +
    '<path d="M176 140c4-14 12-20 20-20s16 6 20 20l-5 28h-30l-5-28z" fill="url(#mrVest)"/>' +
    '<rect x="173" y="152" width="46" height="6" rx="3" fill="#f7f7f7" opacity=".85"/>' +
    '<circle cx="196" cy="118" r="18" fill="#b6c2d1"/>' +
    '<path d="M178 112l-2-16 14 8zM214 112l2-16-14 8z" fill="#b6c2d1"/>' +
    '<path d="M180 110l-1-10 10 5zM212 110l1-10-10 5z" fill="#d8a9a9"/>' +
    '<circle cx="189" cy="116" r="2.6" fill="#22303e"/>' +
    '<circle cx="203" cy="116" r="2.6" fill="#22303e"/>' +
    '<circle cx="189.9" cy="115" r=".8" fill="#fff"/>' +
    '<circle cx="203.9" cy="115" r=".8" fill="#fff"/>' +
    '<path d="M193 124c2 2 4 2 6 0" stroke="#5a6b7d" stroke-width="1.6" stroke-linecap="round" fill="none"/>' +
    '<path d="M180 124h10M180 128h9M212 124h-10M212 128h-9" stroke="#ffffff" stroke-width="1.2" stroke-linecap="round" opacity=".9"/>' +
    /* провода-петли */
    '<path d="M170 128c-14 4-20 16-12 24 6 6 16 4 18-4M222 130c14 2 22 14 16 22-5 7-15 6-18-2" stroke="#e2574c" stroke-width="3.2" stroke-linecap="round" fill="none"/>' +
    '<path d="M168 150c-10 10-2 22 10 20M226 150c10 10 2 22-10 20" stroke="#3f7fd0" stroke-width="3.2" stroke-linecap="round" fill="none"/>' +
    '<path class="mr-spark" d="M180 168l4 6-5 1 5 8" stroke="#ffd84d" stroke-width="2.4" stroke-linecap="round" fill="none"/>' +
    '<g class="mr-sweat"><path d="M220 100c2-4 4-6 4-8 0 2 2 4 4 8 0 3-2 5-4 5s-4-2-4-5z" fill="#6fc3ff"/></g>' +
  '</g>' +

  /* КОТ 3 — уносит вилку */
  '<g class="mr-sway mr-sway-3">' +
    '<ellipse cx="282" cy="180" rx="28" ry="6" fill="#b7cfe6"/>' +
    '<ellipse cx="282" cy="156" rx="19" ry="23" fill="#ffffff" stroke="#d7e2ee" stroke-width="1.2"/>' +
    '<path d="M265 146c4-12 10-17 17-17s13 5 17 17l-4 24h-26l-4-24z" fill="url(#mrVest)"/>' +
    '<circle cx="282" cy="126" r="15" fill="#ffffff" stroke="#d7e2ee" stroke-width="1.2"/>' +
    '<path d="M267 122l-2-14 12 7zM297 122l2-14-12 7z" fill="#ffffff" stroke="#d7e2ee" stroke-width="1.2"/>' +
    '<circle cx="276" cy="125" r="2.2" fill="#22303e"/>' +
    '<circle cx="288" cy="125" r="2.2" fill="#22303e"/>' +
    '<path d="M279 132c2 2 4 2 6 0" stroke="#5a6b7d" stroke-width="1.4" stroke-linecap="round" fill="none"/>' +
    '<path d="M267 132h9M297 132h-9" stroke="#4b5a6b" stroke-width="1.1" stroke-linecap="round" opacity=".7"/>' +
    /* вилка с проводом */
    '<g class="mr-bob mr-bob-2">' +
      '<path d="M258 150c-16 2-30 10-24 22 3 6 12 6 16 0" stroke="#2b2b2b" stroke-width="3" stroke-linecap="round" fill="none"/>' +
      '<rect x="247" y="142" width="14" height="12" rx="3" fill="#3a4a5c"/>' +
      '<path d="M250 142v-6M255 142v-6M260 142v-6" stroke="#c8d2dc" stroke-width="2.2" stroke-linecap="round"/>' +
    '</g>' +
    '<g class="mr-sweat mr-sweat-2"><path d="M300 134c2-4 4-6 4-8 0 2 2 4 4 8 0 3-2 5-4 5s-4-2-4-5z" fill="#6fc3ff"/></g>' +
  '</g>' +

  /* розетка на стене + искры */
  '<g>' +
    '<rect x="306" y="52" width="30" height="34" rx="7" fill="#ffffff" stroke="#c3d6ea" stroke-width="1.8"/>' +
    '<circle cx="315" cy="66" r="2.6" fill="#5a6b7d"/><circle cx="327" cy="66" r="2.6" fill="#5a6b7d"/>' +
    '<path d="M315 78h12" stroke="#c3d6ea" stroke-width="2" stroke-linecap="round"/>' +
    '<path class="mr-spark" d="M306 52l8 10-6 3 9 9" stroke="#ffd84d" stroke-width="2.6" stroke-linecap="round" fill="none"/>' +
    '<path class="mr-spark mr-spark-2" d="M340 60l-8 8 6 3-8 8" stroke="#ff8a3d" stroke-width="2.2" stroke-linecap="round" fill="none"/>' +
    '<path class="mr-spark mr-spark-3" d="M318 44l4 8-6 2 6 8" stroke="#ffd84d" stroke-width="2" stroke-linecap="round" fill="none"/>' +
  '</g>' +

  /* инструменты на полу */
  '<g transform="rotate(-10 150 196)">' +
    '<rect x="128" y="192" width="40" height="5.5" rx="2.7" fill="#9fb3c8"/>' +
    '<circle cx="170" cy="195" r="7" fill="#9fb3c8"/><circle cx="170" cy="195" r="3" fill="#d9e8f7"/>' +
    '<circle cx="126" cy="195" r="6" fill="#9fb3c8"/><circle cx="126" cy="195" r="2.6" fill="#d9e8f7"/>' +
  '</g>' +
  '<path d="M238 197l8-8 7 7-8 8z" fill="#ffb347" stroke="#c97f16" stroke-width="1.2"/>' +
  '<path d="M252 190l6-6 5 5-6 5z" fill="#cfd8e3"/>' +
'</svg>';
  }

  var QUOTES = [
    '«Не трогай провод — он живой!»',
    '«Кто выдернул вилку?!»',
    '«Сервер греется — значит, старается»',
    '«Ща, ещё одну лампочку припаяю»'
  ];

  /** Заменить картинку .maint-art на сцену с котами. */
  function apply() {
    var art = document.querySelector('#maintModal .maint-art');
    if (!art) return false;
    if (art.getAttribute('data-mr') === VER) return true;

    try {
      injectStyles();
      art.innerHTML = svgScene();
      art.setAttribute('data-mr', VER);

      var list = document.querySelector('#maintModal .maint-quotes');
      if (list) list.innerHTML = QUOTES.map(function (q) { return '<li>' + esc(q) + '</li>'; }).join('');

      document.documentElement.setAttribute('data-maint-repair', VER);
      window.__maintRepair = { ver: VER, appliedAt: Date.now() };
      return true;
    } catch (e) {
      return false;
    }
  }

  /**
   * Слежение: модалка открывается через openModal() в script.js,
   * поэтому каждые 250 мс проверяем: окно открыто и картинка ещё старая → подменяем.
   */
  function watch() {
    var wasOpen = false;
    setInterval(function () {
      var m = document.getElementById('maintModal');
      if (!m) return;
      var open = !m.classList.contains('hidden');
      if (open && (!wasOpen || m.querySelector('[data-mr]') === null)) apply();
      wasOpen = open;
    }, 250);

    /* На случай, если разметка модалки появится позже */
    if (window.MutationObserver) {
      try {
        var mo = new MutationObserver(function () { apply(); });
        mo.observe(document.body, { childList: true, subtree: true });
      } catch (e) {}
    }
  }

  function start() {
    apply();
    watch();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
