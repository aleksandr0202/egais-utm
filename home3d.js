/* ЕГАИС Cloud — 3D-стиль главной страницы (карточка «Приём накладных» и три карточки-статуса).
   Подключается из last-order.js: loadScript('home3dScript', 'home3d.js?v=' + ASSET_VER).
   Ничего в разметке и логике не меняет — только вставляет <style> с 3D-оформлением экрана #screen-home. */
(function () {
  'use strict';

  if (document.getElementById('home3dStyle')) return;
  window.__home3d = { ver: '1', appliedAt: null };

  var css = [
    /* ---------- Экран «Главная»: лёгкий 3D-фон ---------- */
    '#screen-home { perspective: 1200px; }',

    /* ---------- Большая карточка «Приём накладных» ---------- */
    '#screen-home .card.hero {',
    '  position: relative;',
    '  border-radius: 24px;',
    '  border: 1px solid #dbe7f5;',
    '  background: linear-gradient(165deg, #ffffff 0%, #f5f9ff 52%, #e9f1fb 100%);',
    '  box-shadow: 0 2px 3px rgba(16,42,76,.08), 0 10px 22px rgba(16,42,76,.14), 0 26px 48px rgba(16,42,76,.16), inset 0 2px 0 rgba(255,255,255,.95), inset 0 -2px 0 rgba(186,205,228,.55);',
    '  padding: 26px 18px 22px;',
    '}',
    '#screen-home .card.hero::before {',
    '  content: ""; position: absolute; inset: 1px 1px auto 1px; height: 46%; border-radius: 23px 23px 40% 40%/23px 23px 22px 22px;',
    '  background: linear-gradient(180deg, rgba(255,255,255,.92), rgba(255,255,255,0)); pointer-events: none;',
    '}',
    '#screen-home .hero-icon {',
    '  width: 68px; height: 68px; border-radius: 18px; margin: 0 auto 14px; position: relative;',
    '  color: #0a4b8c;',
    '  background: linear-gradient(160deg, #ffffff 0%, #e7f0fb 100%);',
    '  border: 1px solid #d3e1f2;',
    '  box-shadow: 0 6px 12px rgba(16,42,76,.16), 0 14px 26px rgba(16,42,76,.14), inset 0 2px 0 #ffffff, inset 0 -2px 0 rgba(171,194,222,.5);',
    '}',
    '#screen-home .hero-icon svg { width: 32px; height: 32px; }',
    '#screen-home .hero-title {',
    '  font-size: 22px; font-weight: 800; letter-spacing: .1px; color: #0a4b8c;',
    '  text-shadow: 0 1px 0 #ffffff, 0 2px 2px rgba(10,75,140,.14); margin-bottom: 8px;',
    '}',
    '#screen-home .hero-text { font-size: 14.5px; color: #5a6c80; margin-bottom: 22px; }',

    /* ---------- 3D-кнопка «Принять накладные» ---------- */
    '#screen-home .card.hero .btn-primary {',
    '  position: relative; min-height: 56px; border-radius: 16px; font-size: 16px; font-weight: 700; letter-spacing: .2px;',
    '  color: #ffffff; border: 1px solid #0b3f76;',
    '  background: linear-gradient(180deg, #2a7acb 0%, #0f5aa5 46%, #0a4b8c 100%);',
    '  box-shadow: 0 5px 0 #073a6e, 0 12px 22px rgba(10,75,140,.32), inset 0 1px 0 rgba(255,255,255,.35), inset 0 -1px 0 rgba(0,0,0,.18);',
    '  text-shadow: 0 1px 1px rgba(6,40,78,.45);',
    '  transform: translateY(0);',
    '  transition: transform .1s ease, box-shadow .1s ease, background .18s ease;',
    '}',
    '#screen-home .card.hero .btn-primary:hover { background: linear-gradient(180deg, #3185d8 0%, #1161b2 46%, #0a4b8c 100%); }',
    '#screen-home .card.hero .btn-primary:active {',
    '  transform: translateY(5px);',
    '  box-shadow: 0 0 0 #073a6e, 0 3px 8px rgba(10,75,140,.3), inset 0 2px 5px rgba(0,0,0,.28), inset 0 1px 0 rgba(255,255,255,.18);',
    '}',
    '#screen-home .card.hero .btn-primary:disabled { background: #c3cdd9; border-color: #b3c0ce; box-shadow: 0 3px 0 #aab7c6; text-shadow: none; }',

    /* ---------- Три карточки статуса ---------- */
    '#screen-home .features { gap: 12px; }',
    '#screen-home .card.feature {',
    '  position: relative; align-items: center; gap: 14px; padding: 13px 14px; border-radius: 20px;',
    '  border: 1px solid #dbe7f5;',
    '  background: linear-gradient(165deg, #ffffff 0%, #f5f9ff 55%, #eaf2fc 100%);',
    '  box-shadow: 0 2px 3px rgba(16,42,76,.07), 0 8px 18px rgba(16,42,76,.12), 0 18px 32px rgba(16,42,76,.10), inset 0 2px 0 rgba(255,255,255,.95), inset 0 -2px 0 rgba(186,205,228,.5);',
    '}',
    '#screen-home .card.feature > svg {',
    '  flex: none; width: 46px; height: 46px; padding: 11px; box-sizing: border-box; border-radius: 14px;',
    '  color: #0a4b8c; stroke-width: 1.7;',
    '  background: linear-gradient(160deg, #ffffff 0%, #e8f1fb 100%);',
    '  border: 1px solid #d6e3f3;',
    '  box-shadow: 0 4px 9px rgba(16,42,76,.16), 0 9px 18px rgba(16,42,76,.12), inset 0 2px 0 #ffffff, inset 0 -2px 0 rgba(171,194,222,.45);',
    '}',
    '#screen-home .feature-title { font-size: 15px; font-weight: 700; color: #16283c; }',
    '#screen-home .feature-text { color: #7b8ea3; font-size: 12.5px; }',
    '#screen-home .feature-status { margin-top: 7px; }',
    '#screen-home .feature-progress {',
    '  margin-top: 8px; height: 7px; border-radius: 999px;',
    '  background: #e3ecf6;',
    '  box-shadow: inset 0 1px 3px rgba(16,42,76,.22), inset 0 -1px 0 rgba(255,255,255,.7);',
    '}',
    '#screen-home .feature-progress-fill {',
    '  box-shadow: 0 0 8px rgba(26,143,69,.45), inset 0 1px 0 rgba(255,255,255,.45);',
    '}',
    '#screen-home .feature-progress-fill.is-bad { box-shadow: 0 0 8px rgba(198,40,40,.5), inset 0 1px 0 rgba(255,255,255,.4); }',

    /* ---------- Тёмная тема ---------- */
    'body.theme-dark #screen-home .card.hero,',
    'body.theme-dark #screen-home .card.feature {',
    '  border-color: #334155;',
    '  background: linear-gradient(165deg, #24344a 0%, #1e293b 60%, #1a2536 100%);',
    '  box-shadow: 0 2px 3px rgba(0,0,0,.3), 0 10px 22px rgba(0,0,0,.42), 0 22px 40px rgba(0,0,0,.35), inset 0 1px 0 rgba(255,255,255,.09), inset 0 -2px 0 rgba(0,0,0,.35);',
    '}',
    'body.theme-dark #screen-home .card.hero::before { background: linear-gradient(180deg, rgba(255,255,255,.10), rgba(255,255,255,0)); }',
    'body.theme-dark #screen-home .hero-icon,',
    'body.theme-dark #screen-home .card.feature > svg {',
    '  color: #8ec5ff; border-color: #3b4d66;',
    '  background: linear-gradient(160deg, #2c3e58 0%, #22314a 100%);',
    '  box-shadow: 0 4px 9px rgba(0,0,0,.4), 0 10px 18px rgba(0,0,0,.3), inset 0 1px 0 rgba(255,255,255,.12);',
    '}',
    'body.theme-dark #screen-home .hero-title { color: #8ec5ff; text-shadow: 0 1px 2px rgba(0,0,0,.5); }',
    'body.theme-dark #screen-home .hero-text,',
    'body.theme-dark #screen-home .feature-text { color: #94a8bf; }',
    'body.theme-dark #screen-home .feature-title { color: #eaf2fb; }',
    'body.theme-dark #screen-home .feature-progress { background: #132033; box-shadow: inset 0 1px 3px rgba(0,0,0,.55); }',
    'body.theme-dark #screen-home .card.hero .btn-primary { border-color: #0b3f76; }',

    '@media (max-width: 360px) {',
    '  #screen-home .hero-title { font-size: 20px; }',
    '  #screen-home .card.hero .btn-primary { min-height: 52px; font-size: 15px; }',
    '  #screen-home .card.feature > svg { width: 42px; height: 42px; padding: 10px; }',
    '}',

    '@media (prefers-reduced-motion: reduce) {',
    '  #screen-home .card.hero .btn-primary { transition: none; }',
    '}'
  ].join('\n');

  var st = document.createElement('style');
  st.id = 'home3dStyle';
  st.textContent = css;
  document.head.appendChild(st);

  window.__home3d.appliedAt = new Date().toISOString();
})();
