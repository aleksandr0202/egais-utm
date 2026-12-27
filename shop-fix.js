/* ЕГАИС Cloud — доработки магазина:
   1) компактная корзина (не на пол-экрана) + миниатюры товаров вместо эмодзи;
   2) актуальный статус заказа после возврата из банка — запрос shopOrderById,
      «Ожидает оплаты» больше не залипает;
   3) кнопка в админ-панели «Магазин — доступ»: выключает магазин у клиентов,
      у них — экран «Идут технические работы» с анимированной сценой.
   Подключается из last-order.js после shop-client.js. */
(function () {
  'use strict';
  if (window.__shopFixStarted) return;
  window.__shopFixStarted = true;

  var ORDERS_KEY   = 'egais_shop_orders';
  var ORDER_KEY    = 'egais_shop_order';
  var PRODUCTS_KEY = 'egais_products';
  var SESSION_KEY  = 'egais_admin_session';

  var apiUrlPromise = null;
  var adminCard = null;
  var closed = false;
  var refreshing = false;

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function readJson(key, def) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return def;
      var v = JSON.parse(raw);
      return v == null ? def : v;
    } catch (e) { return def; }
  }

  function writeJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }

  function fixImg(url) {
    var s = String(url == null ? '' : url);
    var m = /drive\.google\.com\/thumbnail\?[^#]*\bid=([A-Za-z0-9_-]{10,})/.exec(s);
    if (m) return 'https://drive.google.com/thumbnail?id=' + m[1] + '&sz=w400';
    return s;
  }

  /* ---------------- Сервер ---------------- */
  function apiUrl() {
    if (window.__shopApiUrl) return Promise.resolve(String(window.__shopApiUrl));
    if (!apiUrlPromise) {
      apiUrlPromise = fetch('shop.js', { cache: 'force-cache' })
        .then(function (r) { return r.text(); })
        .then(function (t) {
          var m = /DB_URL\s*=\s*'([^']+)'/.exec(t);
          if (m && m[1]) { window.__shopApiUrl = m[1]; return m[1]; }
          return '';
        })
        .catch(function () { return ''; });
    }
    return apiUrlPromise;
  }

  function apiPost(payload) {
    return apiUrl().then(function (url) {
      if (!url) return null;
      return fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
        redirect: 'follow'
      }).then(function (r) { return r.json(); }).catch(function () { return null; });
    });
  }

  /* ---------------- Стили ---------------- */
  function injectCss() {
    if ($('shopFixCss')) return;
    var st = document.createElement('style');
    st.id = 'shopFixCss';
    st.textContent = [
      /* --- Корзина компактнее --- */
      '#cartModal .modal-card{max-width:392px;width:calc(100% - 28px);max-height:70vh;border-radius:18px}',
      '#cartModal .modal-head{padding:9px 14px}',
      '#cartModal .modal-title{font-size:15px}',
      '#cartModal .modal-body{padding:8px 14px 12px}',
      '#cartModal .cart-row{padding:7px 0!important;gap:8px!important;font-size:12.5px!important;grid-template-columns:auto 1fr auto auto auto;align-items:center}',
      '#cartModal .cart-price{font-size:12.5px!important}',
      '#cartModal .cart-thumb{width:38px;height:38px;object-fit:contain;border-radius:9px;background:#1c222b;border:1px solid #3a424d;display:block}',
      '#cartModal .cart-emoji{width:38px;height:38px;display:grid;place-items:center;font-size:20px}',
      '#cartModal .cart-qbtn{width:26px!important;height:28px!important;font-size:16px!important}',
      '#cartModal .cart-del{width:28px!important;height:28px!important;font-size:13px!important}',
      '#cartModal .cart-total{margin-top:8px!important;padding-top:8px!important;font-size:14px!important}',
      '#cartModal .cart-total b{font-size:16px!important}',
      '#cartModal .cart-pay{margin-top:8px!important;padding:10px!important;border-radius:12px!important}',
      '#cartModal .cart-who{font-size:11.5px!important;margin:0 0 6px!important}',
      '#cartModal #cartPayBtn{min-height:42px!important;font-size:14.5px!important}',
      '#cartModal .shop-hint{padding:8px 4px!important;font-size:12.5px}',

      /* --- Экран «технические работы» --- */
      '#shopWorks{display:none;flex-direction:column;align-items:center;justify-content:center;padding:24px 16px 110px;text-align:center;color:#e6edf5}',
      '#screen-shop.shop-closed-on #shopWorks{display:flex}',
      '#screen-shop.shop-closed-on .shop-grid,#screen-shop.shop-closed-on .shop-top{display:none!important}',
      '.sw-svg{width:min(320px,86vw);height:auto;display:block;margin:0 auto 14px;filter:drop-shadow(0 10px 22px rgba(0,0,0,.5))}',
      '.sw-title{font-size:19px;font-weight:800;color:#f1f5f9;margin:0 0 6px;letter-spacing:.2px}',
      '.sw-sub{font-size:13.5px;color:#94a8bf;margin:0 0 16px;line-height:1.45}',
      '.sw-retry{min-height:44px;padding:0 22px;border-radius:12px;border:1px solid #4f86c6;background:linear-gradient(160deg,#2f7fd6 0%,#14508f 100%);color:#fff;font:inherit;font-size:14px;font-weight:700;cursor:pointer;box-shadow:0 2px 4px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.25)}',
      '.sw-retry:active{transform:translateY(1px) scale(.98)}',

      /* Анимация сцены */
      '@keyframes swSway{0%,100%{transform:rotate(-1.1deg)}50%{transform:rotate(1.1deg)}}',
      '.sw-human{transform-origin:104px 158px;animation:swSway 2.4s ease-in-out infinite}',
      '@keyframes swPee{0%{stroke-dashoffset:22}100%{stroke-dashoffset:0}}',
      '.sw-pee{stroke-dasharray:6 5;animation:swPee .55s linear infinite}',
      '@keyframes swBub{0%{transform:translateY(0);opacity:.9}100%{transform:translateY(-18px);opacity:0}}',
      '.sw-bub{animation:swBub 1.8s ease-out infinite}',
      '.sw-bub2{animation-delay:.6s}',
      '.sw-bub3{animation-delay:1.15s}',
      '@keyframes swBlink{0%,100%{opacity:.25}50%{opacity:1}}',
      '.sw-lamp{animation:swBlink 1.6s ease-in-out infinite}',
      '.sw-lamp2{animation-delay:.8s}',
      '@media (prefers-reduced-motion: reduce){.sw-human,.sw-pee,.sw-bub,.sw-lamp{animation:none}}'
    ].join('\n');
    document.head.appendChild(st);
  }

  /* ---------------- Миниатюры товаров в корзине ---------------- */
  function productThumb(id) {
    var list = readJson(PRODUCTS_KEY, []);
    if (!Array.isArray(list)) return '';
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (!p || String(p.id) !== String(id)) continue;
      var u = '';
      if (Array.isArray(p.images) && p.images.length) u = p.images[0];
      else if (p.image) u = p.image;
      return u ? fixImg(u) : '';
    }
    return '';
  }

  function decorateCart() {
    var body = $('cartBody');
    if (!body) return;
    var rows = body.querySelectorAll('.cart-row');
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var emojiBox = row.querySelector('.cart-emoji');
      if (!emojiBox || emojiBox.getAttribute('data-thumb') === '1') continue;

      var del = row.querySelector('[data-cart-del]');
      var id = del ? del.getAttribute('data-cart-del') : '';
      var src = id ? productThumb(id) : '';
      if (!src) continue;

      emojiBox.innerHTML = '<img class="cart-thumb" src="' + esc(src) + '" alt="">';
      emojiBox.setAttribute('data-thumb', '1');
    }
  }

  /* ---------------- Статус заказов: запрос по номеру ---------------- */
  function localOrderIds() {
    var ids = {};
    var arr = readJson(ORDERS_KEY, []);
    if (Array.isArray(arr)) {
      arr.forEach(function (o) { if (o && o.id) ids[String(o.id)] = true; });
    }
    var obj = readJson(ORDER_KEY, null);
    if (obj && obj.id) ids[String(obj.id)] = true;
    return Object.keys(ids);
  }

  function updateLocalStatus(id, status, paidAt) {
    var changed = false;

    var arr = readJson(ORDERS_KEY, []);
    if (Array.isArray(arr)) {
      arr.forEach(function (o) {
        if (o && String(o.id) === String(id) && o.status !== status) {
          o.status = status;
          if (paidAt) o.paidAt = paidAt;
          changed = true;
        }
      });
      if (changed) writeJson(ORDERS_KEY, arr);
    }

    var obj = readJson(ORDER_KEY, null);
    if (obj && String(obj.id) === String(id) && obj.status !== status) {
      obj.status = status;
      if (paidAt) obj.paidAt = paidAt;
      writeJson(ORDER_KEY, obj);
      changed = true;
    }

    /* Если открыто окно «Мои заказы» — обновим список */
    if (changed) {
      var btn = $('shopOrdersRefresh2');
      if (btn && !btn.disabled) {
        try { btn.click(); } catch (e) {}
      }
    }
  }

  function refreshOrdersStatus() {
    if (refreshing) return;
    var ids = localOrderIds();
    if (!ids.length) return;

    refreshing = true;
    var left = ids.length;

    ids.forEach(function (id) {
      apiPost({ action: 'shopOrderById', id: id }).then(function (res) {
        if (res && res.ok && res.order) {
          updateLocalStatus(res.order.id, res.order.status, res.order.paidAt || '');
        }
      }).then(function () {
        left--;
        if (left <= 0) refreshing = false;
      });
    });
  }

  /* ---------------- Экран технических работ ---------------- */
  function buildWorks() {
    if ($('shopWorks')) return;
    var shop = $('screen-shop');
    if (!shop) return;

    var box = document.createElement('div');
    box.id = 'shopWorks';
    box.innerHTML = '' +
      '<svg class="sw-svg" viewBox="0 0 300 190" fill="none" aria-hidden="true">' +
        '<defs>' +
          '<linearGradient id="swBg" x1="0" y1="0" x2="0" y2="190" gradientUnits="userSpaceOnUse">' +
            '<stop stop-color="#243040"/><stop offset="1" stop-color="#151b23"/>' +
          '</linearGradient>' +
          '<linearGradient id="swPorc" x1="0" y1="96" x2="0" y2="160" gradientUnits="userSpaceOnUse">' +
            '<stop stop-color="#ffffff"/><stop offset="1" stop-color="#cfdbe8"/>' +
          '</linearGradient>' +
        '</defs>' +
        '<rect x="0" y="0" width="300" height="190" rx="18" fill="url(#swBg)"/>' +
        /* плитка на стене */
        '<g stroke="#2c3a4c" stroke-width="1.5" opacity=".7">' +
          '<path d="M0 40h300M0 82h300M0 124h300"/><path d="M50 0v124M100 0v124M150 0v124M200 0v124M250 0v124"/>' +
        '</g>' +
        '<rect x="0" y="124" width="300" height="66" fill="#1a2230"/>' +
        /* лампочки */
        '<circle class="sw-lamp" cx="28" cy="20" r="4" fill="#ffcf5c"/>' +
        '<circle class="sw-lamp sw-lamp2" cx="46" cy="20" r="4" fill="#5cf08a"/>' +
        /* унитаз */
        '<g>' +
          '<rect x="196" y="96" width="46" height="26" rx="8" fill="url(#swPorc)"/>' +
          '<rect x="196" y="88" width="46" height="12" rx="5" fill="#eef5fb"/>' +
          '<path d="M182 128h78q10 0 10 12t-12 14h-64q-12-2-12-14z" fill="url(#swPorc)"/>' +
          '<path d="M190 154h62v8q0 6-6 6h-50q-6 0-6-6z" fill="#b9c8d8"/>' +
        '</g>' +
        /* человечек */
        '<g class="sw-human">' +
          '<rect x="92" y="118" width="12" height="36" rx="6" fill="#2f5f9e"/>' +
          '<rect x="108" y="118" width="12" height="36" rx="6" fill="#2f5f9e"/>' +
          '<rect x="88" y="150" width="18" height="8" rx="4" fill="#1d2b3d"/>' +
          '<rect x="106" y="150" width="18" height="8" rx="4" fill="#1d2b3d"/>' +
          '<path d="M86 80q16-8 32 0l6 42q-22 7-44 0z" fill="#3d8adf"/>' +
          '<path d="M114 92q16 2 26-6" stroke="#f0c39a" stroke-width="8" stroke-linecap="round"/>' +
          '<circle cx="102" cy="64" r="15" fill="#f0c39a"/>' +
          '<path d="M87 60q15-14 30 0-15-6-30 0z" fill="#3a2a1e"/>' +
          '<circle cx="108" cy="66" r="1.8" fill="#2a2118"/>' +
        '</g>' +
        /* струйка и пузырьки */
        '<path class="sw-pee" d="M140 96q14 6 22 12" stroke="#ffd54a" stroke-width="4" stroke-linecap="round"/>' +
        '<circle class="sw-bub" cx="172" cy="124" r="3.2" fill="#bfe3ff" opacity=".8"/>' +
        '<circle class="sw-bub sw-bub2" cx="184" cy="118" r="2.4" fill="#d9efff" opacity=".7"/>' +
        '<circle class="sw-bub sw-bub3" cx="164" cy="116" r="2" fill="#bfe3ff" opacity=".6"/>' +
      '</svg>' +
      '<div class="sw-title">Идут технические работы</div>' +
      '<div class="sw-sub">Магазин наполняется — загляните чуть позже</div>' +
      '<button type="button" class="sw-retry" id="swRetry">Проверить снова</button>';

    shop.appendChild(box);

    var retry = box.querySelector('#swRetry');
    if (retry) {
      retry.addEventListener('click', function () {
        loadState(true);
      });
    }
  }

  function applyClosed() {
    var shop = $('screen-shop');
    if (!shop) return;
    if (closed) shop.classList.add('shop-closed-on');
    else shop.classList.remove('shop-closed-on');
    renderAdminBtn();
  }

  function loadState(force) {
    if (!force && typeof closed === 'boolean' && closed) {
      applyClosed();
    }
    apiPost({ action: 'listProducts' }).then(function (res) {
      if (res && typeof res.shopClosed !== 'undefined') {
        closed = !!res.shopClosed;
        applyClosed();
      }
    });
  }

  /* ---------------- Админка: «Магазин — доступ» ---------------- */
  function renderAdminBtn() {
    if (!adminCard) return;
    var btn = adminCard.querySelector('#shopAccessBtn');
    var note = adminCard.querySelector('#shopAccessNote');
    if (!btn) return;

    if (closed) {
      btn.textContent = 'Включить магазин';
      btn.classList.remove('btn-danger');
      note.textContent = 'Сейчас магазин выключен — клиенты видят «Идут технические работы».';
      note.style.color = '#c62828';
    } else {
      btn.textContent = 'Остановить магазин (тех. работы)';
      note.textContent = 'Магазин открыт для клиентов.';
      note.style.color = '#1a8f45';
    }
  }

  function buildAdminCard() {
    if (adminCard) return;
    var shopCard = $('shopAdmin');
    if (!shopCard) return;

    var card = document.createElement('div');
    card.className = 'card';
    card.id = 'shopAccessAdmin';
    card.innerHTML = '' +
      '<div class="tg-head"><div>' +
        '<div class="tg-title">Магазин — доступ</div>' +
        '<div class="tg-sub">Выключите — клиенты увидят «Идут технические работы»</div>' +
      '</div></div>' +
      '<button type="button" class="btn btn-ghost btn-block btn-sm" id="shopAccessBtn">Загрузка…</button>' +
      '<p class="refresh-note" id="shopAccessNote" aria-live="polite"></p>';

    shopCard.parentNode.insertBefore(card, shopCard.nextSibling);
    adminCard = card;

    card.querySelector('#shopAccessBtn').addEventListener('click', toggleClosed);
    loadState(true);
    renderAdminBtn();
  }

  function toggleClosed() {
    var session = '';
    try { session = sessionStorage.getItem(SESSION_KEY) || ''; } catch (e) {}
    if (!session) return;

    var btn = adminCard && adminCard.querySelector('#shopAccessBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Сохраняем…'; }

    apiPost({ action: 'saveShopClosed', session: session, closed: !closed }).then(function (res) {
      if (btn) btn.disabled = false;
      if (res && res.ok) {
        closed = !!res.shopClosed;
        applyClosed();
        renderAdminBtn();
      } else {
        renderAdminBtn();
      }
    });
  }

  /* ---------------- Наблюдение ---------------- */
  function tick() {
    /* корзина открыта/перерисована — подставить миниатюры */
    decorateCart();

    /* магазин открыт — экран тех. работ на месте */
    var shop = $('screen-shop');
    if (shop && shop.classList.contains('is-active')) {
      buildWorks();
      if (!adminCard) loadState(false);
    }

    /* админка открыта — карточка «Магазин — доступ» */
    if (!adminCard) {
      var panel = $('adminPanel');
      if (panel && !panel.classList.contains('hidden') && $('shopAdmin')) {
        buildAdminCard();
        loadState(true);
      }
    }
  }

  function start() {
    injectCss();
    buildWorks();
    loadState(true);

    try {
      var obs = new MutationObserver(function () { decorateCart(); });
      obs.observe(document.body, { childList: true, subtree: true });
    } catch (e) {}

    setInterval(tick, 800);
    /* статус заказов — сразу после загрузки и далее периодически */
    setTimeout(refreshOrdersStatus, 1500);
    setInterval(refreshOrdersStatus, 12000);

    /* возврат из банка: ?paid=... — сразу проверяем */
    try {
      var p = new URLSearchParams(window.location.search);
      if (p.get('paid') || p.get('order')) {
        setTimeout(refreshOrdersStatus, 700);
        setTimeout(refreshOrdersStatus, 3000);
      }
    } catch (e) {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
