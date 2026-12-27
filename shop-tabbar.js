/* ЕГАИС Cloud — нижняя панель магазина: Поиск · Заказы · Корзина · Магазин.
   Окно «Мои заказы» теперь берёт статусы с сервера (action shopOrdersByClient),
   чтобы «Оплачено» из админки было видно и на телефоне, а не только локально.
   Подключается из last-order.js после shop.js. */
(function () {
  'use strict';

  var ORDER_KEYS = ['egais_shop_orders', 'egais_shop_order'];
  var CLIENT_KEY = 'egais_shop_client';
  var activeTab = 'shop';
  var lastOrders = [];
  var loadingOrders = false;
  var apiUrlPromise = null;

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function fmtPrice(n) {
    var v = Math.max(0, Math.round(Number(n) || 0));
    return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  }

  function fmtWhen(v) {
    if (!v) return '';
    var d = new Date(v);
    if (isNaN(d.getTime())) return String(v);
    try {
      return d.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
    } catch (e) { return String(v); }
  }

  /* ---------------- Сервер ---------------- */
  function clientId() {
    var id = '';
    try { id = localStorage.getItem(CLIENT_KEY) || ''; } catch (e) { id = ''; }
    if (!id) {
      id = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      try { localStorage.setItem(CLIENT_KEY, id); } catch (e) {}
    }
    return id;
  }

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
    if (document.getElementById('shopTabbarCss')) return;
    var st = document.createElement('style');
    st.id = 'shopTabbarCss';
    st.textContent = [
      /* верхний поиск скрыт, пока не нажата кнопка «Поиск» */
      'body.shop-open .shop-top{display:none}',
      'body.shop-open .shop-top.is-open{display:block;animation:stbDrop .22s ease both}',
      '@keyframes stbDrop{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:none}}',

      /* нижняя панель — компактная */
      '.shop-tabbar{position:fixed;left:50%;bottom:calc(8px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:70;display:flex;align-items:center;gap:2px;width:min(396px,calc(100% - 24px));padding:6px 6px 5px;border-radius:22px;background:rgba(28,33,40,.94);border:1px solid #3a424d;box-shadow:0 5px 18px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.07);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)}',
      'body:not(.shop-open) .shop-tabbar{display:none}',

      '.shop-tab{position:relative;flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;padding:3px 2px;border:0;background:none;color:#94a8bf;font:inherit;font-size:10.5px;font-weight:600;line-height:1.1;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation;transition:color .16s ease}',
      '.shop-tab svg{width:20px;height:20px;display:block;transition:transform .14s ease}',
      '.shop-tab:active svg{transform:scale(.9)}',
      '.shop-tab-label{padding:2px 9px;border-radius:999px;transition:background .18s ease,color .18s ease}',
      '.shop-tab.is-on{color:#fff}',
      '.shop-tab.is-on .shop-tab-label{background:#f1f5f9;color:#1e232a}',

      '.shop-tab-badge{position:absolute;top:-1px;right:calc(50% - 20px);min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:#e53935;color:#fff;font-size:10px;font-weight:800;display:none;place-items:center;box-shadow:0 0 0 2px #1c2128}',

      /* чтобы панель не перекрывала последние карточки */
      'body.shop-open #screen-shop .shop-grid{padding-bottom:96px}',

      /* окно «Мои заказы» */
      '#shopOrdersModal .modal-card{background:linear-gradient(165deg,#2b323b 0%,#1e232a 100%);border:1px solid #3a424d;color:#e6edf5;max-height:calc(100dvh - 24px);overflow:hidden;display:flex;flex-direction:column}',
      '#shopOrdersModal .modal-title{color:#f1f5f9}',
      '#shopOrdersModal .modal-head{border-bottom-color:#3a424d;background:transparent}',
      '#shopOrdersModal .modal-x{background:#2b323b;border-color:#3a424d;color:#cbd5e1}',
      '#shopOrdersModal .modal-body{overflow-y:auto;-webkit-overflow-scrolling:touch}',
      '.so2-row{display:flex;justify-content:space-between;gap:10px;padding:10px 0;border-bottom:1px solid #3a424d;font-size:13.5px;color:#e6edf5}',
      '.so2-row:last-child{border-bottom:0}',
      '.so2-k{color:#94a8bf;flex:none}',
      '.so2-v{font-weight:600;text-align:right;word-break:break-word}',
      '.so2-v.is-wait{color:#ffb86b}',
      '.so2-v.is-paid{color:#5fd98a}',
      '.so2-v.is-cancel{color:#ff8f8f}',
      '.so2-empty{text-align:center;color:#94a8bf;font-size:13.5px;padding:14px 6px}',
      '.so2-card{border:1px solid #3a424d;border-radius:14px;padding:4px 12px;margin-bottom:10px;background:rgba(255,255,255,.03)}',
      '.so2-refresh{width:100%;margin-top:6px;padding:10px;border-radius:12px;border:1px solid #3a424d;background:#2b323b;color:#cbd5e1;font:inherit;font-size:13px;font-weight:600;cursor:pointer}',
      '.so2-hint{font-size:12px;color:#94a8bf;text-align:center;margin:6px 0 0}',

      '@media (max-width:360px){.shop-tab{font-size:9.5px}.shop-tab svg{width:18px;height:18px}}',
      '@media (prefers-reduced-motion:reduce){.shop-tab svg,.shop-tab-label,.shop-top.is-open{transition:none;animation:none}}'
    ].join('\n');
    document.head.appendChild(st);
  }

  /* ---------------- Панель ---------------- */
  var ICONS = {
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.2-3.2"/></svg>',
    orders: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z"/><path d="M9 8h6M9 12h6"/></svg>',
    cart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h2.4l2.2 11.4a1.6 1.6 0 0 0 1.6 1.3h8.9a1.6 1.6 0 0 0 1.5-1.2L22 9H7.3"/><circle cx="11" cy="20.2" r="1.5"/><circle cx="18.2" cy="20.2" r="1.5"/></svg>',
    shop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5 5.4 5h13.2L20 9.5"/><path d="M4 9.5h16V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V9.5z"/><path d="M9.5 20v-6h5v6"/></svg>'
  };

  function buildTabbar() {
    if ($('shopTabbar')) return;
    var bar = document.createElement('nav');
    bar.className = 'shop-tabbar';
    bar.id = 'shopTabbar';
    bar.setAttribute('aria-label', 'Магазин');
    bar.innerHTML = '' +
      '<button type="button" class="shop-tab" data-tab="search">' + ICONS.search + '<span class="shop-tab-label">Поиск</span></button>' +
      '<button type="button" class="shop-tab" data-tab="orders">' + ICONS.orders + '<span class="shop-tab-label">Заказы</span></button>' +
      '<button type="button" class="shop-tab" data-tab="cart">' + ICONS.cart + '<span class="shop-tab-badge" id="shopTabBadge"></span><span class="shop-tab-label">Корзина</span></button>' +
      '<button type="button" class="shop-tab" data-tab="shop">' + ICONS.shop + '<span class="shop-tab-label">Магазин</span></button>';

    document.body.appendChild(bar);

    bar.addEventListener('click', function (e) {
      var b = e.target.closest('[data-tab]');
      if (!b) return;
      var tab = b.getAttribute('data-tab');

      if (tab === 'search') {
        var shop = $('screen-shop');
        var top = shop ? shop.querySelector('.shop-top') : null;
        if (top) {
          top.classList.toggle('is-open');
          if (top.classList.contains('is-open')) {
            setActive('search');
            var inp = $('shopSearch');
            if (inp) setTimeout(function () { inp.focus(); }, 60);
          } else {
            setActive('shop');
          }
        }
        return;
      }

      if (tab === 'orders') { setActive('orders'); openOrders(); return; }

      if (tab === 'cart') {
        setActive('cart');
        var c = $('shopCart');
        if (c) c.click();
        return;
      }

      if (tab === 'shop') { goShopHome(); return; }
    });

    setActive(activeTab);
    syncBadge();
  }

  /* «Магазин» — главная самого магазина: закрыть окна, спрятать поиск, наверх */
  function goShopHome() {
    ['shopModal', 'cartModal', 'shopOrdersModal'].forEach(function (id) {
      var m = $(id);
      if (m) m.classList.add('hidden');
    });
    document.body.style.overflow = '';

    var shop = $('screen-shop');
    var top = shop ? shop.querySelector('.shop-top') : null;
    if (top) top.classList.remove('is-open');

    setActive('shop');
    if (shop) {
      try { shop.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    try { window.scrollTo(0, 0); } catch (e) {}
  }

  function setActive(tab) {
    activeTab = tab || '';
    var bar = $('shopTabbar');
    if (!bar) return;
    var all = bar.querySelectorAll('.shop-tab');
    for (var i = 0; i < all.length; i++) {
      all[i].classList.toggle('is-on', all[i].getAttribute('data-tab') === activeTab);
    }
  }

  function syncBadge() {
    var b = $('shopTabBadge');
    var src = $('shopCartBadge');
    if (!b) return;
    var n = src && src.style.display !== 'none' ? String(src.textContent || '').trim() : '';
    b.textContent = n;
    b.style.display = n ? 'grid' : 'none';
  }

  /* ---------------- Заказы: локально + сервер ---------------- */
  function readOrders() {
    var out = [];
    for (var k = 0; k < ORDER_KEYS.length; k++) {
      try {
        var raw = localStorage.getItem(ORDER_KEYS[k]);
        if (!raw) continue;
        var v = JSON.parse(raw);
        if (Array.isArray(v)) out = out.concat(v);
        else if (v && typeof v === 'object') out.push(v);
      } catch (e) {}
    }
    return mergeOrders(out);
  }

  function orderKey(o) {
    return String(o.id || o.orderId || o.number || '');
  }

  /* Объединяем заказы по номеру: серверный статус важнее локального */
  function mergeOrders(list) {
    var byId = {};
    var out = [];
    (list || []).forEach(function (o) {
      if (!o) return;
      var k = orderKey(o);
      if (!k) return;
      if (!byId[k]) { byId[k] = o; out.push(o); return; }
      var a = byId[k];
      if (a.status !== 'paid' && o.status === 'paid') a.status = 'paid';
      if (o.paidAt && !a.paidAt) a.paidAt = o.paidAt;
    });
    return out;
  }

  function saveOrders(list) {
    try { localStorage.setItem(ORDER_KEYS[0], JSON.stringify(list)); } catch (e) {}
    try { localStorage.removeItem(ORDER_KEYS[1]); } catch (e) {}
  }

  function orderTotal(o) {
    if (o.total != null) return Number(o.total) || 0;
    if (o.sum != null) return Number(o.sum) || 0;
    if (o.amount != null) return Number(o.amount) || 0;
    var t = 0, items = o.items || o.products || [];
    for (var i = 0; i < items.length; i++) {
      t += (Number(items[i].price) || 0) * (Number(items[i].qty) || 1);
    }
    return t;
  }

  function statusView(s) {
    if (s === 'paid') return { text: 'Оплачено', cls: 'is-paid' };
    if (s === 'cancel') return { text: 'Отменён', cls: 'is-cancel' };
    return { text: 'Ожидает оплаты', cls: 'is-wait' };
  }

  function renderOrders(list) {
    var body = $('shopOrdersBody');
    if (!body) return;
    lastOrders = list || [];

    var head = '';
    if (!lastOrders.length) {
      body.innerHTML = '<div class="so2-empty">Заказов пока нет.<br>Добавьте товары в корзину и нажмите «Оплатить».</div>' + refreshBtn();
      return;
    }

    var sorted = lastOrders.slice().sort(function (a, b) {
      return new Date(b.createdAt || b.date || b.created || 0) - new Date(a.createdAt || a.date || a.created || 0);
    });

    head = sorted.map(function (o) {
      var st = statusView(o.status);
      var num = orderKey(o);
      return '' +
        '<div class="so2-card">' +
          '<div class="so2-row"><span class="so2-k">Заказ</span><span class="so2-v">' + esc(num) + '</span></div>' +
          '<div class="so2-row"><span class="so2-k">Дата</span><span class="so2-v">' + esc(fmtWhen(o.createdAt || o.date || o.created)) + '</span></div>' +
          '<div class="so2-row"><span class="so2-k">Сумма</span><span class="so2-v">' + fmtPrice(orderTotal(o)) + ' ₽</span></div>' +
          '<div class="so2-row"><span class="so2-k">Статус</span><span class="so2-v ' + st.cls + '">' + esc(st.text) + '</span></div>' +
          (o.paidAt ? '<div class="so2-row"><span class="so2-k">Оплачен</span><span class="so2-v">' + esc(fmtWhen(o.paidAt)) + '</span></div>' : '') +
        '</div>';
    }).join('');

    body.innerHTML = head + refreshBtn() + '<p class="so2-hint">Статус обновляется с сервера</p>';
  }

  function refreshBtn() {
    return '<button type="button" class="so2-refresh" id="shopOrdersRefresh2"' + (loadingOrders ? ' disabled' : '') + '>' +
      (loadingOrders ? 'Обновляем…' : 'Обновить статусы') + '</button>';
  }

  /* Запрос статусов с сервера по clientId */
  function syncOrdersFromServer() {
    if (loadingOrders) return Promise.resolve();
    loadingOrders = true;
    renderOrders(lastOrders);

    return apiPost({ action: 'shopOrdersByClient', clientId: clientId() }).then(function (res) {
      loadingOrders = false;
      if (res && res.ok && Array.isArray(res.orders)) {
        var merged = mergeOrders(readOrders().concat(res.orders));
        saveOrders(merged);
        renderOrders(merged);
      } else {
        renderOrders(lastOrders);
      }
    }, function () {
      loadingOrders = false;
      renderOrders(lastOrders);
    });
  }

  function openOrders() {
    var m = $('shopOrdersModal');
    if (!m) {
      m = document.createElement('div');
      m.className = 'modal hidden';
      m.id = 'shopOrdersModal';
      m.setAttribute('role', 'dialog');
      m.setAttribute('aria-modal', 'true');
      m.innerHTML = '' +
        '<div class="modal-backdrop" data-so2-close></div>' +
        '<div class="modal-card">' +
          '<div class="modal-head">' +
            '<h3 class="modal-title">Мои заказы</h3>' +
            '<button type="button" class="modal-x" data-so2-close aria-label="Закрыть">✕</button>' +
          '</div>' +
          '<div class="modal-body" id="shopOrdersBody"></div>' +
        '</div>';
      document.body.appendChild(m);
      m.addEventListener('click', function (e) {
        if (e.target.closest('[data-so2-close]')) closeOrders();
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !m.classList.contains('hidden')) closeOrders();
      });
    }

    renderOrders(readOrders());

    m.classList.remove('hidden');
    document.body.style.overflow = 'hidden';

    /* Сразу подтягиваем свежие статусы с сервера: админка могла поставить «Оплачено» */
    syncOrdersFromServer();
  }

  function closeOrders() {
    var m = $('shopOrdersModal');
    if (m) m.classList.add('hidden');
    document.body.style.overflow = '';
    setActive('shop');
  }

  /* ---------------- Наблюдение за открытием магазина ---------------- */
  function tick() {
    var shop = $('screen-shop');
    var open = shop && shop.classList.contains('is-active');
    if (open) {
      buildTabbar();
      syncBadge();
    }
  }

  function start() {
    injectCss();
    tick();

    var app = $('app') || document.body;
    var obs = new MutationObserver(tick);
    obs.observe(app, { attributes: true, subtree: true, attributeFilter: ['class'] });

    document.addEventListener('click', function (e) {
      var c = e.target.closest && e.target.closest('[data-buy], [data-modal-buy]');
      if (c) setTimeout(syncBadge, 30);

      if (e.target.closest && e.target.closest('#shopOrdersRefresh2')) {
        syncOrdersFromServer();
      }
    });
    document.addEventListener('egais-cart-change', function () { setTimeout(syncBadge, 20); });
    document.addEventListener('egais-cart-reset', function () { setTimeout(syncBadge, 20); });
    setInterval(tick, 1500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
