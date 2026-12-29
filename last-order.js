/* ЕГАИС Cloud — «Моя последняя заявка» + 3D-заставка при загрузке + модули сайта.
   Заставка показывается СРАЗУ при загрузке страницы и держится 5 секунд.
   v15: заставка в 3D — объёмные стеклянные бутылки (пиво, вино, шампанское),
        герб ЕГАИС и Рутокен, вращение с наклоном, блики и тени. */
(function () {
  'use strict';

  var CACHE_KEY   = 'egais_orders';
  var OUTBOX_KEY  = 'egais_outbox';
  var CURRENT_KEY = 'egais_current_order';
  var ASSET_VER   = '15';   /* версия ассетов: сбрасывает кэш браузера */

  /* ==================================================================
     ЗАСТАВКА ПРИ ЗАГРУЗКЕ (3D, объёмные бутылки)
     ================================================================== */
  var SPLASH_MS = 5000;
  var splashEl = null;
  var splashDone = false;

  function splReducedMotion() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
    catch (e) { return false; }
  }

  var SPLASH_CSS = [
    'html.sp-lock{background:#050b16}',
    'html.sp-lock body>*{visibility:hidden}',
    'html.sp-lock body>.sp{visibility:visible}',
    '.sp{position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;background:radial-gradient(120% 90% at 50% 10%,#12345e 0%,#0a1b33 55%,#050b16 100%);overflow:hidden;opacity:1;transition:opacity .55s ease}',
    '.sp.sp-hide{opacity:0;pointer-events:none}',
    '.sp::before{content:"";position:absolute;inset:-25%;background:conic-gradient(from 0deg at 50% 50%,rgba(64,160,255,.20),rgba(64,160,255,0) 25%,rgba(255,196,72,.16) 50%,rgba(64,160,255,0) 75%,rgba(64,160,255,.20));animation:spHue 14s linear infinite;filter:blur(34px)}',
    '@keyframes spHue{to{transform:rotate(360deg)}}',
    '.sp::after{content:"";position:absolute;left:50%;top:46%;width:min(78vw,520px);height:min(30vh,260px);transform:translate(-50%,-50%);background:radial-gradient(closest-side,rgba(90,170,255,.28),rgba(90,170,255,0) 70%);filter:blur(8px);pointer-events:none}',
    '.sp-scene{position:relative;width:min(92vw,760px);height:min(46vh,340px);perspective:1000px;transform-style:preserve-3d;z-index:1}',
    '.sp-obj{position:absolute;transform-style:preserve-3d;will-change:transform;filter:drop-shadow(0 22px 26px rgba(0,0,0,.62)) drop-shadow(0 0 16px rgba(90,170,255,.18))}',
    '.sp-obj svg{display:block;width:100%;height:auto;overflow:visible}',
    '.sp-fl{transform-style:preserve-3d;animation:spFloat 3.6s ease-in-out infinite}',
    '.sp-rot{transform-style:preserve-3d;animation:spRot 9s linear infinite}',
    '@keyframes spFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-16px)}}',
    '@keyframes spRot{0%{transform:rotateY(0deg) rotateX(5deg) rotateZ(-4deg)}50%{transform:rotateY(180deg) rotateX(5deg) rotateZ(4deg)}100%{transform:rotateY(360deg) rotateX(5deg) rotateZ(-4deg)}}',
    '.sp-beer{left:1%;top:6%;width:clamp(56px,9.5vw,104px)}',
    '.sp-beer .sp-fl{animation-duration:3.4s}',
    '.sp-beer .sp-rot{animation-duration:8s}',
    '.sp-champ{left:14%;bottom:0;width:clamp(48px,8vw,88px)}',
    '.sp-champ .sp-fl{animation-duration:4.4s;animation-delay:.8s}',
    '.sp-champ .sp-rot{animation-duration:10s;animation-direction:reverse}',
    '.sp-emblem{left:50%;top:50%;width:clamp(104px,17vw,176px);margin:-52px 0 0 -54px}',
    '.sp-emblem .sp-fl{animation-duration:4.2s}',
    '.sp-emblem .sp-rot{animation-duration:12s;animation-direction:reverse}',
    '.sp-token{right:2%;top:4%;width:clamp(72px,12vw,128px)}',
    '.sp-token .sp-fl{animation-duration:3.9s;animation-delay:.6s}',
    '.sp-token .sp-rot{animation-duration:8.6s}',
    '.sp-wine{right:11%;bottom:0;width:clamp(50px,8.5vw,92px)}',
    '.sp-wine .sp-fl{animation-duration:4.6s;animation-delay:1.1s}',
    '.sp-wine .sp-rot{animation-duration:11s;animation-direction:reverse}',
    '.sp-part{position:absolute;bottom:-12%;border-radius:50%;background:radial-gradient(circle at 32% 32%,#cfeaff,#3d8fe0);opacity:.55;animation:spRise linear infinite}',
    '@keyframes spRise{0%{transform:translateY(0) scale(.6);opacity:0}15%{opacity:.6}100%{transform:translateY(-115vh) scale(1.2);opacity:0}}',
    '.sp-title{position:relative;z-index:2;margin:0;display:flex;flex-wrap:wrap;justify-content:center;gap:.34em;perspective:700px;font-size:clamp(20px,4.2vw,44px);font-weight:800;letter-spacing:.4px;line-height:1.05;text-align:center}',
    '.sp-word{display:inline-block;background:linear-gradient(180deg,#ffffff 8%,#9fd8ff 58%,#2a86e0 100%);-webkit-background-clip:text;background-clip:text;color:transparent;text-shadow:0 0 26px rgba(70,160,255,.35);animation:spBob 2s ease-in-out infinite}',
    '.sp-word:nth-child(2){animation-delay:.22s}',
    '.sp-word:nth-child(3){animation-delay:.44s}',
    '.sp-word-accent{background:linear-gradient(180deg,#fff6c4 8%,#ffd24a 58%,#e08a00 100%);-webkit-background-clip:text;background-clip:text;color:transparent;text-shadow:0 0 26px rgba(255,196,72,.4)}',
    '@keyframes spBob{0%,100%{transform:translateY(0) rotateX(0)}50%{transform:translateY(-14px) rotateX(10deg)}}',
    '.sp-sub{position:relative;z-index:2;font-size:clamp(10px,1.7vw,14px);letter-spacing:2.4px;text-transform:uppercase;color:#8fb6dd;opacity:.85}',
    '.sp-bar{position:relative;z-index:2;width:min(52vw,260px);height:4px;border-radius:99px;background:rgba(255,255,255,.12);overflow:hidden}',
    '.sp-bar i{display:block;height:100%;width:28%;border-radius:99px;background:linear-gradient(90deg,#4fb4ff,#ffd24a);animation:spLoad 5s cubic-bezier(.3,.7,.4,1) forwards}',
    '@keyframes spLoad{0%{width:12%}60%{width:74%}100%{width:100%}}',
    '@media (max-width:480px){.sp-scene{height:38vh}.sp-obj{filter:drop-shadow(0 12px 16px rgba(0,0,0,.55))}}',
    '@media (prefers-reduced-motion:reduce){.sp-word,.sp-fl,.sp-rot,.sp-part,.sp::before,.sp-bar i{animation:none}.sp-rot{transform:none}}'
  ].join('\n');

  /* ---------- объёмная бутылка пива (янтарное стекло) ---------- */
  var SPLASH_BEER = '' +
    '<svg viewBox="0 0 70 180" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<defs>' +
        '<linearGradient id="spBeerBody" x1="0" y1="0" x2="1" y2="0">' +
          '<stop offset="0" stop-color="#2e1603"/><stop offset=".16" stop-color="#7c3f08"/><stop offset=".34" stop-color="#e09a3a"/>' +
          '<stop offset=".46" stop-color="#ffd985"/><stop offset=".58" stop-color="#d0851f"/><stop offset=".84" stop-color="#6a3406"/><stop offset="1" stop-color="#241003"/>' +
        '</linearGradient>' +
        '<linearGradient id="spBeerLabel" x1="0" y1="0" x2="1" y2="0">' +
          '<stop offset="0" stop-color="#c9b78b"/><stop offset=".35" stop-color="#fffaf0"/><stop offset=".62" stop-color="#f4ead2"/><stop offset="1" stop-color="#b8a678"/>' +
        '</linearGradient>' +
        '<linearGradient id="spCap" x1="0" y1="0" x2="1" y2="0">' +
          '<stop offset="0" stop-color="#8a6614"/><stop offset=".45" stop-color="#ffe28a"/><stop offset=".7" stop-color="#d9a92c"/><stop offset="1" stop-color="#7a5a10"/>' +
        '</linearGradient>' +
        '<radialGradient id="spGloss" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff" stop-opacity=".8"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>' +
      '</defs>' +
      '<ellipse cx="35" cy="176" rx="24" ry="5" fill="#000" opacity=".45"/>' +
      '<path d="M26 10h18v26c0 7 12 13 12 32v88a10 10 0 0 1-10 10H24a10 10 0 0 1-10-10v-88c0-19 12-25 12-32z" fill="url(#spBeerBody)" stroke="#421c02" stroke-width="1.6"/>' +
      '<path d="M23 36c2-9 9-13 12-13s10 4 12 13" fill="none" stroke="#ffe0a0" stroke-width="2" opacity=".45"/>' +
      '<rect x="23" y="52" width="6" height="86" rx="3" fill="#fff" opacity=".38"/>' +
      '<ellipse cx="26" cy="62" rx="3" ry="9" fill="url(#spGloss)"/>' +
      '<rect x="26" y="4" width="18" height="10" rx="2.5" fill="url(#spCap)" stroke="#6d4d0e" stroke-width="1.2"/>' +
      '<path d="M31 4v10M39 4v10" stroke="#8a6614" stroke-width="1" opacity=".6"/>' +
      '<rect x="14" y="96" width="42" height="34" rx="4" fill="url(#spBeerLabel)" stroke="#9c8a5e" stroke-width="1.2"/>' +
      '<text x="35" y="114" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="800" fill="#5a3208">ПИВО</text>' +
      '<text x="35" y="126" text-anchor="middle" font-family="Arial, sans-serif" font-size="7.5" font-weight="700" fill="#8a6a3a">0,5 л</text>' +
      '<path d="M14 96h42v8H14z" fill="#fff" opacity=".18"/>' +
      '<path d="M56 100c0 14-1 22-2 28" fill="none" stroke="#000" stroke-width="2" opacity=".25"/>' +
    '</svg>';

  /* ---------- объёмная бутылка вина (тёмное бордовое стекло) ---------- */
  var SPLASH_WINE = '' +
    '<svg viewBox="0 0 70 190" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<defs>' +
        '<linearGradient id="spBottle" x1="0" y1="0" x2="1" y2="0">' +
          '<stop offset="0" stop-color="#180310"/><stop offset=".16" stop-color="#4d0f28"/><stop offset=".34" stop-color="#9c2a55"/>' +
          '<stop offset=".47" stop-color="#e2699a"/><stop offset=".6" stop-color="#8a2148"/><stop offset=".85" stop-color="#3d0b20"/><stop offset="1" stop-color="#14020c"/>' +
        '</linearGradient>' +
        '<linearGradient id="spWineLabel" x1="0" y1="0" x2="1" y2="0">' +
          '<stop offset="0" stop-color="#b9a87c"/><stop offset=".36" stop-color="#fff8e8"/><stop offset=".64" stop-color="#f1e4c6"/><stop offset="1" stop-color="#a8976a"/>' +
        '</linearGradient>' +
        '<linearGradient id="spFoil" x1="0" y1="0" x2="1" y2="0">' +
          '<stop offset="0" stop-color="#7a5c12"/><stop offset=".42" stop-color="#ffeaa0"/><stop offset=".66" stop-color="#dbb030"/><stop offset="1" stop-color="#6d5010"/>' +
        '</linearGradient>' +
        '<radialGradient id="spGlossW" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>' +
      '</defs>' +
      '<ellipse cx="35" cy="186" rx="24" ry="5" fill="#000" opacity=".45"/>' +
      '<path d="M27 12h16v24c0 8 13 15 13 36v94a10 10 0 0 1-10 10H24a10 10 0 0 1-10-10V72c0-21 13-28 13-36z" fill="url(#spBottle)" stroke="#2a0512" stroke-width="1.6"/>' +
      '<path d="M24 36c2-8 8-12 11-12s9 4 11 12" fill="none" stroke="#ffb9d4" stroke-width="2" opacity=".4"/>' +
      '<rect x="24" y="54" width="5.5" height="92" rx="2.75" fill="#fff" opacity=".42"/>' +
      '<ellipse cx="26.5" cy="64" rx="3" ry="10" fill="url(#spGlossW)"/>' +
      '<rect x="26" y="6" width="18" height="14" rx="2.5" fill="url(#spFoil)" stroke="#5e440d" stroke-width="1.2"/>' +
      '<path d="M31 6v14M39 6v14" stroke="#7a5c12" stroke-width="1" opacity=".55"/>' +
      '<rect x="13" y="100" width="44" height="38" rx="4" fill="url(#spWineLabel)" stroke="#8f7f56" stroke-width="1.2"/>' +
      '<text x="35" y="114" text-anchor="middle" font-family="Arial, sans-serif" font-size="7" font-weight="700" fill="#8a7450">СУХОЕ</text>' +
      '<text x="35" y="128" text-anchor="middle" font-family="Arial, sans-serif" font-size="12.5" font-weight="800" fill="#6b1638">ВИНО</text>' +
      '<path d="M13 100h44v9H13z" fill="#fff" opacity=".2"/>' +
      '<path d="M56 106c0 16-1 25-2 32" fill="none" stroke="#000" stroke-width="2" opacity=".25"/>' +
    '</svg>';

  /* ---------- объёмная бутылка шампанского (зелёное стекло, золотая фольга) ---------- */
  var SPLASH_CHAMP = '' +
    '<svg viewBox="0 0 70 200" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<defs>' +
        '<linearGradient id="spChampBody" x1="0" y1="0" x2="1" y2="0">' +
          '<stop offset="0" stop-color="#04231b"/><stop offset=".16" stop-color="#0d523f"/><stop offset=".34" stop-color="#2fa886"/>' +
          '<stop offset=".47" stop-color="#9ff3d6"/><stop offset=".6" stop-color="#279b78"/><stop offset=".85" stop-color="#0a4636"/><stop offset="1" stop-color="#031a14"/>' +
        '</linearGradient>' +
        '<linearGradient id="spChampFoil" x1="0" y1="0" x2="1" y2="0">' +
          '<stop offset="0" stop-color="#7a5c12"/><stop offset=".4" stop-color="#fff0b0"/><stop offset=".66" stop-color="#dcb234"/><stop offset="1" stop-color="#6a4d0e"/>' +
        '</linearGradient>' +
        '<linearGradient id="spChampLabel" x1="0" y1="0" x2="1" y2="0">' +
          '<stop offset="0" stop-color="#b7a87e"/><stop offset=".36" stop-color="#fffdf3"/><stop offset=".64" stop-color="#f6eed8"/><stop offset="1" stop-color="#a3956c"/>' +
        '</linearGradient>' +
        '<radialGradient id="spGlossC" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>' +
      '</defs>' +
      '<ellipse cx="35" cy="196" rx="25" ry="5" fill="#000" opacity=".45"/>' +
      '<path d="M28 14h14v22c0 9 14 17 14 40v104a10 10 0 0 1-10 10H24a10 10 0 0 1-10-10V76c0-23 14-31 14-40z" fill="url(#spChampBody)" stroke="#031f18" stroke-width="1.6"/>' +
      '<path d="M24 38c2-8 8-12 11-12s9 4 11 12" fill="none" stroke="#c6ffe8" stroke-width="2" opacity=".45"/>' +
      '<rect x="24" y="58" width="5.5" height="100" rx="2.75" fill="#fff" opacity=".42"/>' +
      '<ellipse cx="26.5" cy="70" rx="3" ry="11" fill="url(#spGlossC)"/>' +
      '<rect x="25" y="4" width="20" height="20" rx="3" fill="url(#spChampFoil)" stroke="#5e440d" stroke-width="1.2"/>' +
      '<path d="M31 4v20M39 4v20" stroke="#7a5c12" stroke-width="1" opacity=".55"/>' +
      '<path d="M25 24h20" stroke="#5e440d" stroke-width="1.4" opacity=".7"/>' +
      '<rect x="13" y="108" width="44" height="38" rx="4" fill="url(#spChampLabel)" stroke="#8f7f56" stroke-width="1.2"/>' +
      '<text x="35" y="122" text-anchor="middle" font-family="Arial, sans-serif" font-size="6.6" font-weight="700" fill="#8a7450">BRUT</text>' +
      '<text x="35" y="136" text-anchor="middle" font-family="Arial, sans-serif" font-size="10" font-weight="800" fill="#0d523f">ШАМПАН</text>' +
      '<path d="M13 108h44v9H13z" fill="#fff" opacity=".2"/>' +
      '<path d="M56 114c0 17-1 26-2 34" fill="none" stroke="#000" stroke-width="2" opacity=".25"/>' +
    '</svg>';

  var SPLASH_SHIELD = '' +
    '<svg viewBox="0 0 120 140" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<defs><linearGradient id="spShield" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3aa2ff"/><stop offset="1" stop-color="#0a3f78"/></linearGradient></defs>' +
      '<path d="M60 6l46 16v46c0 32-22 54-46 66C36 122 14 100 14 68V22z" fill="url(#spShield)" stroke="#bfe3ff" stroke-width="4"/>' +
      '<path d="M60 20l32 11v39c0 23-15 40-32 50-17-10-32-27-32-50V31z" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="2"/>' +
      '<text x="60" y="72" text-anchor="middle" font-family="Arial, sans-serif" font-size="22" font-weight="800" fill="#ffffff">ЕГАИС</text>' +
      '<path d="M44 88l10 10 22-24" fill="none" stroke="#7dffb0" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';

  var SPLASH_TOKEN = '' +
    '<svg viewBox="0 0 100 140" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<defs><linearGradient id="spTok" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f2f6fb"/><stop offset="1" stop-color="#b8c6d6"/></linearGradient></defs>' +
      '<rect x="34" y="4" width="32" height="26" rx="4" fill="#d7dee8" stroke="#8a99aa" stroke-width="2"/>' +
      '<rect x="40" y="10" width="8" height="8" fill="#8a99aa"/><rect x="52" y="10" width="8" height="8" fill="#8a99aa"/>' +
      '<rect x="22" y="28" width="56" height="104" rx="12" fill="url(#spTok)" stroke="#7c8b9c" stroke-width="3"/>' +
      '<rect x="30" y="44" width="40" height="24" rx="4" fill="#0a3f78"/>' +
      '<text x="50" y="61" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="700" fill="#8fd0ff">RUTOKEN</text>' +
      '<circle cx="50" cy="96" r="12" fill="none" stroke="#0a3f78" stroke-width="3"/>' +
      '<path d="M50 88v16M42 96h16" stroke="#0a3f78" stroke-width="3" stroke-linecap="round"/>' +
    '</svg>';

  function splBuild() {
    var el = document.createElement('div');
    el.className = 'sp';
    el.id = 'egaisSplash';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-label', 'Облачная Автоматизация ЕГАИС — загрузка');

    var parts = '';
    for (var i = 0; i < 10; i++) {
      var left = (i * 10.3 + 4) % 96;
      var size = 4 + (i % 4) * 3;
      var dur = 6 + (i % 5) * 1.6;
      var delay = (i * 0.55) % 5;
      parts += '<i class="sp-part" style="left:' + left + '%;width:' + size + 'px;height:' + size + 'px;' +
               'animation-duration:' + dur + 's;animation-delay:' + delay + 's"></i>';
    }

    el.innerHTML = '' +
      parts +
      '<div class="sp-scene">' +
        '<div class="sp-obj sp-beer"><div class="sp-fl"><div class="sp-rot">' + SPLASH_BEER + '</div></div></div>' +
        '<div class="sp-obj sp-champ"><div class="sp-fl"><div class="sp-rot">' + SPLASH_CHAMP + '</div></div></div>' +
        '<div class="sp-obj sp-emblem"><div class="sp-fl"><div class="sp-rot">' + SPLASH_SHIELD + '</div></div></div>' +
        '<div class="sp-obj sp-token"><div class="sp-fl"><div class="sp-rot">' + SPLASH_TOKEN + '</div></div></div>' +
        '<div class="sp-obj sp-wine"><div class="sp-fl"><div class="sp-rot">' + SPLASH_WINE + '</div></div></div>' +
      '</div>' +
      '<h1 class="sp-title">' +
        '<span class="sp-word">Облачная</span>' +
        '<span class="sp-word">Автоматизация</span>' +
        '<span class="sp-word sp-word-accent">ЕГАИС</span>' +
      '</h1>' +
      '<div class="sp-sub">ЕГАИС · УТМ · Маркировка · Облако</div>' +
      '<div class="sp-bar"><i></i></div>';

    return el;
  }

  function showSplash() {
    if (splashEl || splashDone) return;
    if (!document.body) { document.addEventListener('DOMContentLoaded', showSplash); return; }

    if (!document.getElementById('egaisSplashStyle')) {
      var st = document.createElement('style');
      st.id = 'egaisSplashStyle';
      st.textContent = SPLASH_CSS;
      document.head.appendChild(st);
    }

    document.documentElement.classList.add('sp-lock');

    splashEl = splBuild();
    document.body.appendChild(splashEl);
    window.__egaisSplashDone = true;

    var timer = null;

    function hideSplash() {
      if (splashDone) return;
      splashDone = true;
      if (timer) { clearTimeout(timer); timer = null; }

      document.documentElement.classList.remove('sp-lock');

      if (splashEl && splashEl.parentNode) {
        splashEl.classList.add('sp-hide');
        var el = splashEl;
        setTimeout(function () {
          if (el && el.parentNode) el.parentNode.removeChild(el);
        }, 640);
      }

      if (typeof loadShop === 'function') loadShop();
    }

    splashEl.addEventListener('click', hideSplash, { once: true });

    if (splReducedMotion()) {
      setTimeout(hideSplash, 900);
    } else {
      timer = setTimeout(hideSplash, SPLASH_MS);
    }
  }

  /* ==================================================================
     ОКНО «МОЯ ПОСЛЕДНЯЯ ЗАЯВКА»
     ================================================================== */

  function readJson(key, def) {
    try {
      var raw = localStorage.getItem(key);
      var v = raw ? JSON.parse(raw) : def;
      return Array.isArray(def) ? (Array.isArray(v) ? v : def) : v;
    } catch (e) { return def; }
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function fmtDate(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleString('ru-RU', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });
  }

  function relTime(iso) {
    var d = new Date(iso);
    if (!iso || isNaN(d.getTime())) return '';
    var diff = Date.now() - d.getTime();
    if (diff < 0) return 'только что';
    var min = Math.floor(diff / 60000);
    if (min < 1) return 'только что';
    if (min < 60) return min + ' мин назад';
    var h = Math.floor(min / 60);
    if (h < 24) return h + ' ч назад';
    var days = Math.floor(h / 24);
    if (days === 1) return 'вчера';
    if (days < 30) return days + ' дн назад';
    var mo = Math.floor(days / 30);
    if (mo < 12) return mo + ' мес назад';
    return Math.floor(mo / 12) + ' г назад';
  }

  function lastOrder() {
    var cached = readJson(CACHE_KEY, []);
    var outbox = readJson(OUTBOX_KEY, []);
    var cid = localStorage.getItem(CURRENT_KEY) || '';

    var seen = {};
    cached.forEach(function (o) { if (o && o.clientId) seen[o.clientId] = true; });

    var pending = outbox
      .filter(function (o) { return o && !seen[o.clientId]; })
      .map(function (o) {
        return {
          clientId: o.clientId, id: '', address: o.address,
          createdAt: o.createdAt, status: 'pending', _pending: true
        };
      });

    var all = pending.concat(cached).filter(Boolean);

    if (cid) {
      for (var i = 0; i < all.length; i++) {
        if (all[i].clientId === cid) return all[i];
      }
    }

    all.sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
    return all[0] || null;
  }

  function injectStyles() {
    if (document.getElementById('lastOrderStyle')) return;
    var st = document.createElement('style');
    st.id = 'lastOrderStyle';
    st.textContent = [
      '#lastOrderModal .modal-card{max-width:440px;background:transparent;border:0;box-shadow:none;padding:0}',
      '.lo-wrap{perspective:900px}',
      '.lo-card{position:relative;transform-style:preserve-3d;background:linear-gradient(160deg,#ffffff 0%,#f4f8ff 100%);border:1px solid #dbe7f5;border-radius:20px;padding:20px 18px 16px;box-shadow:0 2px 4px rgba(16,42,76,.10),0 14px 34px rgba(16,42,76,.24),0 30px 60px rgba(16,42,76,.16),inset 0 1px 0 rgba(255,255,255,.95);animation:loIn .32s cubic-bezier(.2,.8,.2,1) both}',
      '@keyframes loIn{from{opacity:0;transform:translateY(18px) rotateX(8deg) scale(.96)}to{opacity:1;transform:none}}',
      '.lo-card::after{content:"";position:absolute;inset:0;border-radius:20px;background:linear-gradient(120deg,rgba(255,255,255,.75) 0%,rgba(255,255,255,0) 38%);pointer-events:none}',
      '.lo-top{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:14px;position:relative;z-index:1}',
      '.lo-num{font-size:26px;font-weight:800;letter-spacing:.5px;color:#0a4b8c;line-height:1;text-shadow:0 2px 2px rgba(10,75,140,.14)}',
      '.lo-num small{display:block;font-size:11px;font-weight:600;letter-spacing:1.2px;text-transform:uppercase;color:#7b8ea3;margin-bottom:6px;text-shadow:none}',
      '.lo-status{font-size:12px;font-weight:700;padding:6px 12px;border-radius:999px;white-space:nowrap;margin-top:2px}',
      '.lo-status.is-wait{background:#fff4e0;color:#8a5a00;border:1px solid #f0c07a}',
      '.lo-status.is-ok{background:#e8f6ee;color:#1a7a42;border:1px solid #a9d9bb}',
      '.lo-status.is-off{background:#eef2f6;color:#5a6b7d;border:1px solid #d3dde8}',
      '.lo-rows{position:relative;z-index:1}',
      '.lo-row{display:flex;justify-content:space-between;gap:14px;padding:9px 0;border-bottom:1px solid #e8eff7;font-size:13.5px}',
      '.lo-row:last-child{border-bottom:0}',
      '.lo-row .lo-k{color:#7b8ea3;flex:none}',
      '.lo-row .lo-v{font-weight:600;text-align:right;word-break:break-word;color:#1a2b3d}',
      '.lo-ago{margin:12px 0 2px;font-size:12.5px;color:#1a8f45;font-weight:600;text-align:center;position:relative;z-index:1}',
      '.lo-actions{display:flex;gap:10px;margin-top:14px;position:relative;z-index:1}',
      '.lo-actions .btn{flex:1;margin-top:0;min-height:46px;font-size:14px}',
      '.lo-empty{text-align:center;padding:6px 4px 2px;position:relative;z-index:1}',
      '.lo-empty-ico{width:56px;height:56px;margin:0 auto 10px;border-radius:16px;display:grid;place-items:center;background:linear-gradient(160deg,#e8f1fb,#d7e5f4);color:#0a4b8c;box-shadow:0 6px 14px rgba(16,42,76,.14),inset 0 1px 0 #fff}',
      '.lo-empty-t{font-weight:700;color:#0a4b8c;margin-bottom:4px}',
      '.lo-empty-s{font-size:13px;color:#6b7d90;margin-bottom:14px}',
      'body.theme-dark .lo-card{background:linear-gradient(160deg,#243347 0%,#1e293b 100%);border-color:#334155;box-shadow:0 2px 4px rgba(0,0,0,.3),0 14px 34px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.08)}',
      'body.theme-dark .lo-card::after{background:linear-gradient(120deg,rgba(255,255,255,.10) 0%,rgba(255,255,255,0) 40%)}',
      'body.theme-dark .lo-num{color:#8ec5ff;text-shadow:0 2px 2px rgba(0,0,0,.35)}',
      'body.theme-dark .lo-num small,body.theme-dark .lo-row .lo-k{color:#94a8bf}',
      'body.theme-dark .lo-row{border-bottom-color:#334155}',
      'body.theme-dark .lo-row .lo-v{color:#f1f5f9}',
      'body.theme-dark .lo-empty-ico{background:linear-gradient(160deg,#2b3d55,#22304a);color:#8ec5ff}',
      'body.theme-dark .lo-empty-t{color:#8ec5ff}',
      'body.theme-dark .lo-empty-s{color:#a9bacd}',
      '@media (prefers-reduced-motion: reduce){.lo-card{animation:none}}'
    ].join('\n');
    document.head.appendChild(st);
  }

  var ui = null;

  function ensureUi() {
    if (ui) return ui;
    injectStyles();

    var m = document.createElement('div');
    m.className = 'modal hidden';
    m.id = 'lastOrderModal';
    m.setAttribute('role', 'dialog');
    m.setAttribute('aria-modal', 'true');
    m.setAttribute('aria-labelledby', 'lastOrderTitle');
    m.innerHTML = '' +
      '<div class="modal-backdrop" data-lo-close></div>' +
      '<div class="modal-card">' +
        '<div class="lo-wrap">' +
          '<div class="lo-card" id="lastOrderCard">' +
            '<div class="lo-top">' +
              '<div class="lo-num"><small id="lastOrderTitle">Моя последняя заявка</small><span id="loNum">—</span></div>' +
              '<span class="lo-status is-off" id="loStatus">—</span>' +
            '</div>' +
            '<div class="lo-rows" id="loRows"></div>' +
            '<div class="lo-ago" id="loAgo"></div>' +
            '<div class="lo-actions">' +
              '<button type="button" class="btn btn-primary btn-sm" id="loRefresh">Проверить статус</button>' +
              '<button type="button" class="btn btn-ghost btn-sm" data-lo-close>Закрыть</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(m);

    ui = {
      root: m,
      num: m.querySelector('#loNum'),
      status: m.querySelector('#loStatus'),
      rows: m.querySelector('#loRows'),
      ago: m.querySelector('#loAgo'),
      refresh: m.querySelector('#loRefresh')
    };

    m.addEventListener('click', function (e) {
      if (e.target.closest('[data-lo-close]')) closeWindow();
    });

    ui.refresh.addEventListener('click', function () {
      render();
    });

    return ui;
  }

  function statusView(o) {
    if (o._pending) return { cls: 'is-wait', text: 'Ждёт отправки' };
    if (o.status === 'accepted') return { cls: 'is-ok', text: 'Накладные приняты' };
    return { cls: 'is-wait', text: 'В обработке' };
  }

  function render() {
    var u = ensureUi();
    var o = lastOrder();

    if (!o) {
      u.num.textContent = '—';
      u.status.className = 'lo-status is-off';
      u.status.textContent = 'Заявок нет';
      u.ago.textContent = '';
      u.rows.innerHTML = '' +
        '<div class="lo-empty">' +
          '<div class="lo-empty-ico">' +
            '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/></svg>' +
          '</div>' +
          '<div class="lo-empty-t">Заявок пока нет</div>' +
          '<div class="lo-empty-s">Отправьте первую заявку — она появится здесь.</div>' +
        '</div>';
      u.refresh.style.display = 'none';
      return;
    }

    var st = statusView(o);

    u.num.textContent = o.id ? ('№' + o.id) : '—';
    u.status.className = 'lo-status ' + st.cls;
    u.status.textContent = st.text;

    u.rows.innerHTML = '' +
      '<div class="lo-row"><span class="lo-k">Адрес</span><span class="lo-v">' + esc(o.address) + '</span></div>' +
      '<div class="lo-row"><span class="lo-k">Отправлена</span><span class="lo-v">' + esc(fmtDate(o.createdAt)) + '</span></div>' +
      '<div class="lo-row"><span class="lo-k">Статус</span><span class="lo-v">' + esc(st.text) + '</span></div>' +
      (o.id ? '' : '<div class="lo-row"><span class="lo-k">Номер</span><span class="lo-v">присвоится после отправки</span></div>');

    u.ago.textContent = o.createdAt ? ('это было ' + relTime(o.createdAt)) : '';
    u.refresh.style.display = '';
  }

  function openWindow() {
    var u = ensureUi();
    render();
    u.root.classList.remove('hidden');
    document.body.classList.add('modal-open');
    document.body.style.overflow = 'hidden';
  }

  function closeWindow() {
    if (!ui) return;
    ui.root.classList.add('hidden');
    document.body.classList.remove('modal-open');
    document.body.style.overflow = '';
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && ui && !ui.root.classList.contains('hidden')) closeWindow();
  });

  function bindCard() {
    var live = document.getElementById('liveOnline');
    if (!live) return;
    var card = live.closest('.feature');
    if (!card) return;

    card.style.cursor = 'pointer';
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');
    card.setAttribute('aria-label', 'Показать мою последнюю заявку');

    card.addEventListener('click', function (e) {
      if (e && e.preventDefault) e.preventDefault();
      openWindow();
    });

    card.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openWindow();
      }
    });
  }

  /* ---------- Загрузка модулей сайта (после заставки) ---------- */
  function loadScript(id, src) {
    if (document.getElementById(id)) return;
    var s = document.createElement('script');
    s.id = id;
    s.src = src;
    s.defer = true;
    document.body.appendChild(s);
  }

  function loadShop() {
    loadScript('adaptScript', 'adapt.js?v=' + ASSET_VER);
    loadScript('home3dScript', 'home3d.js?v=' + ASSET_VER);
    loadScript('menu3dScript', 'menu3d.js?v=' + ASSET_VER);
    loadScript('maintRepairScript', 'maint-repair.js?v=' + ASSET_VER);
    loadScript('shopScript', 'shop.js?v=' + ASSET_VER);
    loadScript('shopPhotoScript', 'shop-photo.js?v=' + ASSET_VER);
    loadScript('shopTabbarScript', 'shop-tabbar.js?v=' + ASSET_VER);
    loadScript('shopClientScript', 'shop-client.js?v=' + ASSET_VER);
    loadScript('shopFixScript', 'shop-fix.js?v=' + ASSET_VER);
    loadScript('adminOrderScript', 'admin-order.js?v=' + ASSET_VER);
  }

  function start() {
    injectStyles();
    bindCard();
  }

  showSplash();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
