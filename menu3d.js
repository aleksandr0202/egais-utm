/* ЕГАИС Cloud — 3D-стиль бокового меню (стекло, неон, объёмные плитки).
   Отдельный скрипт: вставляет <style id="menu3dStyle"> и ничего не меняет
   в разметке, кроме заголовка «Меню» → «ЕГАИС Cloud».
   Подключается из last-order.js: loadScript('menu3dScript', 'menu3d.js?v=' + ASSET_VER). */
(function () {
  'use strict';

  var STYLE_ID = 'menu3dStyle';

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;

    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = [
      /* ---------- затемнение под меню ---------- */
      '.drawer-backdrop{background:rgba(4,10,20,.66)!important;-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px)}',

      /* ---------- панель: тёмное стекло ---------- */
      '.drawer-panel{',
      '  background:linear-gradient(160deg,#2b3543 0%,#18202c 52%,#0c1219 100%)!important;',
      '  border:1px solid rgba(255,255,255,.14)!important;',
      '  border-radius:26px!important;',
      '  box-shadow:0 28px 70px rgba(0,0,0,.62),0 0 0 1px rgba(255,255,255,.05) inset,inset 0 1px 0 rgba(255,255,255,.22)!important;',
      '  overflow:hidden!important;',
      '  padding:0 0 calc(10px + env(safe-area-inset-bottom)) 0!important;',
      '}',
      '.drawer-panel::before{display:none!important;content:none!important}',

      /* ---------- шапка меню ---------- */
      '.drawer-head{background:transparent!important;border-bottom:1px solid rgba(255,255,255,.09)!important;padding:16px 16px 12px!important}',
      '.drawer-title{',
      '  color:#eaf3ff!important;font-weight:800!important;letter-spacing:.4px;',
      '  font-size:17px!important;text-shadow:0 2px 10px rgba(80,160,255,.45)!important;',
      '}',
      '.drawer-head .modal-x{',
      '  width:38px!important;height:38px!important;border-radius:50%!important;',
      '  background:radial-gradient(circle at 35% 28%,#5a6779 0%,#2a3342 58%,#1a212c 100%)!important;',
      '  border:1px solid rgba(255,255,255,.2)!important;color:#eaf3ff!important;',
      '  box-shadow:0 5px 12px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.3)!important;',
      '  font-size:15px!important;line-height:1!important;',
      '}',
      '.drawer-head .modal-x:active{transform:translateY(1px) scale(.95)!important}',

      /* ---------- список пунктов ---------- */
      '.drawer-nav{padding:10px 12px 0!important;overflow-y:auto;-webkit-overflow-scrolling:touch}',
      '.drawer-group{margin:0 0 8px!important;border:0!important}',

      '.drawer-item{',
      '  display:block!important;width:100%!important;margin:0!important;padding:8px 12px 8px 8px!important;',
      '  border-radius:16px!important;text-align:left!important;',
      '  background:linear-gradient(180deg,rgba(255,255,255,.13) 0%,rgba(255,255,255,.045) 46%,rgba(0,0,0,.14) 100%)!important;',
      '  border:1px solid rgba(255,255,255,.15)!important;',
      '  box-shadow:0 7px 16px rgba(0,0,0,.48),inset 0 1px 0 rgba(255,255,255,.3),inset 0 -2px 4px rgba(0,0,0,.4)!important;',
      '  color:#f2f7ff!important;font-weight:700!important;font-size:14.5px!important;',
      '  text-shadow:0 1px 2px rgba(0,0,0,.6);',
      '  -webkit-tap-highlight-color:transparent;touch-action:manipulation;',
      '  transition:transform .12s ease,box-shadow .18s ease,background .18s ease;',
      '}',
      '.drawer-item:active{',
      '  transform:translateY(2px) scale(.985)!important;',
      '  box-shadow:inset 0 4px 10px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.12)!important;',
      '}',
      '.drawer-item .drawer-row{display:flex!important;align-items:center!important;gap:12px!important;width:100%!important}',
      '.drawer-item > span, .drawer-toggle > span{color:#f2f7ff!important}',

      /* ---------- 3D-плитка иконки с неоновым свечением ---------- */
      '.drawer-ico{',
      '  flex:none!important;width:46px!important;height:46px!important;border-radius:14px!important;',
      '  display:grid!important;place-items:center!important;padding:3px!important;',
      '  background:linear-gradient(150deg,#3b4657 0%,#1d2531 60%,#141a23 100%)!important;',
      '  box-shadow:0 6px 14px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.32),inset 0 -2px 5px rgba(0,0,0,.5),0 0 20px var(--mg-glow,rgba(80,160,255,.55))!important;',
      '  transition:box-shadow .2s ease,transform .12s ease;',
      '}',
      '.drawer-ico svg{display:block!important;width:38px!important;height:38px!important;border-radius:11px!important;filter:drop-shadow(0 0 7px var(--mg-glow,rgba(80,160,255,.6)))}',
      '.drawer-item:active .drawer-ico{transform:scale(.95)}',

      /* ---------- цвет свечения по пунктам ---------- */
      '#btnInvoices .drawer-ico{--mg-glow:rgba(64,150,255,.85)}',
      '#btnTariffs .drawer-ico{--mg-glow:rgba(255,180,45,.85)}',
      '#btnAiChat .drawer-ico{--mg-glow:rgba(150,95,255,.85)}',
      '#btnSupport .drawer-ico{--mg-glow:rgba(70,225,150,.8)}',
      '#btnShop .drawer-ico{--mg-glow:rgba(255,130,40,.9)}',
      '.drawer-nav > :first-child .drawer-ico{--mg-glow:rgba(255,130,40,.9)}',

      /* ---------- разделитель ---------- */
      '.drawer-sep{',
      '  height:1px!important;margin:10px 4px 12px!important;border:0!important;',
      '  background:linear-gradient(90deg,rgba(255,255,255,0),rgba(255,255,255,.24),rgba(255,255,255,0))!important;',
      '}',

      /* ---------- тёмная тема: те же цвета ---------- */
      'body.theme-dark .drawer-panel{background:linear-gradient(160deg,#2b3543 0%,#18202c 52%,#0c1219 100%)!important;border-color:rgba(255,255,255,.14)!important}',

      /* ---------- уменьшение движения ---------- */
      '@media (prefers-reduced-motion: reduce){.drawer-item,.drawer-ico{transition:none!important}}'
    ].join('\n');

    document.head.appendChild(st);
  }

  function renameTitle() {
    var t = document.querySelector('.drawer-title');
    if (t && t.textContent.trim() === 'Меню') t.textContent = 'ЕГАИС Cloud';
  }

  function start() {
    injectStyles();
    renameTitle();
    /* если меню перерисуется позже — заголовок поправим ещё раз */
    var d = document.getElementById('drawer');
    if (d && window.MutationObserver) {
      try {
        new MutationObserver(function () { injectStyles(); renameTitle(); })
          .observe(d, { childList: true, subtree: true });
      } catch (e) {}
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
