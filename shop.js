/* ЕГАИС Cloud — «Магазин».
   Самостоятельный модуль: добавляет пункт в боковое меню, экран товаров,
   карточку товара, избранное, поиск и блок добавления товаров в админке.
   Товары хранятся в Google Таблице (лист products) через Apps Script:
   listProducts (публично), saveProduct / deleteProduct (с токеном сессии). */
(function () {
  'use strict';

  var DB_URL = 'https://script.google.com/macros/s/AKfycbz9C5qu1rcW9Ej3SHRgSjdPnkw2x1dlOxCOWAJfD0pHLB_fzcsIiiKdcA06F7g6jV5U/exec';

  var CACHE_KEY = 'egais_products';      // кэш товаров с сервера
  var FAV_KEY   = 'egais_shop_fav';      // избранное (id)
  var SESSION_KEY = 'egais_admin_session';

  /* Демо-товары, если в таблице ещё ничего нет */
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

  /* ---------------- Данные ---------------- */
  var products = readJson(CACHE_KEY, null);
  var favs = readJson(FAV_KEY, []);
  if (!Array.isArray(favs)) favs = [];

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
    if (!products || !products.length) return (products && products.length === 0) ? [] : DEMO;
    return products;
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

  /* ---------------- Стили: подключаем shop.css ---------------- */
  function injectCss() {
    if (document.getElementById('shopCss')) return;
    var l = document.createElement('link');
    l.id = 'shopCss';
    l.rel = 'stylesheet';
    l.href = 'shop.css';
    document.head.appendChild(l);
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
                  '<stop stop-color="#ff9d6b"/>' +
                  '<stop offset="1" stop-color="#e0461f"/>' +
                '</linearGradient>' +
              '</defs>' +
              '<rect width="44" height="44" rx="12" fill="url(#icShopBg)"/>' +
              '<path d="M9 14h3.2l2.6 15.2a2 2 0 0 0 2 1.6h12.4a2 2 0 0 0 1.9-1.5L33.3 19H13.4" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>' +
              '<circle cx="18.6" cy="35" r="2.2" fill="#fff"/>' +
              '<circle cx="29.2" cy="35" r="2.2" fill="#fff"/>' +
              '<path d="M27.6 8.6l1.1 2.4 2.6.4-1.9 1.9.5 2.6-2.3-1.3-2.3 1.3.5-2.6-1.9-1.9 2.6-.4 1.1-2.4z" fill="#ffe066"/>' +
              '<path d="M6.5 12.5C9 6.5 14.5 4 21 4.1" stroke="#fff" stroke-opacity=".4" stroke-width="3" stroke-linecap="round"/>' +
            '</svg>' +
          '</span>' +
          '<span>Магазин</span>' +
        '</span>' +
      '</button>';

    // Первым пунктом меню, перед «Накладные поставщиков»
    nav.insertBefore(wrap, nav.firstChild);

    var btn = $('btnShop');
    btn.addEventListener('click', function () {
      if (typeof window.closeDrawer === 'function') window.closeDrawer();
      else {
        var dr = $('drawer');
        if (dr) dr.classList.add('hidden');
        document.body.style.overflow = '';
      }
      openShop();
    });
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
      '<div class="screen-head">' +
        '<button type="button" class="back-btn" id="shopBack" aria-label="Назад">' +
          '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>' +
        '</button>' +
        '<h2 class="screen-title">Магазин</h2>' +
      '</div>' +
      '<div class="shop-top">' +
        '<input class="field shop-search" id="shopSearch" type="search" placeholder="Поиск по товарам" autocomplete="off">' +
      '</div>' +
      '<div class="shop-grid" id="shopGrid"></div>';

    main.appendChild(sec);

    $('shopBack').addEventListener('click', closeShop);
    $('shopSearch').addEventListener('input', renderShop);
  }

  /* Основной скрипт управляет экранами сам — следим, чтобы магазин
     не оставался открытым, когда показан другой экран */
  function watchOtherScreens() {
    var main = $('app');
    if (!main || main.__shopWatched) return;
    main.__shopWatched = true;
    main.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('.back-btn, .drawer-item, #btnStart, #btnHowItWorks');
      if (b && b.id !== 'btnShop' && b.id !== 'shopBack') hideShop();
    }, true);
  }

  function hideShop() {
    var s = $('screen-shop');
    if (s) s.classList.remove('is-active');
  }

  function openShop() {
    ensureScreen();
    watchOtherScreens();

    var all = document.querySelectorAll('#app .screen');
    for (var i = 0; i < all.length; i++) all[i].classList.remove('is-active');

    $('screen-shop').classList.add('is-active');
    window.scrollTo(0, 0);

    renderShop();
    loadProductsFromServer();
  }

  function closeShop() {
    var home = $('screen-home');
    if (home) {
      hideShop();
      home.classList.add('is-active');
      window.scrollTo(0, 0);
    }
  }

  /* ---------------- Отрисовка сетки ---------------- */
  function renderShop() {
    var grid = $('shopGrid');
    if (!grid) return;

    var q = ($('shopSearch') && $('shopSearch').value || '').trim().toLowerCase();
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

      return '' +
        '<article class="shop-card" data-id="' + esc(p.id) + '" tabindex="0">' +
          '<div class="shop-img" style="background:' + esc(p.color || '#e8f1fb') + '">' +
            img +
            (d ? '<span class="shop-disc">−' + d + '%</span>' : '') +
            '<button type="button" class="shop-fav' + fav + '" data-fav="' + esc(p.id) + '" aria-label="В избранное">' + (isFav(p.id) ? '♥' : '♡') + '</button>' +
          '</div>' +
          '<div class="shop-info">' +
            '<div class="shop-prices">' +
              '<span class="shop-price">' + fmtPrice(p.price) + ' ₽</span>' +
              (Number(p.oldPrice) > Number(p.price) ? '<span class="shop-old">' + fmtPrice(p.oldPrice) + ' ₽</span>' : '') +
            '</div>' +
            (Number(p.stock) > 0 ? '<span class="shop-stock">' + fmtNum(p.stock) + ' шт осталось</span>' : '') +
            '<div class="shop-name">' + esc(p.name) + '</div>' +
            '<div class="shop-rate"><span class="shop-star">★</span><b>' + esc(Number(p.rating || 0).toFixed(1)) + '</b>' +
              '<span>· ' + fmtNum(p.reviews) + ' отзывов</span></div>' +
          '</div>' +
        '</article>';
    }).join('');
  }

  /* ---------------- Карточка товара (модалка) ---------------- */
  function openItem(id) {
    var p = null;
    list().forEach(function (x) { if (String(x.id) === String(id)) p = x; });
    if (!p) return;

    var m = $('shopModal');
    if (!m) {
      m = document.createElement('div');
      m.className = 'modal hidden';
      m.id = 'shopModal';
      m.setAttribute('role', 'dialog');
      m.setAttribute('aria-modal', 'true');
      m.innerHTML = '' +
        '<div class="modal-backdrop" data-shop-close></div>' +
        '<div class="modal-card">' +
          '<div class="modal-head">' +
            '<h3 class="modal-title" id="shopModalTitle">Товар</h3>' +
            '<button type="button" class="modal-x" data-shop-close aria-label="Закрыть">✕</button>' +
          '</div>' +
          '<div class="modal-body" id="shopModalBody"></div>' +
        '</div>';
      document.body.appendChild(m);

      m.addEventListener('click', function (e) {
        if (e.target.closest('[data-shop-close]')) closeItem();
      });
    }

    var d = discount(p);
    var img = p.image
      ? '<img src="' + esc(p.image) + '" alt="' + esc(p.name) + '">'
      : esc(p.emoji || '🛒');

    $('shopModalTitle').textContent = p.name || 'Товар';
    $('shopModalBody').innerHTML = '' +
      '<div class="shop-item-img" style="background:' + esc(p.color || '#e8f1fb') + '">' + img + '</div>' +
      '<div class="shop-item-prices">' +
        '<span class="shop-price">' + fmtPrice(p.price) + ' ₽</span>' +
        (d ? '<span class="shop-old">' + fmtPrice(p.oldPrice) + ' ₽</span><span class="shop-disc" style="position:static">−' + d + '%</span>' : '') +
      '</div>' +
      '<div class="shop-rate" style="font-size:13px;margin-bottom:10px"><span class="shop-star">★</span><b>' +
        esc(Number(p.rating || 0).toFixed(1)) + '</b><span>· ' + fmtNum(p.reviews) + ' отзывов</span></div>' +
      (Number(p.stock) > 0 ? '<p class="field-hint">В наличии: ' + fmtNum(p.stock) + ' шт.</p>' : '<p class="field-hint">Нет в наличии.</p>') +
      '<button type="button" class="btn btn-primary btn-block" data-shop-close>Понятно</button>';

    m.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function closeItem() {
    var m = $('shopModal');
    if (m) m.classList.add('hidden');
    document.body.style.overflow = '';
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeItem();
  });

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
      var card = e.target.closest && e.target.closest('.shop-card');
      if (card) openItem(card.getAttribute('data-id'));
    });
  }

  /* ---------------- Админка: блок «Магазин — товары» ---------------- */
  var adminUi = null;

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
      '<button type="button" class="btn btn-primary btn-block btn-sm" id="spAdd" style="margin-top:12px">Добавить товар</button>' +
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
      add: card.querySelector('#spAdd'),
      note: card.querySelector('#spNote'),
      list: card.querySelector('#spList')
    };

    adminUi.add.addEventListener('click', addFromAdmin);
    renderAdminList();
  }

  function adminNote(text, ok) {
    if (!adminUi) return;
    adminUi.note.textContent = text || '';
    adminUi.note.style.color = ok ? '#1a8f45' : '#c62828';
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
    adminUi.add.textContent = 'Сохраняем…';

    apiPost({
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
    }).then(function (res) {
      adminUi.add.disabled = false;
      adminUi.add.textContent = 'Добавить товар';

      if (res && res.ok) {
        setProducts(res.products || []);
        adminUi.name.value = '';
        adminUi.price.value = '';
        adminUi.old.value = '';
        adminUi.emoji.value = '';
        adminUi.color.value = '';
        adminUi.rating.value = '';
        adminUi.stock.value = '';
        adminUi.image.value = '';
        adminNote('Товар добавлен', true);
      } else {
        adminNote('Не добавлен: ' + ((res && res.error) || 'нет связи с сервером'), false);
      }
    });
  }

  function deleteFromAdmin(id) {
    var session = sessionStorage.getItem(SESSION_KEY) || '';
    if (!session) return;
    apiPost({ action: 'deleteProduct', session: session, id: id }).then(function (res) {
      if (res && res.ok) {
        setProducts(res.products || []);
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
          '<button type="button" class="sp-item-del" data-sp-del="' + esc(p.id) + '">Удалить</button>' +
        '</div>';
    }).join('');
  }

  function bindAdmin() {
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-sp-del]');
      if (b) deleteFromAdmin(b.getAttribute('data-sp-del'));
    });
  }

  /* Показ блока, когда админ вошёл: ждём появления #adminPanel без hidden */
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
    injectCss();
    injectMenuItem();
    ensureScreen();
    bindGrid();
    bindAdmin();
    watchAdmin();
    watchOtherScreens();
    renderShop();

    // Товары подтягиваем заранее, чтобы они были готовы к открытию магазина
    loadProductsFromServer();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
