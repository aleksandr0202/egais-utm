/* ЕГАИС Cloud — заставка при загрузке сайта.
   Во весь экран: тёмно-синий фон со световым вихрем, 3D-сцена —
   кружка пива, герб ЕГАИС, Рутокен и бутылка вина вращаются и парят,
   надпись «Облачная Автоматизация ЕГАИС» покачивается вверх-вниз.
   Через ~2.8 с заставка плавно исчезает; клик — пропустить. */
(function () {
  'use strict';

  if (window.__egaisSplashDone) return;
  window.__egaisSplashDone = true;

  var DURATION = 2800;

  function reducedMotion() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
    catch (e) { return false; }
  }

  var CSS = [
    '.sp{position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;background:radial-gradient(120% 90% at 50% 10%,#12345e 0%,#0a1b33 55%,#050b16 100%);overflow:hidden;opacity:1;transition:opacity .55s ease}',
    '.sp.sp-hide{opacity:0;pointer-events:none}',
    '.sp::before{content:"";position:absolute;inset:-25%;background:conic-gradient(from 0deg at 50% 50%,rgba(64,160,255,.20),rgba(64,160,255,0) 25%,rgba(255,196,72,.16) 50%,rgba(64,160,255,0) 75%,rgba(64,160,255,.20));animation:spHue 14s linear infinite;filter:blur(34px)}',
    '@keyframes spHue{to{transform:rotate(360deg)}}',
    '.sp-scene{position:relative;width:min(92vw,760px);height:min(44vh,330px);perspective:900px;transform-style:preserve-3d;z-index:1}',
    '.sp-obj{position:absolute;transform-style:preserve-3d;will-change:transform;filter:drop-shadow(0 18px 26px rgba(0,0,0,.55))}',
    '.sp-obj svg{display:block;width:100%;height:auto}',
    '.sp-fl{transform-style:preserve-3d;animation:spFloat 3.6s ease-in-out infinite}',
    '.sp-rot{transform-style:preserve-3d;animation:spRot 9s linear infinite}',
    '@keyframes spFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-16px)}}',
    '@keyframes spRot{0%{transform:rotateY(0) rotateZ(-4deg)}100%{transform:rotateY(360deg) rotateZ(4deg)}}',
    '.sp-beer{left:2%;top:8%;width:clamp(66px,11vw,118px)}',
    '.sp-beer .sp-fl{animation-duration:3.4s}',
    '.sp-beer .sp-rot{animation-duration:8s}',
    '.sp-emblem{left:50%;top:50%;width:clamp(104px,17vw,176px);margin:-52px 0 0 -54px}',
    '.sp-emblem .sp-fl{animation-duration:4.2s}',
    '.sp-emblem .sp-rot{animation-duration:12s;animation-direction:reverse}',
    '.sp-token{right:2%;top:4%;width:clamp(72px,12vw,128px)}',
    '.sp-token .sp-fl{animation-duration:3.9s;animation-delay:.6s}',
    '.sp-token .sp-rot{animation-duration:8.6s}',
    '.sp-wine{right:11%;bottom:0;width:clamp(52px,9vw,96px)}',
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
    '.sp-bar i{display:block;height:100%;width:28%;border-radius:99px;background:linear-gradient(90deg,#4fb4ff,#ffd24a);animation:spLoad 2.8s cubic-bezier(.3,.7,.4,1) forwards}',
    '@keyframes spLoad{0%{width:12%}60%{width:74%}100%{width:100%}}',
    '@media (max-width:480px){.sp-scene{height:38vh}.sp-obj{filter:drop-shadow(0 10px 16px rgba(0,0,0,.5))}}',
    '@media (prefers-reduced-motion:reduce){.sp-word,.sp-fl,.sp-rot,.sp-part,.sp::before,.sp-bar i{animation:none}.sp-rot{transform:none}}'
  ].join('\n');

  var SVG_BEER = '' +
    '<svg viewBox="0 0 80 110" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<defs>' +
        '<linearGradient id="spBeer" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd75e"/><stop offset="1" stop-color="#d98100"/></linearGradient>' +
        '<linearGradient id="spFoam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e9f3ff"/></linearGradient>' +
      '</defs>' +
      '<path d="M14 36h46v52a12 12 0 0 1-12 12H26a12 12 0 0 1-12-12z" fill="url(#spBeer)" stroke="#8a4d00" stroke-width="2.5"/>' +
      '<path d="M60 46h8a10 10 0 0 1 0 20h-8" fill="none" stroke="#8a4d00" stroke-width="4" stroke-linecap="round"/>' +
      '<path d="M14 36c0-10 10-16 23-16s23 6 23 16" fill="url(#spFoam)" stroke="#c9dcef" stroke-width="2"/>' +
      '<circle cx="28" cy="30" r="6" fill="#fff"/><circle cx="40" cy="25" r="7" fill="#fff"/><circle cx="52" cy="30" r="6" fill="#fff"/>' +
      '<rect x="21" y="52" width="32" height="34" rx="4" fill="#fff" opacity=".28"/>' +
      '<circle cx="28" cy="70" r="2.4" fill="#fff" opacity=".55"/><circle cx="38" cy="60" r="2" fill="#fff" opacity=".5"/><circle cx="45" cy="76" r="2.6" fill="#fff" opacity=".5"/>' +
    '</svg>';

  var SVG_SHIELD = '' +
    '<svg viewBox="0 0 120 140" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<defs><linearGradient id="spShield" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3aa2ff"/><stop offset="1" stop-color="#0a3f78"/></linearGradient></defs>' +
      '<path d="M60 6l46 16v46c0 32-22 54-46 66C36 122 14 100 14 68V22z" fill="url(#spShield)" stroke="#bfe3ff" stroke-width="4"/>' +
      '<path d="M60 20l32 11v39c0 23-15 40-32 50-17-10-32-27-32-50V31z" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="2"/>' +
      '<text x="60" y="72" text-anchor="middle" font-family="Arial, sans-serif" font-size="22" font-weight="800" fill="#ffffff">ЕГАИС</text>' +
      '<path d="M44 88l10 10 22-24" fill="none" stroke="#7dffb0" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';

  var SVG_TOKEN = '' +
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

  var SVG_WINE = '' +
    '<svg viewBox="0 0 70 150" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<defs><linearGradient id="spBottle" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3a0d2a"/><stop offset=".5" stop-color="#6b1638"/><stop offset="1" stop-color="#2a081e"/></linearGradient></defs>' +
      '<rect x="27" y="4" width="16" height="16" rx="3" fill="#c9a44a"/>' +
      '<path d="M27 20h16v20c0 6 12 12 12 30v62a8 8 0 0 1-8 8H23a8 8 0 0 1-8-8V70c0-18 12-24 12-30z" fill="url(#spBottle)" stroke="#8f2a52" stroke-width="2"/>' +
      '<rect x="15" y="78" width="40" height="34" rx="4" fill="#f3e9d2" stroke="#c9a44a" stroke-width="2"/>' +
      '<text x="35" y="100" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="800" fill="#6b1638">ВИНО</text>' +
      '<path d="M22 78h10v34H22z" fill="#fff" opacity=".25"/>' +
    '</svg>';

  function build() {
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
        '<div class="sp-obj sp-beer"><div class="sp-fl"><div class="sp-rot">' + SVG_BEER + '</div></div></div>' +
        '<div class="sp-obj sp-emblem"><div class="sp-fl"><div class="sp-rot">' + SVG_SHIELD + '</div></div></div>' +
        '<div class="sp-obj sp-token"><div class="sp-fl"><div class="sp-rot">' + SVG_TOKEN + '</div></div></div>' +
        '<div class="sp-obj sp-wine"><div class="sp-fl"><div class="sp-rot">' + SVG_WINE + '</div></div></div>' +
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

  function show() {
    if (document.getElementById('egaisSplash')) return;

    if (!document.getElementById('egaisSplashStyle')) {
      var st = document.createElement('style');
      st.id = 'egaisSplashStyle';
      st.textContent = CSS;
      document.head.appendChild(st);
    }

    var el = build();
    document.body.appendChild(el);

    var timer = null;
    function hide() {
      if (timer) { clearTimeout(timer); timer = null; }
      if (!el || !el.parentNode) return;
      el.classList.add('sp-hide');
      setTimeout(function () {
        if (el && el.parentNode) el.parentNode.removeChild(el);
      }, 600);
    }

    el.addEventListener('click', hide, { once: true });

    if (reducedMotion()) {
      setTimeout(hide, 900);
    } else {
      timer = setTimeout(hide, DURATION);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', show);
  } else {
    show();
  }
})();
