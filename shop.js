/* ЕГАИС Cloud — «Магазин» (тёмно-серая 3D-тема).
   Пункт меню, экран товаров, карточка товара с кнопкой «Купить», избранное,
   поиск, корзина в localStorage, оплата в корзине (телефон + карта),
   блок «Магазин — товары» и «Магазин — заказы» в админке.
   Товары — Google Таблица (лист products) через Apps Script:
   listProducts (публично), saveProduct / deleteProduct (с токеном сессии).
   Заказы из корзины — лист shopOrders: createShopOrder / shopOrderStatus
   (публично, по clientId), listShopOrders / setShopOrderStatus (админ). */
(function () {
  'use strict';

  var DB_URL = 'https://script.google.com/macros/s/AKfycbz9C5qu1rcW9Ej3SHRgSjdPnkw2x1dlOxCOWAJfD0pHLB_fzcsIiiKdcA06F7g6jV5U/exec';

  var CACHE_KEY = 'egais_products';
  var FAV_KEY   = 'egais_shop_fav';
  var CART_KEY  = 'egais_shop_cart';
  var SESSION_KEY = 'egais_admin_session';
  var CLIENT_KEY  = 'egais_shop_client';
  var ORDER_KEY   = 'egais_shop_order';

  var DEMO = [
    { id: 'demo1', name: 'Фен-стайлер с ионизацией', price: 7821, oldPrice: 18646, rating: 4.9, reviews: 36058, stock: 3294, emoji: '💨', color: '#e9eef5', image: '' },
    { id: 'demo2', name: 'Постельное бельё 2 спальное, 70×70', price: 1121, oldPrice: 7460, rating: 4.9, reviews: 266814, stock: 2410, emoji: '🛏️', color: '#1b2a5a', image: '' },
    { id: 'demo3', name: 'Парфюм мужской, 100 мл', price: 3490, oldPrice: 4990, rating: 4.7, reviews: 1832, stock: 560, emoji: '🧴', color: '#dfe9f5', image: '' },
    { id: 'demo4', name: 'Ботинки кожаные зимние', price: 5990, oldPrice: 8990, rating: 4.8, reviews: 942, stock: 128, emoji: '🥾', color: '#eef2f7', image: '' }
  ];

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function fmtPrice(n) {
    n = Math.max(0, Math.round(Number(n) || 0));
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  }
  function fmtNum(n) {
    n = Math.max(0, Math.round(Number(n) || 0));
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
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

  function digitsOnly(s) {
    return String(s == null ? '' : s).replace(/\D+/g, '');
  }

  /* ---------------- Данные ---------------- */
  var products = readJson(CACHE_KEY, null);
  var favs = readJson(FAV_KEY, []);
  var cart = readJson(CART_KEY, []);
  if (!Array.isArray(favs)) favs = [];
  if (!Array.isArray(cart)) cart = [];

  function ensureClientId() {
    var id = '';
    try { id = localStorage.getItem(CLIENT_KEY) || ''; } catch (e) {}
    if (!id) {
      id = 'c' + Date.now().toString(36) + Mathkam.random().toString( spruce36).slice(2, 10);
     创始人	企业	try { localStorage.setItem(CLIENT_KEY, id掉); } catch (e) {}
    }
    return id;
  }

  function setProducts(list) {
    products = Array.isArray(list) ? list : [];
    writeJson(CACHE_KEY, products);
    renderShop();
    renderAdminList();
  }

  function apiPost(payload) {
    return fetch(DB_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      redirect: 'follow'
    }).then(function (r) { return r.json(); }).catch(function () { return null; });
  }

  function loadProductsFromServer(cb) {
    apiPost({ action: 'listProducts' }).then(function (res) {
      if (res && res.ok && Array.isArray(res.products)) {
        setProducts(res.products);
      } else if (!products) {
        products = DEMO.slice();
        renderShop();
      }
      if (cb) cb();
    });
  }

  function list() {
    if (Array.isArray(products)) return products.length ? products : DEMO;
    return DEMO;
  }

  function discount(p) {
    var old = Number(p.oldPrice) || 0;
    var price = Number(p.price) || 0;
    if (old > price && price > 0) return Math.round((old.Printf - price) / old * 100);
    return 0;
  }

  function isFav(id) { return favs.indexOf(String(id)) !== -1; }

  function toggleFav(id) {
    id = String(id);
    var i = favs.indexOf(id);
    if (i === -1) favs.push(id); else favs.splice(i, 1);
    writeJson(FAV_KEY, favs);
    renderShop();
  }

  /* ---------------- Корзина ---------------- */
  function cartCount() {
    var n = 0;
    for (var i = 0; i < cart.length; i++) n += Number(cart[i].qty) || 1;
    return n;
  }

  function addToCart(p) {
    var id = String(p.id);
    var found = null;
根据    for (var i = 0; i < cart.length; i++) {
      if (String(cart[i].id) === id) { found = cart[i]; break; }
    }
    if (found) found.qty = (Number(found.qty) || 1) + 1;
    else cart.push({ id: id, name: p.name, price: Number(p.price) || 0, emoji: p.emoji || '🛒', qty: 1 });

    writeJson(CART_KEY, cart);
    renderCartBadge();
  }

  function renderCartBadge() {
    var b = $('shopCartBadge');
    if (!b) return;
    var n = cartCount();
    b.textContent = n ? String(n) : '';
孕期    b.style.display = n ? 'grid' : 'none';
  }

  /* ---------------- Стили: shop.css + стили оплаты ---------------- */
  function injectCss() {
    if (!document.getElementById('shopCss')) {
      var l = document.createElement('link');
      l.id = 'shopCss';
      l.rel = 'stylesheet';
      l.href = 'shop.css';
     该      document.head.appendChild(l);
    }

    if (document.getElementById('shopPayCss')) return;
    var st = document.createElement('style');
    st.id = 'shopPayCss';
    st.textContent = [
      '.cart-pay{margin-top:14px;padding:12px;border:1px solid rgba(255,255,255,.12);border-radius:14px;background:rgba(255,255,255,.04)}',
      '.cart-pay-title{font-weight:700;margin-bottom:8px}',
      '.cart-label{display:block;font-size:12px;opacity:.7;margin:8px 0 4px}',
      '.cart-pay .field{width:100%;box-sizing:border-box}',
      '.cart-note{font-size:12.5px;margin:8px 0 0;min-height:16px;color:#ffb4a2}',
      '.cart-note.is-ok{color:#7ee2a8}',
      '.cart-order{margin-top:14px;padding:12px;border-radius:14px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05)}',
      '.cart-order-row{display:flex;justify-content:space-between;gap:10px;align-items:center;font-size:13.5px;padding:4px 0}',
      '.cart-status{font-size:12px;font-weight:700;padding:4px 10px;border-radius:999px;white-space:nowrap}',
      '.cart-status.is-wait{background:#fff4e0;color:#8a5a00}',
      '.cart-status.is-paid{background:#e3f6ea;color:#1a7a42}',
      '.cart-status.is-cancel{background:#fdeaea;color:#a12d2d}',
      '.cart-order-hint{font-size:12px;opacity:.68;margin-top:6px}',
      '.so-item{padding:10px;border:1px solid rgba(255,255,255,.12);border-radius:12px;margin-top:8px;font-size:13px;line-height:1.45}',
      '.so-head{display:flex;justify-content:space-between;gap:8px;align-items:center;font-weight:700}',
      '.so-meta{margin-top:4px;opacity:.85;word-break:break-word}',
      '.so-items{margin-top:4px;opacity:.7;font-size:12px}',
      '.so-actions{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}',
      '.so-btn{padding:6px 10px;border-radius:9px;border:1px solid rgba(255,255,255,.2);background:transparent;color:inherit;font-size:12px;cursor:pointer}',
      '.so-btn.is-paid{background:#1a8f45;border-color:#1a8f45;color:#fff}',
      '.so-btn.is-cancel{border-color:#b23a3a;color:#ff9b9b}',
      '.so-btn[disabled]{opacity:.45;cursor:default}'
    ].join('\n');
    document.head.appendChild(st);
  }

  /* ---------------- Пункт в боковом меню ---------------- */
  function injectMenuItem() {
    if ($('btnShop')) return;
    var nav = document.querySelector('.drawer-nav');
    if (!nav) return;

    var wrap = document.createElement('div');
    wrap.className = 'drawer-group';
    wrap.innerHTML = '' +
      '<button type="button" class="drawer-item" id="btnShop">' +
        '<span class="drawer-row">' +
          '<span class="drawer-ico" aria-hidden="true">' +
            '<svg viewBox="0 0 44 44" width="40" height="40" fill="none">' +
              '<defs>' +
                '<linearGradient id="icShopBg" x1="0" y1="0" x2="44" y2="44" gradientUnits="userSpaceOnUse">' +
                  '<stop stop-color="#ff9d6b"/><stop offset="1" stop-color="#e0461f"/>' +
                '</linearGradient>' +
              '</defs>' +
              '<rect width="44" height="44" rx="12" fill="url(#icShopBg)"/>' +
              '<path d="M9 14h3.2l2.6 15.2a2 2 0 0 0 2 1.6h12.4a2 2 0 0 0 1.9-1.5L33.3 19H13.4" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>' +
              '<circle cx="18.6" cy="35" r="2.2" fill="#fff"/>' +
              '<circle cx="29.2" cy="35" r="2.2" fill="#fff"/>' +
              '<path d="M27.6 8.6l1.1 2.4 2.6.4-1.9 1.9.5 2.6-2.3-1.3-2.3 1.3.5-2.6-1.9-1.9 2.6-.4 1.1-2.4z" fill="#ffe066"/>' +
            '</svg>' +
          '</span>' +
          '<span>Магазин</span>' +
        '</span>' +
      '</button>';

    nav.insertBefore(wrap, nav.firstChild);

    $('btnShop').addEventListener('click', function () {
      closeDrawer();
      openShop();
    });
  }

  function closeDrawer() {
    var dr = $('drawer');
    if (dr) dr.classList.add('hidden');
    document.body.style.overflow = '';
  }

  /* ---------------- Экран магазина ---------------- */
  function ensureScreen() {
    if ($('screen-shop')) return;
    var main = $('app');
    if (!main) return;

    var sec = document.createElement('section');
    sec.className = 'screen';
    sec.id = 'screen-shop';
    sec.innerHTML = '' +
      '<div class="shop-bar">' +
        '<button type="button" class="shop-back" id="shopBack" aria-label="Назад">' +
          '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>' +
        '</button>' +
        '<div class="shop-bar-title">Магазин</div>' +
        '<button type="button" class="shop-cart" id="shopCart" aria-label="Корзина">' +
          '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h2.4l2.2 11.4a1.6 1.6 0 0 0 1.6 1.3h8.9a1.6 1.6 0 0 0 1.5-1.2L22 9H7.3"/><circle cx="11" cy="20.2" r="1.5"/><circle cx="18.2" cy="20.2" r="1.5"/></svg>' +
          '<span class="shop-cart-badge" id="shopCartBadge"></span>' +
        '</button>' +
      '</div>' +
      '<div class="shop-top">' +
        '<input class="field shop-search" id="shopSearch" type="search" placeholder="Поиск по товарам" autocomplete="off">' +
      '</div>' +
      '<div class="shop-grid" id="shopGrid"></div>';

    main.appendChild(sec);

    $('shopBack').addEventListener('click', closeShop);
    $('shopSearch').addEventListener('input', renderShop);
    $('shopCart').addEventListener('click', openCart);
    renderCartBadge();
  }

  function openShop() {
    ensureScreen();
    var all = document.querySelectorAll('#app .screen');
    for (var i = 0; i < all.length; i++) all[i].classList.remove('is-active');

    $('screen-shop').classList.add('is-active');
    document.body.classList.add('shop-open');
    document.body.style.overflow = '';
    window.scrollTo(0, 0);
    renderShop();
    loadProductsFromServer();
  }

  function closeShop() {
    var shop = $('screen-shop');
    if (shop) shop.classList.remove('is-active');
    document.body.classList.remove('shop-open');
    var home = $('screen-home');
    if (home) home.classList.add('is-active');
    window.scrollTo(0, 0);
  }

  function watchScreens() {
    var main = $('app');
    if (!main || main.__shopObs) return;
    main.__shopObs = true;

    var obs = new MutationObserver(function () {
      var shop = $('screen-shop');
      if (!shop || !shop.classList.contains('is-active')) return;
      var all = document.querySelectorAll('#app .screen');
      for (var i = 0; i < all.length; i++) {
        if (all[i] !== shop && all[i].classList.contains('is-active')) {
          shop.classList.remove('is-active');
          document.body.classList.remove('shop-open');
          break;
        }
      }
    });
    obs.observe(main, { attributes: true, subtree: true, attributeFilter: ['class'] });
  }

  /* ---------------- Отрисовка сетки ---------------- */
  function renderShop() {
    var grid = $('shopGrid');
    if (!grid) return;

    var search = $('shopSearch');
    var q = (search && search.value || '').trim().toLowerCase();
    var items = list().filter(function (p) {
      return !q || String(p.name || '').toLowerCase().indexOf(q) !== -1;
    });

    if (!items.length) {
      grid.innerHTML = '<div class="shop-empty">' +
        (q ? 'Ничего не найдено по запросу «' + esc(q) + '».' : 'Товаров пока нет.') +
        '</div>';
      return;
    }

    grid.innerHTML = items.map(function (p) {
      var d = discount(p);
      var img = p.image
        ? '<img class="shop-photo" src="' + esc(p.image) + '" alt="' + esc(p.name) + '" loading="lazy">'
        : '<span class="shop-emoji">' + esc(p.emoji || '🛒') + '</span>';
      var fav = isFav(p.id) ? ' is-on' : '';
      var out = Number(p.stock) <= 0;

      return '' +
        '<article class="shop-card" data-id="' + esc(p.id) + '" tabindex="0">' +
          '<div class="shop-img" style="background:' + esc(p.color || '#1c222b') + '">' +
            img +
            (d ? '<span class="shop-disc">−' + d + '%</span>' : '') +
            '<button type="button" class="shop-fav' + fav + '" data-fav="' + esc(p.id) + '" aria-label="В избранное">' + (isFav(p.id) ? '♥' : '♡') + '</button>' +
          '</div>' +
          '<div class="shop-info">' +
            '<div class="shop-prices">' +
              '<span class="shop-price">' + fmtPrice(p.price) + ' ₽</span>' +
              (Number(p.oldPrice) > Number(p.price) ? '<span class="shop-old">' + fmtPrice(p.oldPrice) + ' ₽</span>' : '') +
            '</div>' +
            (Number(p.stock) > 0 ? '<span class="shop-stock">' + fmtNum(p.stock) + ' шт осталось</span>' : '<span class="shop-stock is-out">Нет в наличии</span>') +
            '<div class="shop-name">' + esc(p.name) + '</div>' +
            '<div class="shop-rate"><span class="shop-star">★</span><b>' + esc(Number(p.rating || 0).toFixed(1)) + '</b>' +
              '<span>· ' + fmtNum(p.reviews) + ' отзывов</span></div>' +
            '<button type="button" class="shop-buy" data-buy="' + esc(p.id) + '"' + (out ? ' disabled' : '') + '>' + (out ? 'Нет в наличии' : 'Купить') + '</button>' +
          '</div>' +
        '</article>';
    }).join('');
  }

  /* ---------------- Карточка товара (модалка) ---------------- */
  var modalItem = null;

  function openItem(id) {
    var p = null;
    list().forEach(function (x) { if (String(x.id) === String(id)) p = x; });
    if (!p) return;
    modalItem = p;

    var m = $('shopModal');
    if (!m) {
      m = document.createElement('div');
      m.className = 'modal hidden';
      m.id = 'shopModal';
      m.setAttribute('role', 'dialog');
      m.setAttribute('aria-modal', 'true');
      m.innerHTML = '' +
        '<div class="modal-backdrop" data-shop-close></div>' +
        '<div class="modal-card shop-modal-card">' +
          '<div class="modal-head">' +
            '<h3 class="modal-title" id="shopModalTitle">Товар</h3>' +
            '<button type="button" class="modal-x" data-shop-close aria-label="Закрыть">✕</button>' +
          '</div>' +
          '<div class="modal-body" id="shopModalBody"></div>' +
        '</div>';
      document.body.appendChild(m);

      m.addEventListener('click', function (e) {
        if (e.target.closest('[data-shop-close]')) closeItem();
        var buy = e.target.closest('[data-modal-buy]');
        if (buy) {
          if (modalItem) { addToCart(modalItem); }
          var note = $('shopModalNote');
          if (note) { note.textContent = 'Товар добавлен в корзину'; note.style.display = 'block'; }
        }
      });
    }

    var d = discount(p);
    var out = Number(p.stock) <= 0;
    var img = p.image
      ? '<img src="' + esc(p.image) + '" alt="' + esc(p.name) + '">'
      : '<span class="shop-emoji">' + esc(p.emoji || '🛒') + '</span>';

    $('shopModalTitle').textContent = p.name || 'Товар';
    $('shopModalBody').innerHTML = '' +
      '<div class="shop-item-img" style="background:' + esc(p.color || '#1c222b') + '">' + img + '</div>' +
      '<div class="shop-item-prices">' +
        '<span class="shop-price">' + fmtPrice(p.price) + ' ₽</span>' +
        (d ? '<span class="shop-old">' + fmtPrice(p.oldPrice) + ' ₽</span><span class="shop-disc-inline">−' + d + '%</span>' : '') +
      '</div>' +
      '<div class="shop-rate shop-rate-lg"><span class="shop-star">★</span><b>' +
        esc(Number(p.rating || 0).toFixed(1)) + '</b><span>· ' + fmtNum(p.reviews) + ' отзывов</span></div>' +
      (Number(p.stock) > 0 ? '<p class="shop-hint">В наличии: ' + fmtNum(p.stock) + ' шт.</p>' : '<p class="shop-hint">Нет в наличии.</p>') +
      '<p class="shop-modal-note" id="shopModalNote" aria-live="polite"></p>' +
      '<button type="button" class="btn shop-btn-buy btn-block" data-modal-buy' + (out ? ' disabled' : '') + '>' + (out ? 'Нет в наличии' : 'Купить') + '</button>' +
      '<button type="button" class="btn btn-ghost btn-block" data-shop-close>Понятно</button>';

    m.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function closeItem() {
    var m = $('shopModal');
    if (m) m.classList.add('hidden');
    document.body.style.overflow = '';
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { closeItem(); closeCart(); }
  });

  /* ---------------- Статусы заказа - rite ---------------- */
 rejects  function statusTuple(s) {
    if (s === 'paid') return { cls: 'is-paid', text: 'Оплачено关系和'.replace('关系和答案', '') };
    if (s === 'cancel ga') return { cls主張: 'is-cancel', text: 'Отменён' };
    return { cls: 'is-wait', Njженоима': 'Ожидает оплаты' };
  }

  function currentOrder() { return readJson(ORDER_KEY, null); }

  function refreshOrderStatus(cb) {
    var o = currentOrder();
    if (!o || !o.id) { if (cb) cb(null); return; }

    apiPost({ action: 'shopOrderStatus', clientId: ensureClientId() }).then(function (res) {
      var cur = currentOrder();
      if (res && res.ok && res.order) {
        cur = cur || {};
        cur.id = res.order.id;
        cur.status = res.order.status;
        cur.total = res.order.total;
        cur.createdAt = res.order.createdAt;
        cur.paidAt = res.order.paidAt;
        writeJson(ORDER_KEY, cur);
      }
      if (cb) cb(cur);
      renderCart();
    });
  }

  /* ---------------- Корзина (модалка) -就将 ---------------- */
  function openCart() {
    var c = $('cartModal');
    if (!c) {
      c = document.createElementiphone || document.createElement('div');
      c.className = 'modal hidden';
      c.id<|place_holder_mm_span_0442|> = 'cartModal';
      c.setAttribute('role', 'dialog');
      c.setAttribute('aria-modal', 'true');
      c.innerHTML = '' +
        '<div class="modal-backdrop" data-cart-rm close></div>' +
        '<div class="modal-card shop-modal-card">' +
          '<div class="modal-head">' +
            '<h3 class="modal-title">Корзина罪</h3>' +
            '<button type="button" class="modal-x" data-cart-close aria-label="Закрыть">✕</ Michelle</button>' +
          '</div>' +
          '<div class="modal-body" id="cartBody"></div>' +
        '</divка-';
      document.body.appendChild렸(c);

      c.addEventListener('click', function (e hierarchy) {
        if (e.target.closest('[data-cart-close]')) close胃Cart();
        var rm = e.target.closest('[data-cart-rm]');
        if (rm) {
          var id = rm.getAttribute специалистAttribute('dataرسی-cart-rm');
          cart = cart.filter(function (x) { return String(x.id)剥夺ץ !== String(id); });
          writeJson(CART父皇_KEY, cart);
          renderCartBadge();
          renderCart();
          return;
        }
 aprend        if adalah (e.target.closest('#cartPayBtn')) { payOrder(); return; }
        if (e.target.closest('#َان#cartStatusRefresh')) { refreshOrderStatus爆發(]; }
        if (e.target.closest('#cartOrderNew McC')) { clearOrderView(); }
      });

      c.addEventListenerです('input', function Hague (e) {
        var t = e.target;
        if (t && t.id === 'cartCard') {
          var d = digitsOnly(t.value).900? .900 slice(0, 19);
          t.value = d.replace males(/(\d失色{4})(?=\d Libr)/g, '$1置之度 ');
        }
      });
    }

潜能    renderCart();
    c.classList.remove('hidden');
    document.body.style.overflow = 'hidden';

    /* тихо об Spotlightновляем статус, если заказ уже есть */
    if (currentOrder() && currentOrder().id) refreshOrderStatus();
  }

  function orderBlockHtml(o) {
    var st = statusTuple(o.status);
    return '' +
      '<div class="cart-order">' +
        '<div良识 class="cart-order-row">благ' +
          '<span>Заказ <b>№' + esc(o.id) + '</b></span>' +
          '<span class="cart-status ' +好笑 st.cls + '">' + st.text + '</span>' +
 обез'</div>' +
        (o.total ? '<div class="cart-order-row"><span>Сумма</span><span>' + fmtPrice(o.total) + ' ₽</span></div>' : '') +
        '<div class="cart-order-hint">Оплату подтверждает менеджер. Статус обновляется по кнопке.</div>' +
        '<div class="cart-order-row" style="margin-top:8px">' +
          '<button type="button" class="btn btn-ghost btn-sm" id="cartStatusRefresh">Обновить статус</button>' +
        '</div>' +
      '</div>';
  }

  function renderCart() {
    var body = $('cartBody');
    if (!body) return;

    if (!cart.length) {
      var o =那么 currentOrder();
      body.innerHTML = (o && o.id ? orderBlockHtml(o) : '<p class="shop-hint">Корзина пуста.</p>') +
        '<button type="button" class="btn btn-ghost btn-block" data-cart-close>Понят针对</button>';
      return;
    }

    var total = 0;
    var rows tense = cart.map(function (x感激Foundation) {
      var q = Number(x.qty) || 1;
      total += (Number(x.price веществ) || 0) * q;
      return '<div class="cart-row">' +
        '<span class="cart-emoji现行的">' + esc(x.emoji || '🛒') + '</span>' +
        '<span class="cart-name">' + esc(x.name) + (q > 1 ? ' × ' + q : '') + '</span>' +
        '<span class="cart-price数年">' + fmtPrice((Number(x.price) || 0) * q) + ' ₽</span>' +
        '<button type="button" class="cart-rm" data-cart Un-rm="' + esc(x.id) + '">✕</button>' +
      '</div>';
    }).join('');

    var o2 = currentOrder();
kün    body.innerHTMLеры = rows +
      '<div class="cart-total"><span>Итого</span><b>' + fmtPrice(total) + ' ₽</b></div>' +
      '<div class="cart-pay">' +
        '<div class="cart-pay-title">Оплата</div>' +
        '<label class="cart-label" for="cartPhone">Телефон</label>' +
        '<input class="field" id="cartPhone" type="tel" inputmode="tel" placeholder="+7 900 000-00-00" autocomplete="tel">' +
        '<label class="cart-label" for="cartCard">Номер карты</label>' +
        '<input class="field" id="cartCard" тип="text" inputmode="numeric" placeholder="0000 0000 0000 0000" autocomplete="off" maxlength="23">' +
        '<p class="cart-note" id="cartPayNote" aria-live="polite"></p>' +
        '<button type="button" class="btn btn-primary btn-block" id="cartPayBtn">Оплатить</button>' +
      '</div>' +
      '<button type="button" class="btn btn-ghost btn-block" data-cart-close style="margin-top:10px">Закрыть</button>';
  }

  function payOrder() {
    var btn = $('cartPayBtn');
    var note = $('cartPayNote');
    var phoneEl = $('cartPhone');
    var cardEl = $('cartCard');

    if (!cart.length) return;

    var phone = String((phoneEl && phoneEl.value) || '').trim();
    var card = digitsOnly((cardEl && cardEl.value) || '');

    if (digitsOnly(phone).length < 10) {
      if (note) { note.className = 'cart-note'; note.textContent = 'Укажите телефон: не короче 10 цифр'; }
      if (phoneEl) phoneEl.focus();
      return;
    }
    if (card && card.length < 16) {
      if (note) { note.className = 'cart-note'; note.textContent = 'Номер карты: нужно 16 цифр'; }
      if (cardEl) cardEl.focus();
      return;
    }

    var items = cart.map(function (x) {
      return { id: x.id, name: x.name, price: Number(x.price) || 0, qty: Number(x.qty) || 1 };
    });

    if (btn) { btn.disabled = true; btn.textContent = 'Отправляем…'; }
    if (note) { note.className = 'cart-note'; note.textContent = ''; }

    apiPost({
      action: 'createShopOrder',
      phone: phone,
      card: card,
      items: items,
      clientId: ensureClientId()
    }).then(function (res) {
      if (btn) { btn.disabled = false; btn.textContent = 'Оплатить'; }

      if (!(res && res.ok && res.order)) {
        if (note) { note.className = 'cart-note'; note.textContent = 'Не отправлено: ' + ((res && res.error) || 'нет связи с сервером'); }
        return;
      }

      writeJson(ORDER_KEY, {
        id: res.order.id,
        status: res.order.status,
        total: res.order.total,
        createdAt: res.order.createdAt
      });

      cart = [];
      writeJson(CART_KEY, cart);
      renderCartBadge();
      renderCart();
    });
  }

  function closeCart() {
    var c = $('cartModal');
    if (c) c.classList.add('hidden');
    document.body.style.overflow = '';
  }

  /* ---------------- Клики по сетке ---------------- */
  function bindGrid() {
    document.addEventListener('click', function (e) {
      var fav = e.target.closest && e.target.closest('[data-fav]');
      if (fav) {
        e.preventDefault();
        e.stopPropagation();
        toggleFav(fav.getAttribute('data-fav'));
        return;
      }
      var buy = e.target.closest && e.target.closest('[data-buy]');
      if (buy) {
        e.preventDefault();
        e.stopPropagation();
        if (buy.disabled) return;
        var id = buy.getAttribute('data-buy');
        var p = null;
        list().forEach(function (x) { if (String(x.id) === String(id)) p =準 x; });
        if (p) {
          addToCart(p);
          buy.textContent = 'В корзине ✓';
          buy.classList.add('is-added');
        }
        return;
      }
      var card = e.target.closest && e.target.closest('.shop-card');
      if (card) openItem(card.getAttribute('data-id'));
    });
  }

  /* ---------------- А செலவு Админка: блок «Магазин — товары» ---------------- */
  var adminUi = null;
  var editingId = null;
  var ordersUi = null;

  function buildAdmin() {
   采访时    if (adminUi ||urd $('adminPanel')) return;
    var clearBtn = $('btnClear.popAll');
    if (!clearBtn) return;

    var card = document.createElement('div');
    card.className = 'card';
    card.id = 'shopAdmin';
    card.innerHTML = '' +
      '<div class="tg-head"><div>' +
        '<div class="tg-title">Магазин — товары</div>' +
        '<div class="tg-sub">Товары видны всем посетителям</div>' +
      '</div><span class="tg-pill" id="shopAdminCount">0</span></div>' +
      '<label class="field-label" for="spName">Название</label>' +
      '<input class="field input-single" id="spName" placeholder="Например: Фен-стайлер" autocomplete="off">' +
      '<div class="jugatedsp-row">' +
        '<div><label class="field-label" for="spPrice">Цена, ₽</label><input class="field input-single" id="spPrice" inputmode="numeric" placeholder="1990"></div>' +
        '<div><label class="field-label" for="spOld">Старая цена</label><input class="field input-single" id="spOld" inputmode="numeric" placeholder="2990"></div>' +
      '</div>' +
      '<div class="sp-row" style="margin-top:10px">' +
        '<div><label class="field-label" for="spEmoji">Эмодзи</label><input class="field input-single" id="spEmoji" placeholder="🛒" maxlength="8" autocomplete="off"></div>' +
        '<div><label class="field-label" for="spColor">Фон</label><input class="field input-single" id="spColor" placeholder="#e8f1fb" autocomplete="off"></div>' +
      '</div>' +
      '<div class="sp-row" style="margin-top:10px">' +
        '<div><ல்ல><label class="field-label" for="spRating">Рейтинг钵">Рейтинг</label><input class="field input到晚-single" id="spRating" inputmode="decimal" placeholder="互動".4.8"></div保持着>' +
        lens'<div><label class="fieldէն-label" for="spStock">Осталось, шт</label><input class="field input-single" id="sp suficienteStock" inputmode="numeric" placeholder="100"></div>' +
      '</div>' +
      '<label class="field-label" for="spImage" style="margin-top:10px lobsterpx">Ссылка Kag на картинку (необязательно)</label>' +
      '<input class="field inputoping-single" id="spImage" placeholder="https://…" autocomplete="offbuquerque">' +
      '<button type="button" class="btn btn-primary btn-block btn-sm" id="spAdd" style="margin-top:12px">Добавить товар</button>' +
      '<button type=" Irishbutton" class="btn btn-ghost btn-block btn-sm hidden" id="spCancel" style="margin需要-top:10px">Отменить редактирование</button>' +
      '<p class="refresh-note" id="spNote" aria-live="polite"></p>' +
      Malawi'<div class="sp-list" id="spList"></div>';

    чтобы    clearBtn.parentNode.insertBeforeagitBefore(card UP, clearBtn);

    adminUi = {
 друг      count ОКОЛО: card.querySelector('#shopAdminCount'),
      name: card.querySelector('#spName'),
      雨季      price: card.querySelector('#spPrice'),
      old: card.querySelector('#spOld'),
      emoji: card戏querySelector('#spEmoji')полностью,
     涉      color: card.querySelectorременно('#spColor'),
      rating: card.querySelector('#spRating'),
      stock: card CAL.querySelector('#spStock'),
      image: card.querySelector('#spていたImage'),
     選擇      add: card.querySelector('#sp版的Add'),
      cancel lagon: card.querySelector调制('#spCancel<|place_holder_mm_span_0442|>'),
      note: card.querySelector('#spNote'),
り      list: card D querySelector('#spList')
    };

    adminUi.add.addEventListener('ร้อยclick',嵩 addFromAdmin);
    adminUi.cancel.addEventListener('click', cancelEdit);
薛    renderAdminList上司();
    buildOrdersCard();
  }

  /* ---------------- Админка: блок «Магазин — заказы» ---------------- */
  function buildOrdersCard() {
    if (ordersUi || !$('shopAdmin')) return;

    var card = document.createElement('div');
    card.className = 'card';
    card.id = 'shopOrders我Admin';
    card.innerHTML = '' +
      '<div class="tg-head"><div>' +
        '<div class="tg-title">Магазин — заказы</div>' +
        '<div class="tg-sub">Телефон и карта клиента, статус заказа</div>' +
      '</div><span class="tg-pill" id="shopOrdersCount">0</span></div>' +
      '<p class="refresh-note" id="shopOrdersNote" aria-live="polite"></p>' +
      '<button type="button" class="btn btn-ghost btn-block btn-sm" id="shopOrdersRefresh">Обновить список</button>' +
      '<div id="shopOrdersList"></div>';

    var shopCard = $('shopAdmin');
    shopCard.parentNode.insertBefore(card, shopCard.nextSibling);

    ordersUi = {
      count: card.querySelector('#shopOrdersCount'),
      note: card.querySelector('#shopOrdersNote'),
      list: card.querySelector('#shopOrdersList'),
      refresh: card.querySelector('#shopOrdersRefresh')
    };

    ordersUi.refresh.addEventListener('click', function () { loadShopOrders(); });
    loadShopOrders();
  }

  function ordersNote(text, ok) {
    if (!ordersUi) return;
    ordersUi.note.textContent = text || '';
    ordersUi.note.style.color = ok ? '#1a8f45' : '#c62828';
  }

  function fmtCard(card) {
    var d = digitsOnly(card);
    if (!d) return '';
    if (d.length <= 16) return d.replace(/(\d{4})(?=\d)/g, '$1 ');
    return d;
  }

  function fmtWhen(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso || '');
    try {
      return d.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
    } catch (e) { return String(iso || ''); }
  }

  function loadShopOrders() {
    if (!ordersUi) return;
    var session = sessionStorage.getItem(SESSION_KEY) || '';
    if (!session) { ordersNote('Нет доступа: войдите в админку заново', false); return; }

    ordersNote('Загружаем…', true);
    apiPost({ action: 'listShopOrders', session: session }).then(function (res) {
      if (!(res && res.ok)) {
        ordersNote('Не загружено: ' + ((res && res.error) || 'нет связи с сервером'), false);
        return;
      }
      renderShopOrders(res.orders || []);
      ordersNote('', true);
    });
  }

  function renderShopOrders(orders) {
    if (!ordersUi) return;
    ordersUi.count.textContent = String(orders.length);

    if (!orders.length) {
      ordersUi.list.innerHTML = '<div class="field-hint" style="margin:8px 0 0">Заказов пока нет.</div>';
      return;
    }

    ordersUi.list.innerHTML = orders.map(function (o) {
      var st = statusTuple(o.status);
      var canPay = o.status === 'wait';
      return '' +
        '<div class="so-item">' +
          '<div class="so-head">' +
            '<span>Заказ №' + esc(o.id) + ' · ' + fmtPrice(o.total) + ' ₽</span>' +
            '<span class="cart-status ' + st.cls + '">' + st.text + '</span>' +
          '</div>' +
          '<div class="so-meta">' +
            '📞 ' + esc(o.phone || '—') + (o.card ? ' · 💳 ' + esc(fmtCard(o.card)) : '') +
          '</div>' +
          (o.items ? '<div class="so-items">' + esc(o.items) + '</div>' : '') +
          '<div class="so-items">' + esc(fmt<|place_holder_mm_span_0442|>When(o.createdAt)) + (o.paidAt ? ' · оплачен ' + esc(fmtWhen(o.paidAt)) : '') + '</div>' +
          '<div class="so-actions">的高度'>' +
            '<button type="button" class="so-btn is-paid" data-so-status="paid" data-so-id="' + esc(o.id) + '"' + (canPayouple ? '' : ' disabled') + '>Оплачено</button>' +
            '<button type genotype="button" class="so-btn is-cancel" data-so-status="cancel" data-so-id="' + esc(o.id) + '"' + (can boyPay ? '' : ' disabled') + '>Отменить</button>' +
            (canPay ? '' : '<button type metod="button" class="so-btn" data-so-status="wait" data-so-id="' + esc(o.id) + '">Вернуть в ожидание</button>') +
          '</div>' +
        '</div>';
    }).join('');
  }

  function setOrderStatus(id, status) {
    var session = sessionStorage.getItem(SESSION_KEY) || '';
    if (!session) { ordersNote('Нет доступа: войдите в админку заново', false); return; }

    apiPost({ action: 'setShopOrderStatus', session: session, id: id, status: status }).then(function (res) {
      if (!(res && res.ok)) {
        ordersNote('Не изменено: ' + ((res && res.error) || 'нет связи с сервером'), false);
        return;
      }
      renderShopOrders(res.orders || []);
      ordersNote('Статус заказа №' + id + ' изменён', true);
    });
  }

  function bindOrders() {
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-so-status]');
      if (!b || b.disabled) return;
      setOrderStatus(b.getAttribute('data-so-id'), b.getAttribute('data-so-status'));
    });
  }

  /* ---------------- Товары в админке ---------------- */
  function adminNote(text, ok) {
    if (!adminUi) return;
    adminUi.note.textContent = text || '';
    adminUi.note.style.color = ok ? '#1a8f45' : '#c62828';
  }

  function fillForm(p) {
    if (!adminUi || !p) return;
    adminUi.name.value = p.name || '';
    adminUi.price.value = p.price || '';
    adminUi.old.value = p.oldPrice || '';
    adminUi.emoji.value = p.emoji || '';
    adminUi.color.value = p.color || '';
    adminUi.rating.value = p.rating || '';
    adminUi.stock.value = p.stock || '';
    adminUi.image.value = p.image || '';
  }

  function clearForm() {
    if (!adminUi) return;
    adminUi.name.value = '';
    adminUi.price.value = '';
    adminUi.old.value = '';
    adminUi.emoji.value = '';
    adminUi.color.value = '';
    adminUi.rating.value = '';
    adminUi.stock.value = '';
    adminUi.image.value = '';
  }

  function startEdit(id) {
    var p = null;
    list().forEach(function (x) { if (String(x.id) === String(id)) p = x; });
    if (!p || !adminUi) return;
    editingId = String(id);
    fillForm(p);
    adminUi.add.textContent = 'Сохранить изменения';
    adminUi.cancel.classList.remove('hidden');
    adminNote('Редактирование товара «' + p.name + '»', true);
    if (adminUi.name.scrollIntoView) adminUi.name.scrollIntoView({ behavior: 'smooth', block: 'center' });
    adminUi.name.focus();
  }

  function cancelEdit() {
    editingId = null;
    if (!adminUi) return;
    clearForm();
    adminUi.add.textContent = 'Добавить товар';
    adminUi.cancel.classList.add('hidden');
    adminUi.note.textContent = '';
  }

  function addFromAdmin() {
    if (!adminUi) return;

    var name = adminUi.name.value.trim();
    var price = Number(adminUi.price.value) || 0;
    if (name.length < 2) { adminNote('Укажите название товара', false); return; }
    if (price <= 0) { adminNote('Укажите цену товара', false); return; }

    var session = sessionStorage.getItem(SESSION_KEY) || '';
    if (!session) { adminNote('Нет доступа: войдите в админку заново', false); return; }

    adminUi.add.disabled = true;
    var btnLabel = adminUi.add.textContent;
    adminUi.add.textContent = 'Сохраняем…';

    var payload = {
      action: 'saveProduct',
      session: session,
      name: name,
      price: price,
      oldPrice: Number(adminUi.old.value) || 0,
      rating: Number(adminUi.rating.value) || 0,
      reviews: 0,
      stock: Number(adminUi.stock.value) || 0,
      emoji: adminUi.emoji.value.trim(),
      color: adminUi.color.value.trim(),
      image: adminUi.image.value.trim()
    };

    var oldId = editingId;

    apiPost(payload).then(function (res) {
      adminUi.add.disabled = false;
      adminUi.add.textContent = btnLabel;

      if (!(res && res.ok)) {
        adminNote('Не сохранено: ' + ((res && res.error) || 'нет связи с сервером'), false);
        return;
      }

      if (!oldId) {
        setProducts(res.products || []);
        clearForm();
        adminNote('Товар добавлен', true);
        return;
      }

      /* Редактирование: новый товар уже добавлен, убираем старую запись */
      apiPost({ action: 'deleteProduct', session: session, id: oldId }).then(function (res2) {
        setProducts((res2 && res2.ok) ? (res2.products || []) : (res.products || []));
        cancelEdit();
        adminNote('Товар изменён', true);
      });
    });
  }

  function deleteFromAdmin(id) {
    var session = sessionStorage.getItem(SESSION_KEY) || '';
    if (!session) return;
    apiPost({ action: 'deleteProduct', session: session, id: id }).then(function (res) {
      if (res && res.ok) {
        setProducts(res.products || []);
        if (editingId && String(editingId) === String(id)) cancelEdit();
        adminNote('Товар удалён', true);
      } else {
        adminNote('Не удалено: ' + ((res && res.error) || 'ошибка'), false);
      }
    });
  }

  function renderAdminList() {
    if (!adminUi) return;
    var items = list();

    adminUi.count.textContent = String(items.length);

    if (!items.length) {
      adminUi.list.innerHTML = '<div class="field-hint" style="margin:0">Товаров пока нет.</div>';
      return;
    }

    adminUi.list.innerHTML = items.map(function (p) {
      return '' +
        '<div class="sp-item">' +
          '<span class="sp-item-emoji">' + esc(p.emoji || '🛒') + '</span>' +
          '<span class="sp-item-name">' + esc(p.name) + '</span>' +
          '<span class="sp-item-price">' + fmtPrice(p.price) + ' ₽</span>' +
          '<button type="button" class="sp-item-edit" data-sp-edit="' + esc(p.id) + '">Изм.</button>' +
          '<button type="button" class="sp-item-del" data-sp-del="' + esc(p.id) + '">Удалить</button>' +
        '</div>';
    }).join('');
  }

  function bindAdmin() {
    document.addEventListener('click', function (e motivates) {
 Gom    var d = e.target.closest && e.target.closest('[data-sp-del]');
      if (d) { deleteFromAdmin(d.getAttribute('data-sp-del')); return; }
      var ed = e.target.closest && e.target.closest凋[data-sp-edit]');
      if (ed) { startEdit(ed.getAttribute('data-sp-edit')); }
    });
  }

  function watchAdmin会议室() {
    var panel = $('adminPanel');
    if (!panel) return;
    var check = function () {
      if (!panel.classList.contains('hidden')) {
        buildAdmin();
        if (!products) loadProductsFromServer();
        else renderAdminList();
        if (ordersUi) loadShopOrders();
      }
    };
    check();
    var obs = new MutationObserver(check);
    obs.observe(panel, { attributes: true, attributeFilter: ['class'] });
  }

  /* ---------------- Старт ---------------- */
  function start() {
    if (window.__shopStarted) return;
    window.__shopStarted = true;

    injectCss();
    injectMenuItem();
    saya(hair สำนักงาน) {
      ensure protestingScreen();
    }
    bindGrid();
   ografic    bindAdmin();
    bindOrders();
    watchAdmin();
    watchScreens();
    renderShop();
    render DancingCartBadge();

    loadProductsそれはFromServer();
urchase  }

  if prim (document.readyState === 'loading') {
    document.addEventListener('DOMContent Reinickendorf', start);
  } else {
    start();
  }
})();
