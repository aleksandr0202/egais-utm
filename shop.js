/* ЕГАИС Cloud — «Магазин» (тёмно-серая 3D-тема).
   Пункт меню, экран товаров, карточка товара с кнопкой «Купить», избранное,
   поиск, корзина в localStorage (кнопки − / + и «Убрать»), блок «Магазин — товары»
   в админке (добавление, редактирование, удаление, описание и галерея фото товара).
   Товары — Google Таблица (лист products) через Apps Script:
   listProducts (публично), saveProduct / deleteProduct (с токеном сессии).
   Оплата в корзине и «Магазин — заказы» в админке — в модуле shop-pay.js. */
(function () {
  'use strict';

  var DB_URL = 'https://script.google.com/macros/s/AKfycbz9C5qu1rcW9Ej3SHRgSjdPnkw2x1dlOxCOWAJfD0pHLB_fzcsIiiKdcA06F7g6jV5U/exec';

  var CACHE_KEY = 'egais_products';
  var FAV_KEY   = 'egais_shop_fav';
  var CART_KEY  = 'egais_shop_cart';
  var SESSION_KEY = 'egais_admin_session';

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

  /* Картинки товаров лежат на Google Диске ссылкой thumbnail?sz=1000 —
     такой размер Google отдаёт КВАДРАТОМ (картинка обрезается) и в низком
     качестве. Переводим ссылку в «по ширине» (sz=w1600): пропорции целые,
     чёткость выше. Работает и для старых товаров — менять таблицу не нужно. */
  function fixImg(url) {
    var s = String(url == null ? '' : url);
    var m = /drive\.google\.com\/thumbnail\?[^#]*\bid=([A-Za-z0-9_-]{10,})/.exec(s);
    if (m) return 'https://drive.google.com/thumbnail?id=' + m[1] + '&sz=w1600';
    return s;
  }

  /* Все фото товара: images (галерея), а если её нет — главная картинка */
  function itemImages(p) {
    var out = [];
    if (p && Array.isArray(p.images)) {
      for (var i = 0; i < p.images.length; i++) {
        if (p.images[i]) out.push(fixImg(p.images[i]));
      }
    }
    if (!out.length && p && p.image) out.push(fixImg(p.image));
    return out;
  }

  /* ---------------- Данные ---------------- */
  var products = readJson(CACHE_KEY, null);
  var favs = readJson(FAV_KEY, []);
  var cart = readJson(CART_KEY, []);
  if (!Array.isArray(favs)) favs = [];
  if (!Array.isArray(cart)) cart = [];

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
    if (old > price && price > 0) return Math.round((old - price) / old * 100);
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

  function cartSave() {
    writeJson(CART_KEY, cart);
    renderCartBadge();
    try { document.dispatchEvent(new CustomEvent('egais-cart-change')); } catch (e) {}
  }

  function addToCart(p) {
    var id = String(p.id);
    var found = null;
    for (var i = 0; i < cart.length; i++) {
      if (String(cart[i].id) === id) { found = cart[i]; break; }
    }
    if (found) found.qty = (Number(found.qty) || 1) + 1;
    else cart.push({ id: id, name: p.name, price: Number(p.price) || 0, emoji: p.emoji || '🛒', qty: 1 });

    cartSave();
  }

  /* Меняем количество: −1 / +1. На нуле — удаляем позицию */
  function cartChangeQty(id, delta) {
    id = String(id);
    for (var i = 0; i < cart.length; i++) {
      if (String(cart[i].id) === id) {
        var q = (Number(cart[i].qty) || 1) + delta;
        if (q < 1) cart.splice(i, 1);
        else cart[i].qty = q;
        cartSave();
        renderCart();
        return;
      }
    }
  }

  /* Убрать товар из корзины полностью */
  function cartRemove(id) {
    id = String(id);
    for (var i = 0; i < cart.length; i++) {
      if (String(cart[i].id) === id) { cart.splice(i, 1); break; }
    }
    cartSave();
    renderCart();
  }

  function renderCartBadge() {
    var b = $('shopCartBadge');
    if (!b) return;
    var n = cartCount();
    b.textContent = n ? String(n) : '';
    b.style.display = n ? 'grid' : 'none';
  }

  /* ---------------- Стили: подключаем shop.css ---------------- */
  function injectCss() {
    if (!document.getElementById('shopCss')) {
      var l = document.createElement('link');
      l.id = 'shopCss';
      l.rel = 'stylesheet';
      l.href = 'shop.css';
      document.head.appendChild(l);
    }
    /* Картинка товара в карточке: не режем по фиксированной высоте,
       а показываем целиком (квадрат с object-fit: contain) */
    if (!document.getElementById('shopImgCss')) {
      var st = document.createElement('style');
      st.id = 'shopImgCss';
      st.textContent = '' +
        '.shop-item-img{height:auto;aspect-ratio:1/1;max-height:62vh}' +
        '.shop-item-img img{width:100%;height:100%;object-fit:contain;padding:8px;box-sizing:border-box}' +
        '.shop-photo{object-fit:contain}' +
        '.shop-gal{display:flex;gap:8px;overflow-x:auto;padding:2px 0 4px;margin:-6px 0 12px}' +
        '.shop-gal img{flex:none;width:64px;height:64px;object-fit:contain;border-radius:10px;background:#1c222b;border:1px solid #3a424d;cursor:pointer;padding:3px;box-sizing:border-box}' +
        '.shop-gal img.is-on{border-color:#4f86c6;box-shadow:0 0 0 2px rgba(79,134,198,.35)}' +
        '.shop-desc{white-space:pre-line;color:#cbd5e1;font-size:13.5px;line-height:1.5;margin:0 0 12px}' +
        '.shop-item-img span.shop-emoji{font-size:92px}';
      document.head.appendChild(st);
    }

    /* Корзина: строки с количеством и кнопкой «Убрать» */
    if (!document.getElementById('cartCss')) {
      var cs = document.createElement('style');
      cs.id = 'cartCss';
      cs.textContent = '' +
        '#cartModal .cart-row{display:grid;grid-template-columns:auto 1fr auto auto;align-items:center;gap:8px;padding:10px 0;border-bottom:1px solid #3a424d;color:#e6edf5;font-size:13.5px}' +
        '#cartModal .cart-row:last-of-type{border-bottom:0}' +
        '#cartModal .cart-emoji{font-size:22px;line-height:1}' +
        '#cartModal .cart-name{min-width:0;overflow-wrap:anywhere;color:#e6edf5}' +
        '#cartModal .cart-price{font-weight:700;white-space:nowrap;color:#f1f5f9}' +
        '#cartModal .cart-qty{display:inline-flex;align-items:center;gap:2px;background:#1a1f25;border:1px solid #3a424d;border-radius:10px;padding:2px}' +
        '#cartModal .cart-qbtn{width:30px;height:32px;border:0;border-radius:8px;background:transparent;color:#e6edf5;font-size:18px;font-weight:700;line-height:1;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation}' +
        '#cartModal .cart-qbtn:active{background:#2b333d;transform:scale(.94)}' +
        '#cartModal .cart-qbtn:disabled{opacity:.35}' +
        '#cartModal .cart-qnum{min-width:22px;text-align:center;font-weight:700;color:#f1f5f9;font-size:13.5px}' +
        '#cartModal .cart-del{width:34px;height:34px;border:1px solid #5a3a3a;border-radius:10px;background:#2a1c1c;color:#ff8a72;font-size:15px;font-weight:700;line-height:1;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation}' +
        '#cartModal .cart-del:active{transform:scale(.94);background:#3a2222}' +
        '#cartModal .cart-total{display:flex;justify-content:space-between;align-items:center;margin-top:12px;padding-top:10px;border-top:1px solid #3a424d;color:#e6edf5;font-size:15px}' +
        '#cartModal .cart-total b{font-size:17px;color:#fff}' +
        '#cartModal .shop-hint{color:#94a8bf;text-align:center;padding:14px 4px}' +
        '@media (max-width:360px){#cartModal .cart-qbtn{width:26px;height:30px}#cartModal .cart-price{font-size:12.5px}}';
      document.head.appendChild(cs);
    }
  }

  /* ---------------- Модуль оплаты (shop-pay.js) ---------------- */
  function loadPayScript() {
    if (document.getElementById('shopPayScript')) return;
    var s = document.createElement('script');
    s.id = 'shopPayScript';
    s.src = 'shop-pay.js';
    s.defer = true;
    document.body.appendChild(s);
  }

  /* shop-pay.js после успешной оплаты очищает корзину:
     шлёт событие egais-cart-reset — здесь сбрасываем её и в памяти */
  document.addEventListener('egais-cart-reset', function () {
    cart = [];
    writeJson(CART_KEY, cart);
    renderCartBadge();
    renderCart();
  });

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
      var imgs = itemImages(p);
      var img = imgs.length
        ? '<img class="shop-photo" src="' + esc(imgs[0]) + '" alt="' + esc(p.name) + '" loading="lazy">'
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
        var thumb = e.target.closest('[data-gal]');
        if (thumb) {
          var main = $('shopItemMainImg');
          if (main) main.src = thumb.getAttribute('data-gal');
          var th = m.querySelectorAll('.shop-gal img');
          for (var i = 0; i < th.length; i++) th[i].classList.remove('is-on');
          thumb.classList.add('is-on');
        }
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
    var imgs = itemImages(p);

    var mainImg = imgs.length
      ? '<img id="shopItemMainImg" src="' + esc(imgs[0]) + '" alt="' + esc(p.name) + '">'
      : '<span class="shop-emoji">' + esc(p.emoji || '🛒') + '</span>';

    var gal = '';
    if (imgs.length > 1) {
      gal = '<div class="shop-gal">' + imgs.map(function (u, i) {
        return '<img src="' + esc(u) + '" data-gal="' + esc(u) + '" alt="' + esc(p.name) + ' — фото ' + (i + 1) + '"' + (i === 0 ? ' class="is-on"' : '') + '>';
      }).join('') + '</div>';
    }

    var desc = String(p.description || '').trim()
      ? '<p class="shop-desc">' + esc(String(p.description).trim()) + '</p>'
      : '';

    $('shopModalTitle').textContent = p.name || 'Товар';
    $('shopModalBody').innerHTML = '' +
      '<div class="shop-item-img" style="background:' + esc(p.color || '#1c222b') + '">' + mainImg + '</div>' +
      gal +
      '<div class="shop-item-prices">' +
        '<span class="shop-price">' + fmtPrice(p.price) + ' ₽</span>' +
        (d ? '<span class="shop-old">' + fmtPrice(p.oldPrice) + ' ₽</span><span class="shop-disc-inline">−' + d + '%</span>' : '') +
      '</div>' +
      '<div class="shop-rate shop-rate-lg"><span class="shop-star">★</span><b>' +
        esc(Number(p.rating || 0).toFixed(1)) + '</b><span>· ' + fmtNum(p.reviews) + ' отзывов</span></div>' +
      (Number(p.stock) > 0 ? '<p class="shop-hint">В наличии: ' + fmtNum(p.stock) + ' шт.</p>' : '<p class="shop-hint">Нет в наличии.</p>') +
      desc +
      '<p class="shop-modal-note" id="shopModalNote" aria-live="polite"></p>' +
      '<button type="button" class="btn shop-btn-buy btn-block" data-modal-buy' + (out ? ' disabled' : '') + '>' + (out ? 'Нет в наличии' : 'Купить') + '</button>';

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

  /* ---------------- Корзина (модалка) ---------------- */
  function openCart() {
    var c = $('cartModal');
    if (!c) {
      c = document.createElement('div');
      c.className = 'modal hidden';
      c.id = 'cartModal';
      c.setAttribute('role', 'dialog');
      c.setAttribute('aria-modal', 'true');
      c.innerHTML = '' +
        '<div class="modal-backdrop" data-cart-close></div>' +
        '<div class="modal-card shop-modal-card">' +
          '<div class="modal-head">' +
            '<h3 class="modal-title">Корзина</h3>' +
            '<button type="button" class="modal-x" data-cart-close aria-label="Закрыть">✕</button>' +
          '</div>' +
          '<div class="modal-body" id="cartBody"></div>' +
        '</div>';
      document.body.appendChild(c);
      c.addEventListener('click', function (e) {
        if (e.target.closest('[data-cart-close]')) closeCart();
        var inc = e.target.closest('[data-cart-inc]');
        if (inc) { cartChangeQty(inc.getAttribute('data-cart-inc'), +1); return; }
        var dec = e.target.closest('[data-cart-dec]');
        if (dec) { cartChangeQty(dec.getAttribute('data-cart-dec'), -1); return; }
        var del = e.target.closest('[data-cart-del]');
        if (del) { cartRemove(del.getAttribute('data-cart-del')); }
      });
    }
    renderCart();
    c.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  /* В корзине: состав с количеством (− / +), «Убрать», итог и кнопка «Оплатить»
     (её рисует shop-pay.js). */
  function renderCart() {
    var body = $('cartBody');
    if (!body) return;
    if (!cart.length) {
      body.innerHTML = '<p class="shop-hint">Корзина пуста.</p>';
      return;
    }
    var total = 0;
    var rows = cart.map(function (x) {
      var q = Number(x.qty) || 1;
      total += (Number(x.price) || 0) * q;
      var id = esc(x.id);
      return '<div class="cart-row">' +
        '<span class="cart-emoji">' + esc(x.emoji || '🛒') + '</span>' +
        '<span class="cart-name">' + esc(x.name) + '</span>' +
        '<span class="cart-qty">' +
          '<button type="button" class="cart-qbtn" data-cart-dec="' + id + '" aria-label="Уменьшить количество">−</button>' +
          '<span class="cart-qnum">' + q + '</span>' +
          '<button type="button" class="cart-qbtn" data-cart-inc="' + id + '" aria-label="Увеличить количество">+</button>' +
        '</span>' +
        '<span class="cart-price">' + fmtPrice((Number(x.price) || 0) * q) + ' ₽</span>' +
        '<button type="button" class="cart-del" data-cart-del="' + id + '" aria-label="Убрать из корзины" title="Убрать из корзины">✕</button>' +
      '</div>';
    }).join('');
    body.innerHTML = rows +
      '<div class="cart-total"><span>Итого</span><b>' + fmtPrice(total) + ' ₽</b></div>';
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
        list().forEach(function (x) { if (String(x.id) === String(id)) p = x; });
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

  /* ---------------- Админка: блок «Магазин — товары» ---------------- */
  var adminUi = null;
  var editingId = null;

  function buildAdmin() {
    if (adminUi || !$('adminPanel')) return;
    var clearBtn = $('btnClearAll');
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
      '<div class="sp-row">' +
        '<div><label class="field-label" for="spPrice">Цена, ₽</label><input class="field input-single" id="spPrice" inputmode="numeric" placeholder="1990"></div>' +
        '<div><label class="field-label" for="spOld">Старая цена</label><input class="field input-single" id="spOld" inputmode="numeric" placeholder="2990"></div>' +
      '</div>' +
      '<div class="sp-row" style="margin-top:10px">' +
        '<div><label class="field-label" for="spEmoji">Эмодзи</label><input class="field input-single" id="spEmoji" placeholder="🛒" maxlength="8" autocomplete="off"></div>' +
        '<div><label class="field-label" for="spColor">Фон</label><input class="field input-single" id="spColor" placeholder="#e8f1fb" autocomplete="off"></div>' +
      '</div>' +
      '<div class="sp-row" style="margin-top:10px">' +
        '<div><label class="field-label" for="spRating">Рейтинг</label><input class="field input-single" id="spRating" inputmode="decimal" placeholder="4.8"></div>' +
        '<div><label class="field-label" for="spStock">Осталось, шт</label><input class="field input-single" id="spStock" inputmode="numeric" placeholder="100"></div>' +
      '</div>' +
      '<label class="field-label" for="spImage" style="margin-top:10px">Ссылка на картинку (необязательно)</label>' +
      '<input class="field input-single" id="spImage" placeholder="https://…" autocomplete="off">' +
      '<label class="field-label" for="spDesc" style="margin-top:10px">Описание</label>' +
      '<textarea class="field input-single" id="spDesc" rows="4" placeholder="Подробное описание товара" style="resize:vertical"></textarea>' +
      '<input type="hidden" id="spImages" value="[]">' +
      '<button type="button" class="btn btn-primary btn-block btn-sm" id="spAdd" style="margin-top:12px">Добавить товар</button>' +
      '<button type="button" class="btn btn-ghost btn-block btn-sm hidden" id="spCancel" style="margin-top:10px">Отменить редактирование</button>' +
      '<p class="refresh-note" id="spNote" aria-live="polite"></p>' +
      '<div class="sp-list" id="spList"></div>';

    clearBtn.parentNode.insertBefore(card, clearBtn);

    adminUi = {
      count: card.querySelector('#shopAdminCount'),
      name: card.querySelector('#spName'),
      price: card.querySelector('#spPrice'),
      old: card.querySelector('#spOld'),
      emoji: card.querySelector('#spEmoji'),
      color: card.querySelector('#spColor'),
      rating: card.querySelector('#spRating'),
      stock: card.querySelector('#spStock'),
      image: card.querySelector('#spImage'),
      desc: card.querySelector('#spDesc'),
      images: card.querySelector('#spImages'),
      add: card.querySelector('#spAdd'),
      cancel: card.querySelector('#spCancel'),
      note: card.querySelector('#spNote'),
      list: card.querySelector('#spList')
    };

    adminUi.add.addEventListener('click', addFromAdmin);
    adminUi.cancel.addEventListener('click', cancelEdit);
    renderAdminList();
  }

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
    adminUi.desc.value = p.description || '';
    var gal = Array.isArray(p.images) ? p.images.slice() : [];
    if (!gal.length && p.image) gal = [p.image];
    adminUi.images.value = JSON.stringify(gal);
    /* сообщим модулю фото, что набор изменился (shop-photo.js слушает) */
    try { adminUi.images.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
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
    adminUi.desc.value = '';
    adminUi.images.value = '[]';
    try { adminUi.images.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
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

  function readImagesField() {
    if (!adminUi || !adminUi.images) return [];
    try {
      var arr = JSON.parse(adminUi.images.value || '[]');
      if (Array.isArray(arr)) return arr.filter(function (x) { return !!x; });
    } catch (e) {}
    return [];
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

    var images = readImagesField();
    if (!images.length && adminUi.image.value.trim()) images = [adminUi.image.value.trim()];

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
      image: adminUi.image.value.trim() || (images[0] || ''),
      description: (adminUi.desc ? adminUi.desc.value : '').trim(),
      images: images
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
      var n = Array.isArray(p.images) ? p.images.length : (p.image ? 1 : 0);
      return '' +
        '<div class="sp-item">' +
          '<span class="sp-item-emoji">' + esc(p.emoji || '🛒') + '</span>' +
          '<span class="sp-item-name">' + esc(p.name) +
            (n > 1 ? ' <span class="field-hint" style="display:inline;margin:0">· ' + n + ' фото</span>' : '') +
          '</span>' +
          '<span class="sp-item-price">' + fmtPrice(p.price) + ' ₽</span>' +
          '<button type="button" class="sp-item-edit" data-sp-edit="' + esc(p.id) + '">Изм.</button>' +
          '<button type="button" class="sp-item-del" data-sp-del="' + esc(p.id) + '">Удалить</button>' +
        '</div>';
    }).join('');
  }

  function bindAdmin() {
    document.addEventListener('click', function (e) {
      var d = e.target.closest && e.target.closest('[data-sp-del]');
      if (d) { deleteFromAdmin(d.getAttribute('data-sp-del')); return; }
      var ed = e.target.closest && e.target.closest('[data-sp-edit]');
      if (ed) { startEdit(ed.getAttribute('data-sp-edit')); }
    });
  }

  function watchAdmin() {
    var panel = $('adminPanel');
    if (!panel) return;
    var check = function () {
      if (!panel.classList.contains('hidden')) {
        buildAdmin();
        if (!products) loadProductsFromServer();
        else renderAdminList();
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
    ensureScreen();
    bindGrid();
    bindAdmin();
    watchAdmin();
    watchScreens();
    renderShop();
    renderCartBadge();

    loadProductsFromServer();
    loadPayScript();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
