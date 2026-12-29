/* ЕГАИС Cloud — корзина магазина в стиле карточек Wildberries (тёмная тема, 3D).
   Отдельный модуль: сам рисует содержимое #cartBody — фото слева, цена градиентом,
   зачёркнутые старые цены, название, дата доставки, «Бесплатный отказ при получении»,
   «Розыгрыш», внизу — корзина/количество/«+» и кнопка «Купить».
   Кнопки используют data-cart-inc / data-cart-dec / data-cart-del — их уже
   обрабатывает shop.js, поэтому логика корзины не дублируется.
   Подключается из adapt.js. */
(function () {
  'use strict';
  if (window.__cartWbStarted) return;
  window.__cartWbStarted = true;

  var CART_KEY     = 'egais_shop_cart';
  var PRODUCTS_KEY = 'egais_products';

  var selfWrite = false;
  var lastSig = '';
  var observedBody = null;

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function fmt(n) {
    n = Math.max(0, Math.round(Number(n) || 0));
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  }

  function readJson(key, def) {
    try {
      var raw = localStorage.getItem(key);
      var v = raw ? JSON.parse(raw) : def;
      return v == null ? def : v;
    } catch (e) { return def; }
  }
  function writeJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }

  function fixImg(url) {
    var s = String(url == null ? '' : url);
    var m = /drive\.google\.com\/thumbnail\?[^#]*\bid=([A-Za-z0-9_-]{10,})/.exec(s);
    if (m) return 'https://drive.google.com/thumbnail?id=' + m[1] + '&sz=w600';
    return s;
  }

  function productById(id) {
    var list = readJson(PRODUCTS_KEY, []);
    if (!Array.isArray(list)) return null;
    for (var i = 0; i < list.length; i++) {
      if (list[i] && String(list[i].id) === String(id)) return list[i];
    }
    return null;
  }

  function readCart() {
    var c = readJson(CART_KEY, []);
    return Array.isArray(c) ? c : [];
  }

  function dateRu(d) {
    try { return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }); }
    catch (e) { return ''; }
  }

  /* Дата доставки — через 2 дня (как «Послезавтра» на карточках WB) */
  function deliveryDate() {
    return dateRu(new Date(Date.now() + 2 * 24 * 3600 * 1000));
  }

  /* ---------------- Стили ---------------- */
  function injectCss() {
    if ($('cartWbCss')) return;
    var st = document.createElement('style');
    st.id = 'cartWbCss';
    st.textContent = [
      '#cartModal .modal-card{background:#121214!important;border-color:#2a2a30!important}',
      '#cartModal .modal-head{background:#121214!important;border-bottom-color:#2a2a30!important}',
      '#cartModal .modal-title{color:#f5f5f7!important}',
      '#cartModal .modal-body{background:#121214!important;padding:10px 12px 14px!important}',

      '.wb-row{display:grid;grid-template-columns:96px 1fr;gap:12px;padding:12px;margin-bottom:10px;background:#1b1b20;border:1px solid #2c2c33;border-radius:16px;box-shadow:inset 0 1px 0 rgba(255,255,255,.05),0 4px 14px rgba(0,0,0,.35)}',
      '.wb-img{position:relative;width:96px;height:116px;border-radius:12px;overflow:hidden;background:#0e0e11;border:1px solid #2f2f37;display:grid;place-items:center}',
      '.wb-img img{width:100%;height:100%;object-fit:contain;display:block;padding:4px;box-sizing:border-box}',
      '.wb-img .wb-emo{font-size:40px;line-height:1}',
      '.wb-badge{position:absolute;left:6px;top:6px;width:22px;height:22px;border-radius:7px;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.22)}',

      '.wb-main{min-width:0;display:flex;flex-direction:column}',
      '.wb-prices{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;margin-bottom:4px}',
      '.wb-price{font-size:17px;font-weight:900;letter-spacing:.2px;background:linear-gradient(90deg,#ff3d7f 0%,#c86bff 100%);-webkit-background-clip:text;background-clip:text;color:transparent;white-space:nowrap}',
      '.wb-old{font-size:12.5px;color:#9a9aa5;text-decoration:line-through;white-space:nowrap}',
      '.wb-old2{font-size:12.5px;color:#6f6f7a;text-decoration:line-through;white-space:nowrap}',
      '.wb-name{font-size:13px;line-height:1.32;color:#e9e9ef;margin-bottom:3px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
      '.wb-date{font-size:12.5px;font-weight:700;color:#f2f2f6;margin-bottom:2px}',
      '.wb-free{font-size:12.5px;color:#3ddc84;font-weight:600;margin-bottom:3px}',
      '.wb-lot{display:flex;align-items:center;gap:6px;font-size:12.5px;color:#f2f2f6;margin-bottom:8px}',
      '.wb-lot i{width:9px;height:9px;border-radius:2px;background:linear-gradient(135deg,#ff3d7f,#c86bff);transform:rotate(45deg);display:inline-block}',

      '.wb-actions{display:grid;grid-template-columns:auto 1fr;gap:8px;margin-top:auto}',
      '.wb-qty{display:flex;align-items:center;gap:2px;background:#24242b;border:1px solid #34343d;border-radius:12px;padding:3px}',
      '.wb-qbtn{width:34px;height:36px;border:0;border-radius:9px;background:transparent;color:#d8b4fe;font-size:19px;font-weight:700;line-height:1;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation}',
      '.wb-qbtn:active{background:#33333c;transform:scale(.94)}',
      '.wb-trash{color:#c86bff;font-size:16px}',
      '.wb-qnum{min-width:22px;text-align:center;font-size:14px;font-weight:800;color:#fff}',
      '.wb-buy{min-height:42px;border:0;border-radius:12px;background:linear-gradient(180deg,#7a3bd6 0%,#4e1f9c 100%);color:#fff;font:inherit;font-size:14.5px;font-weight:800;letter-spacing:.2px;cursor:pointer;box-shadow:0 3px 0 #33116b,0 6px 14px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.25);-webkit-tap-highlight-color:transparent;touch-action:manipulation}',
      '.wb-buy:active{transform:translateY(3px);box-shadow:0 0 0 #33116b,inset 0 2px 8px rgba(0,0,0,.5)}',

      '.wb-sum{display:flex;justify-content:space-between;align-items:center;padding:12px 14px;margin:2px 0 8px;background:#1b1b20;border:1px solid #2c2c33;border-radius:14px;color:#d7d7df;font-size:14px}',
      '.wb-sum b{font-size:18px;color:#fff}',
      '.wb-empty{text-align:center;color:#9a9aa5;font-size:13.5px;line-height:1.5;padding:22px 8px}',
      '@media (max-width:360px){.wb-row{grid-template-columns:82px 1fr;gap:10px;padding:10px}.wb-img{width:82px;height:100px}.wb-price{font-size:15.5px}.wb-buy{font-size:13.5px}.wb-qbtn{width:30px;height:33px}}'
    ].join('\n');
    document.head.appendChild(st);
  }

  /* ---------------- Отрисовка корзины ---------------- */
  function render(force) {
    var body = $('cartBody');
    if (!body) return;

    var cart = readCart();
    var sig = JSON.stringify(cart);
    if (!force && sig === lastSig && body.querySelector('.wb-row, .wb-empty')) return;

    selfWrite = true;
    lastSig = sig;

    if (!cart.length) {
      body.innerHTML = '<div class="wb-empty">Корзина пуста.<br>Добавьте товары из магазина — они появятся здесь.</div>';
      selfWrite = false;
      return;
    }

    var total = 0;
    var day = deliveryDate();

    var html = cart.map(function (x) {
      var q = Number(x.qty) || 1;
      var p = productById(x.id) || {};
      var price = Number(x.price) || 0;
      total += price * q;

      var imgs = [];
      if (Array.isArray(p.images)) imgs = p.images.filter(Boolean);
      if (!imgs.length && p.image) imgs = [p.image];
      var src = imgs.length ? fixImg(imgs[0]) : '';

      var old1 = Number(p.oldPrice) || 0;
      var old2 = old1 ? Math.round(old1 * 1.25) : 0;

      var pic = src
        ? '<img src="' + esc(src) + '" alt="' + esc(x.name) + '" loading="lazy">'
        : '<span class="wb-emo">' + esc(x.emoji || '🛒') + '</span>';

      /* Как в Wildberries: при количестве 1 — корзина (удалить),
         при количестве больше 1 — «−». Справа всегда «+». */
      var leftBtn = q > 1
        ? '<button type="button" class="wb-qbtn" data-cart-dec="' + esc(x.id) + '" aria-label="Уменьшить количество">−</button>'
        : '<button type="button" class="wb-qbtn wb-trash" data-cart-del="' + esc(x.id) + '" aria-label="Убрать из корзины">🗑</button>';

      return '' +
        '<div class="wb-row" data-wb-id="' + esc(x.id) + '">' +
          '<div class="wb-img">' + pic + '<span class="wb-badge" aria-hidden="true"></span></div>' +
          '<div class="wb-main">' +
            '<div class="wb-prices">' +
              '<span class="wb-price">' + fmt(price * q) + ' ₽</span>' +
              (old1 > price ? '<span class="wb-old">' + fmt(old1 * q) + ' ₽</span>' : '') +
              (old2 > old1 ? '<span class="wb-old2">' + fmt(old2 * q) + ' ₽</span>' : '') +
            '</div>' +
            '<div class="wb-name">' + esc(x.name) + '</div>' +
            '<div class="wb-date">' + esc(day) + '</div>' +
            '<div class="wb-free">Бесплатный отказ при получении</div>' +
            '<div class="wb-lot"><i></i>Розыгрыш</div>' +
            '<div class="wb-actions">' +
              '<div class="wb-qty">' +
                leftBtn +
                '<span class="wb-qnum">' + q + '</span>' +
                '<button type="button" class="wb-qbtn" data-cart-inc="' + esc(x.id) + '" aria-label="Увеличить количество">+</button>' +
              '</div>' +
              '<button type="button" class="wb-buy" data-wb-buy="' + esc(x.id) + '">Купить</button>' +
            '</div>' +
          '</div>' +
        '</div>';
    }).join('');

    html += '<div class="wb-sum"><span>Итого</span><b>' + fmt(total) + ' ₽</b></div>';

    body.innerHTML = html;
    selfWrite = false;
  }

  /* ---------------- «Купить» в строке корзины — ещё +1 к количеству ---------------- */
  function buyMore(id) {
    var cart = readCart();
    for (var i = 0; i < cart.length; i++) {
      if (String(cart[i].id) === String(id)) {
        cart[i].qty = (Number(cart[i].qty) || 1) + 1;
        break;
      }
    }
    writeJson(CART_KEY, cart);
    render(true);
    try { document.dispatchEvent(new CustomEvent('egais-cart-change')); } catch (e) {}
  }

  document.addEventListener('click', function (e) {
    var buy = e.target.closest && e.target.closest('[data-wb-buy]');
    if (buy) {
      e.preventDefault();
      buyMore(buy.getAttribute('data-wb-buy'));
    }
  }, true);

  /* ---------------- Наблюдение за #cartBody ---------------- */
  function watchBody() {
    var body = $('cartBody');
    if (!body || body === observedBody) return;

    observedBody = body;
    try {
      var obs = new MutationObserver(function () {
        if (selfWrite) return;
        render(false);
      });
      obs.observe(body, { childList: true });
    } catch (e) {}
  }

  function start() {
    injectCss();
    watchBody();

    /* #cartBody создаётся при первом открытии корзины — ждём его появления */
    var n = 0;
    var t = setInterval(function () {
      watchBody();
      if (observedBody || ++n > 120) clearInterval(t);
    }, 500);

    /* при открытии корзины — перерисовать в стиле WB */
    try {
      document.addEventListener('egais-cart-change', function () { render(true); });
      document.addEventListener('egais-cart-reset', function () { render(true); });
    } catch (e) {}

    document.addEventListener('click', function (e) {
      var c = e.target.closest && e.target.closest('#shopCart');
      if (c) setTimeout(function () { render(true); }, 30);
    }, true);

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') lastSig = '';
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
