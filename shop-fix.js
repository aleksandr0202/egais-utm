/* ЕГАИС Cloud — доработки магазина:
   1) компактная корзина (не на пол-экрана) + миниатюры товаров вместо эмодзи;
   2) актуальный статус заказа после возврата из банка — запрос shopOrderById,
      «Ожидает оплаты» больше не залипает;
   3) кнопка в админ-панели «Магазин — доступ»: выключает магазин у клиентов,
      у них — экран «Идут технические работы» с новой 3D-сценой
      «Кот-кладовщик и башня коробок» (v2 — яркая, объёмная, смешная).
   Подключается из last-order.js после shop-client.js.

   ИСПРАВЛЕНО (v3): состояние «магазин выключен» (listProducts) запрашивается
   один раз, а не каждые 800 мс, пока открыт магазин — раньше это давало
   постоянный поток POST-запросов в Apps Script и сжигало квоту. */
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
  var stateLoaded = false;   /* состояние магазина уже спрашивали у сервера */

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
      '#shopWorks{display:none;flex-direction:column;align-items:center;justify-content:center;padding:20px 14px 110px;text-align:center;color:#e6edf5}',
      '#screen-shop.shop-closed-on #shopWorks{display:flex}',
      '#screen-shop.shop-closed-on .shop-grid,#screen-shop.shop-closed-on .shop-top{display:none!important}',
      '.sw-svg{width:min(340px,90vw);height:auto;display:block;margin:0 auto 10px;filter:drop-shadow(0 16px 30px rgba(0,0,0,.55))}',
      '.sw-title{font-size:20px;font-weight:900;letter-spacing:.3px;margin:0 0 6px;color:#f4f8ff;text-shadow:0 2px 14px rgba(80,160,255,.45)}',
      '.sw-sub{font-size:13.5px;color:#9fb6d0;margin:0 0 16px;line-height:1.45}',
      '.sw-retry{min-height:44px;padding:0 22px;border-radius:12px;border:1px solid #4f86c6;background:linear-gradient(160deg,#3f93ea 0%,#14508f 100%);color:#fff;font:inherit;font-size:14px;font-weight:700;cursor:pointer;box-shadow:0 3px 6px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.28)}',
      '.sw-retry:active{transform:translateY(1px) scale(.98)}',

      /* --- Анимации 3D-сцены --- */
      '@keyframes swStack{0%,100%{transform:rotate(-3.2deg)}50%{transform:rotate(3.2deg)}}',
      '.sw-stack{transform-origin:200px 62px;animation:swStack 2.4s ease-in-out infinite}',
      '@keyframes swCat{0%,100%{transform:translateY(0)}50%{transform:translateY(-3.5px)}}',
      '.sw-cat{animation:swCat 1.9s ease-in-out infinite}',
      '@keyframes swHop{0%,100%{transform:translateY(0) rotate(-6deg)}45%{transform:translateY(-16px) rotate(9deg)}}',
      '.sw-box{transform-origin:281px 162px;animation:swHop 1.5s cubic-bezier(.4,0,.4,1) infinite}',
      '@keyframes swTwinkle{0%,100%{opacity:.15;transform:scale(.7)}50%{opacity:1;transform:scale(1.2)}}',
      '.sw-star{transform-origin:center;animation:swTwinkle 1.6s ease-in-out infinite}',
      '.sw-star2{animation-delay:.45s}',
      '.sw-star3{animation-delay:.9s}',
      '@keyframes swTail{0%,100%{transform:rotate(-9deg)}50%{transform:rotate(11deg)}}',
      '.sw-tail{transform-origin:168px 140px;animation:swTail 1.4s ease-in-out infinite}',
      '@keyframes swLamp{0%,100%{opacity:.25}50%{opacity:1}}',
      '.sw-lamp{animation:swLamp 1.4s ease-in-out infinite}',
      '.sw-lamp2{animation-delay:.5s}',
      '.sw-lamp3{animation-delay:.9s}',
      '@keyframes swGlowPulse{0%,100%{opacity:.4}50%{opacity:.95}}',
      '.sw-glow{animation:swGlowPulse 2.6s ease-in-out infinite}',
      '@media (prefers-reduced-motion: reduce){.sw-stack,.sw-cat,.sw-box,.sw-star,.sw-tail,.sw-lamp,.sw-glow{animation:none}}'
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

  /* ---------------- Экран технических работ: сцена «Кот-кладовщик» ---------------- */
  function worksScene() {
    return '' +
'<svg class="sw-svg" viewBox="0 0 320 200" fill="none" aria-hidden="true">' +
  '<defs>' +
    '<linearGradient id="swBg" x1="0" y1="0" x2="0" y2="200" gradientUnits="userSpaceOnUse">' +
      '<stop stop-color="#1a2b45"/><stop offset="1" stop-color="#0c1320"/>' +
    '</linearGradient>' +
    '<radialGradient id="swSpot" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(160 70) rotate(90) scale(120 150)">' +
      '<stop stop-color="#4aa3ff" stop-opacity=".55"/><stop offset="1" stop-color="#4aa3ff" stop-opacity="0"/>' +
    '</radialGradient>' +
    '<linearGradient id="swFloor" x1="0" y1="146" x2="0" y2="200" gradientUnits="userSpaceOnUse">' +
      '<stop stop-color="#26374f"/><stop offset="1" stop-color="#121b2a"/>' +
    '</linearGradient>' +
    '<linearGradient id="swBoxA" x1="0" y1="0" x2="1" y2="1">' +
      '<stop stop-color="#ffd24a"/><stop offset="1" stop-color="#e07a12"/>' +
    '</linearGradient>' +
    '<linearGradient id="swBoxB" x1="0" y1="0" x2="1" y2="1">' +
      '<stop stop-color="#8fdcff"/><stop offset="1" stop-color="#2a72c9"/>' +
    '</linearGradient>' +
    '<linearGradient id="swBoxC" x1="0" y1="0" x2="1" y2="1">' +
      '<stop stop-color="#b6f07a"/><stop offset="1" stop-color="#3f9a2e"/>' +
    '</linearGradient>' +
    '<linearGradient id="swCat" x1="0" y1="90" x2="0" y2="170" gradientUnits="userSpaceOnUse">' +
      '<stop stop-color="#ffb866"/><stop offset="1" stop-color="#d96a1a"/>' +
    '</linearGradient>' +
    '<linearGradient id="swHelm" x1="0" y1="0" x2="1" y2="1">' +
      '<stop stop-color="#fff36b"/><stop offset="1" stop-color="#e09a00"/>' +
    '</linearGradient>' +
    '<radialGradient id="swEye" cx=".35" cy=".3" r=".8">' +
      '<stop stop-color="#ffffff"/><stop offset="1" stop-color="#cfe6ff"/>' +
    '</radialGradient>' +
  '</defs>' +

  /* фон, свет, плитка, пол */
  '<rect width="320" height="200" rx="18" fill="url(#swBg)"/>' +
  '<rect width="320" height="200" rx="18" fill="url(#swSpot)"/>' +
  '<g stroke="#2a3c58" stroke-width="1.1" opacity=".5">' +
    '<path d="M0 46h320M0 92h320"/>' +
    '<path d="M64 0v92M128 0v92M192 0v92M256 0v92"/>' +
  '</g>' +
  '<path d="M0 146h320v36a18 18 0 0 1-18 18H18A18 18 0 0 1 0 182z" fill="url(#swFloor)"/>' +
  '<path d="M0 146h320" stroke="#3d5578" stroke-width="2"/>' +

  /* серверная стойка на заднем плане */
  '<g opacity=".95">' +
    '<rect x="14" y="66" width="44" height="80" rx="8" fill="#1b3a61"/>' +
    '<rect x="20" y="73" width="32" height="13" rx="4" fill="#2c5f9b"/>' +
    '<rect x="20" y="91" width="32" height="13" rx="4" fill="#2c5f9b"/>' +
    '<rect x="20" y="109" width="32" height="13" rx="4" fill="#2c5f9b"/>' +
    '<circle class="sw-lamp" cx="26" cy="79" r="2.4" fill="#63f0a0"/>' +
    '<circle class="sw-lamp sw-lamp2" cx="26" cy="97" r="2.4" fill="#ffd24a"/>' +
    '<circle class="sw-lamp sw-lamp3" cx="26" cy="115" r="2.4" fill="#63f0a0"/>' +
  '</g>' +

  /* облачко-реплика */
  '<g class="sw-cat">' +
    '<path d="M8 30c0-9 8-15 17-15 6-6 17-6 24-1 9-4 19 2 19 10 6 1 10 6 10 11 0 7-6 11-14 11H22c-8 0-14-6-14-16z" fill="#ffffff" fill-opacity=".95"/>' +
    '<text x="52" y="38" font-size="10" font-weight="700" text-anchor="middle" fill="#1c3a5e" font-family="Arial, sans-serif">Куда всё влезает?!</text>' +
  '</g>' +

  /* стопка коробок над котом (качается) */
  '<g class="sw-stack">' +
    '<rect x="150" y="30" width="100" height="34" rx="6" fill="url(#swBoxB)"/>' +
    '<path d="M150 47h100" stroke="#ffffff" stroke-opacity=".22" stroke-width="2"/>' +
    '<rect x="163" y="8" width="74" height="24" rx="5" fill="url(#swBoxA)"/>' +
    '<path d="M200 8v24" stroke="#ffffff" stroke-opacity=".25" stroke-width="2"/>' +
    '<text x="200" y="25" font-size="9" font-weight="800" text-anchor="middle" fill="#3a2600" font-family="Arial, sans-serif">ТОВАРЫ</text>' +
  '</g>' +

  /* кот-кладовщик */
  '<g class="sw-cat">' +
    '<ellipse cx="200" cy="176" rx="46" ry="8" fill="#000000" opacity=".35"/>' +
    '<path class="sw-tail" d="M168 140c-18-4-26 6-22 18 3 8 12 8 16 2" stroke="#e08a34" stroke-width="7" stroke-linecap="round" fill="none"/>' +
    '<ellipse cx="200" cy="132" rx="38" ry="30" fill="url(#swCat)"/>' +
    '<ellipse cx="200" cy="140" rx="20" ry="16" fill="#ffe3c2" opacity=".55"/>' +
    '<rect x="178" y="152" width="16" height="18" rx="8" fill="#e08a34"/>' +
    '<rect x="206" y="152" width="16" height="18" rx="8" fill="#e08a34"/>' +
    '<path d="M172 122c-6-16 2-32 14-40" stroke="#e08a34" stroke-width="10" stroke-linecap="round" fill="none"/>' +
    '<path d="M228 122c6-16-2-32-14-40" stroke="#e08a34" stroke-width="10" stroke-linecap="round" fill="none"/>' +
    '<circle cx="200" cy="96" r="26" fill="url(#swCat)"/>' +
    '<path d="M180 78l-6-18 18 8z" fill="#e08a34"/>' +
    '<path d="M220 78l6-18-18 8z" fill="#e08a34"/>' +
    '<circle cx="190" cy="94" r="5.6" fill="url(#swEye)"/>' +
    '<circle cx="210" cy="94" r="5.6" fill="url(#swEye)"/>' +
    '<circle cx="191" cy="95" r="2.6" fill="#1e2a38"/>' +
    '<circle cx="211" cy="95" r="2.6" fill="#1e2a38"/>' +
    '<path d="M200 101l4 4-8 0z" fill="#c95a3a"/>' +
    '<path d="M200 105c0 3-4 5-7 4M200 105c0 3 4 5 7 4" stroke="#8a4a1e" stroke-width="1.4" stroke-linecap="round" fill="none"/>' +
    '<path d="M176 98h12M176 104h11M224 98h-12M224 104h-11" stroke="#ffffff" stroke-width="1.1" stroke-linecap="round" opacity=".75"/>' +
    '<path d="M172 82c0-16 12-28 28-28s28 12 28 28z" fill="url(#swHelm)"/>' +
    '<rect x="164" y="80" width="72" height="8" rx="4" fill="#f0b400"/>' +
    '<path d="M200 56v26" stroke="#ffffff" stroke-opacity=".35" stroke-width="3"/>' +
  '</g>' +

  /* выпавшая коробка прыгает */
  '<g class="sw-box">' +
    '<rect x="258" y="132" width="46" height="30" rx="5" fill="url(#swBoxC)"/>' +
    '<path d="M258 146h46" stroke="#ffffff" stroke-opacity=".25" stroke-width="2"/>' +
    '<path d="M281 132v30" stroke="#ffffff" stroke-opacity=".2" stroke-width="2"/>' +
  '</g>' +

  /* звёздочки и искры */
  '<g class="sw-star"><path d="M292 58l3 7 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z" fill="#ffe066"/></g>' +
  '<g class="sw-star sw-star2"><circle cx="146" cy="18" r="3" fill="#7fd0ff"/></g>' +
  '<g class="sw-star sw-star3"><circle cx="286" cy="96" r="2.6" fill="#ff9ad2"/></g>' +
  '<g class="sw-star sw-star2"><circle cx="134" cy="118" r="2.4" fill="#b6f07a"/></g>' +

  /* неоновая подсветка под коробками */
  '<ellipse class="sw-glow" cx="200" cy="66" rx="74" ry="16" fill="#4aa3ff" opacity=".5"/>' +
'</svg>';
  }

  /* ---------------- Экран технических работ ---------------- */
  function buildWorks() {
    if ($('shopWorks')) return;
    var shop = $('screen-shop');
    if (!shop) return;

    var box = document.createElement('div');
    box.id = 'shopWorks';
    box.innerHTML = '' +
      worksScene() +
      '<div class="sw-title">Идут технические работы</div>' +
      '<div class="sw-sub">Магазин наполняется — кот-кладовщик уже тащит коробки,<br>загляните чуть позже</div>' +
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

  /**
   * Спросить у сервера, выключен ли магазин.
   * force=true — спросить принудительно (кнопка «Проверить снова», админка).
   * force=false — только если ещё не спрашивали (stateLoaded) — чтобы не
   * слать POST каждые 800 мс, пока открыт магазин.
   */
  function loadState(force) {
    if (!force) {
      if (stateLoaded) { applyClosed(); return; }
    } else if (stateLoaded) {
      applyClosed();
    }

    stateLoaded = true;

    apiPost({ action: 'listProducts' }).then(function (res) {
      if (res && typeof res.shopClosed !== 'undefined') {
        closed = !!res.shopClosed;
        applyClosed();
      } else if (res === null) {
        /* нет связи — дадим шанс переспросить при следующем заходе */
        stateLoaded = false;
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

    /* магазин открыт — экран тех. работ на месте, состояние спрашиваем один раз */
    var shop = $('screen-shop');
    if (shop && shop.classList.contains('is-active')) {
      buildWorks();
      if (!stateLoaded) loadState(false);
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
