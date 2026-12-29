/* ЕГАИС Cloud — корзина магазина в стиле карточек Wildberries (тёмная тема, 3D).
   v5: исправлены баги:
   1) окно больше не «дёргается» при нажатии «+» / «−» — сохраняется позиция прокрутки,
      перерисовка одна (без двойного прохода shop.js → cart-wb), изменения количества
      пишутся прямо в localStorage, память shop.js больше не перетирает корзину;
   2) «Купить» в строке корзины теперь НЕ добавляет товар, а переводит к оплате:
      плавно прокручивает к блоку оплаты, подсвечивает и фокусирует кнопку «Оплатить»;
   3) кнопка «Купить» в магазине: первый клик — добавить (зелёная «В корзине ✓»),
      повторный клик на зелёной — открывает корзину; товар из корзины не исчезает.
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
  var lastScroll = 0;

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

  /* Запись корзины + событие для бейджей (шапка магазина, нижняя панель) */
  function saveCart(cart) {
    writeJson(CART_KEY, cart);
    lastSig = '';
    try { document.dispatchEvent(new CustomEvent('egais-cart-change')); } catch (e) {}
  }

  function inCart(id) {
    var cart = readCart();
    for (var i = 0; i < cart.length; i++) {
      if (String(cart[i].id) === String(id)) return true;
    }
    return false;
  }

  function qtyChange(id, delta) {
    var cart = readCart();
    for (var i = 0; i < cart.length; i++) {
      if (String(cart[i].id) === String(id)) {
        var q = (Number(cart[i].qty) || 1) + delta;
        if (q < 1) cart.splice(i, 1);
        else cart[i].qty = q;
        saveCart(cart);
        render(false);
        return;
      }
    }
  }

  function qtyRemove(id) {
    var cart = readCart();
    for (var i = 0; i < cart.length; i++) {
      if (String(cart[i].id) === String(id)) { cart.splice(i, 1); break; }
    }
    saveCart(cart);
    render(false);
  }

  function addFromShop(btn) {
    var id = btn.getAttribute('data-buy');
    var cart = readCart();
    var found = null;
    for (var i = 0; i < cart.length; i++) {
      if (String(cart[i].id) === String(id)) { found = cart[i]; break; }
    }

    if (found) {
      /* товар уже в корзине — открываем корзину */
      openCart();
      return;
    }

    var p = productById(id) || {};
    var name = p.name || btn.getAttribute('data-name') || 'Товар';
    var price = Number(p.price) || 0;
    var emoji = p.emoji || '🛒';

    var card = btn.closest ? btn.closest('.shop-card') : null;
    if (card) {
      var nm = card.querySelector('.shop-name');
      var pr = card.querySelector('.shop-price');
      if (nm && nm.textContent) name = nm.textContent.trim();
      if (pr && pr.textContent) price = Number(String(pr.textContent).replace(/[^\d]/g, '')) || price;
    }

    cart.push({ id: String(id), name: name, price: price, emoji: emoji, qty: 1 });
    saveCart(cart);

    btn.textContent = 'В корзине ✓';
    btn.classList.add('is-added');
    render(false);
  }

  function openCart() {
    var c = $('shopCart');
    if (c) c.click();
  }

  /* «Купить» в корзине → перейти к оплате: прокрутить, подсветить и сфокусировать кнопку «Оплатить» */
  function goPay() {
    var body = $('cartBody');
    if (!body) return;

    var wrap = $('cartPayWrap');
    if (!wrap) { setTimeout(goPay, 250); return; }

    try { wrap.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    catch (e) { try { wrap.scrollIntoView(); } catch (e2) {} }

    var payBtn = $('cartPayBtn');
    if (!payBtn) return;

    payBtn.classList.remove('wb-pay-pulse');
    void payBtn.offsetWidth;
    payBtn.classList.add('wb-pay-pulse');
    try { payBtn.focus({ preventScroll: true }); } catch (e) {}

    var note = $('cartPayNote');
    if (note && !note.textContent) note.textContent = 'Нажмите «Оплатить», чтобы оформить заказ.';
  }

  function dateRu(d) {
    try { return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }); }
    catch (e) { return ''; }
  }
  function deliveryDate() {
    return dateRu(new Date(Date.now() + 2 * 24 * 3600 * 1000));
  }

  /* ---------------- Стили ---------------- */
  function injectCss() {
    if ($('cartWbCss')) return;
    var st = document.createElement('style');
    st.id = 'cartWbCss';
    st.textContent = [
      '#cartModal .modal-card{background:#121214!important;border-color:#2a2a30!important;max-width:520px}',
      '#cartModal .modal-head{background:#121214!important;border-bottom-color:#2a2a30!important}',
      '#cartModal .modal-title{color:#f5f5f7!important;font-size:19px!important}',
      '#cartModal .modal-body{background:#121214!important;padding:12px 12px 16px!important;overflow-y:auto;-webkit-overflow-scrolling:touch}',
      '#cartBody,#cartBody *{box-sizing:border-box}',
      '#cartBody{max-width:100%;overflow-x:hidden}',

      '.wb-row{display:grid;grid-template-columns:92px minmax(0,1fr);gap:12px;padding:12px;margin-bottom:12px;background:#1b1b20;border:1px solid #2c2c33;border-radius:18px;box-shadow:inset 0 1px 0 rgba(255,255,255,.05),0 4px 14px rgba(0,0,0,.35);overflow:hidden;max-width:100%}',
      '.wb-img{position:relative;width:92px;height:112px;border-radius:14px;overflow:hidden;background:#0e0e11;border:1px solid #2f2f37;display:grid;place-items:center}',
      '.wb-img img{width:100%;height:100%;object-fit:contain;display:block;padding:4px}',
      '.wb-img .wb-emo{font-size:40px;line-height:1}',

      '.wb-main{min-width:0;max-width:100%;overflow:hidden;display:flex;flex-direction:column}',
      '.wb-prices{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;margin-bottom:4px}',
      '.wb-price{font-size:19px;font-weight:900;letter-spacing:.2px;background:linear-gradient(90deg,#ff3d7f 0%,#c86bff 100%);-webkit-background-clip:text;background-clip:text;color:transparent;white-space:nowrap}',
      '.wb-old{font-size:13px;color:#9a9aa5;text-decoration:line-through;white-space:nowrap}',
      '.wb-old2{font-size:13px;color:#6f6f7a;text-decoration:line-through;white-space:nowrap}',
      '.wb-name{font-size:14px;line-height:1.3;color:#f0f0f5;margin-bottom:4px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}',
      '.wb-date{font-size:13px;font-weight:700;color:#f2f2f6;margin-bottom:8px}',

      '.wb-actions{display:flex;gap:8px;margin-top:auto;align-items:stretch;min-width:0}',
      '.wb-qty{flex:0 0 auto;display:flex;align-items:center;gap:0;background:#24242b;border:1px solid #34343d;border-radius:13px;padding:3px}',
      '.wb-qbtn{width:34px;height:38px;border:0;border-radius:10px;background:transparent;color:#d8b4fe;font-size:20px;font-weight:700;line-height:1;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation;padding:0}',
      '.wb-qbtn:active{background:#33333c;transform:scale(.94)}',
      '.wb-trash{color:#c86bff;font-size:17px}',
      '.wb-qnum{min-width:22px;text-align:center;font-size:15px;font-weight:800;color:#fff}',
      '.wb-buy{flex:1 1 auto;min-width:0;min-height:44px;padding:0 8px;border:0;border-radius:13px;background:linear-gradient(180deg,#7a3bd6 0%,#4e1f9c 100%);color:#fff;font:inherit;font-size:15px;font-weight:800;letter-spacing:.1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer;box-shadow:0 4px 0 #33116b,0 8px 18px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.25);-webkit-tap-highlight-color:transparent;touch-action:manipulation}',
      '.wb-buy:active{transform:translateY(4px);box-shadow:0 0 0 #33116b,inset 0 2px 8px rgba(0,0,0,.5)}',
      '.wb-buy.is-pay{background:linear-gradient(180deg,#33a1ff 0%,#0a4b8c 100%);box-shadow:0 4px 0 #06325f,0 8px 18px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.25)}',

      '.wb-sum{display:flex;justify-content:space-between;align-items:center;padding:14px 14px;margin:4px 0 10px;background:#1b1b20;border:1px solid #2c2c33;border-radius:16px;color:#d7d7df;font-size:15.5px}',
      '.wb-sum b{font-size:20px;color:#fff}',
      '.wb-empty{text-align:center;color:#9a9aa5;font-size:15px;line-height:1.55;padding:26px 8px}',

      /* пульс кнопки «Оплатить», когда нажали «Купить» в строке корзины */
      '@keyframes wbPayPulse{0%,100%{box-shadow:0 0 0 0 rgba(80,170,255,.0),0 3px 10px rgba(0,0,0,.35)}50%{box-shadow:0 0 0 8px rgba(80,170,255,.28),0 3px 10px rgba(0,0,0,.35)}}',
      '#cartPayBtn.wb-pay-pulse{animation:wbPayPulse 1s ease-in-out 2}',
      '@media (prefers-reduced-motion: reduce){#cartPayBtn.wb-pay-pulse{animation:none}}',

      /* зелёная кнопка «В корзине ✓» в магазине */
      '.shop-buy.is-added{background:linear-gradient(180deg,#3ddc84 0%,#128a48 100%)!important;box-shadow:0 3px 0 #0c5f31,inset 0 1px 0 rgba(255,255,255,.35)!important}',

      '@media (max-width:380px){.wb-row{grid-template-columns:80px minmax(0,1fr);gap:10px;padding:10px}.wb-img{width:80px;height:98px}.wb-img .wb-emo{font-size:34px}.wb-price{font-size:17.5px}.wb-old,.wb-old2{font-size:12px}.wb-name{font-size:13px}.wb-date{font-size:12.5px}.wb-qbtn{width:30px;height:34px;font-size:18px}.wb-qnum{font-size:14px;min-width:18px}.wb-buy{font-size:14px;min-height:40px;border-radius:12px}.wb-sum{font-size:14.5px;padding:12px}.wb-sum b{font-size:18px}}'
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

    /* Запоминаем позицию прокрутки — окно не должно «прыгать» */
    var scroller = body.closest ? (body.closest('.modal-card') || body) : body;
    var top = (scroller && scroller.scrollTop) || body.scrollTop || lastScroll;
    if (scroller && scroller.scrollTop) lastScroll = scroller.scrollTop;

    selfWrite = true;
    lastSig = sig;

    if (!cart.length) {
      body.innerHTML = '<div class="wb-empty">Корзина пуста.<br>Добавьте товары из магазина — они появятся здесь.</div>';
      selfWrite = false;
      if (scroller) scroller.scrollTop = 0;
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

      var leftBtn = q > 1
        ? '<button type="button" class="wb-qbtn" data-cart-dec="' + esc(x.id) + '" aria-label="Уменьшить количество">−</button>'
        : '<button type="button" class="wb-qbtn wb-trash" data-cart-del="' + esc(x.id) + '" aria-label="Убрать из корзины">🗑</button>';

      return '' +
        '<div class="wb-row" data-wb-id="' + esc(x.id) + '">' +
          '<div class="wb-img">' + pic + '</div>' +
          '<div class="wb-main">' +
            '<div class="wb-prices">' +
              '<span class="wb-price">' + fmt(price * q) + ' ₽</span>' +
              (old1 > price ? '<span class="wb-old">' + fmt(old1 * q) + ' ₽</span>' : '') +
              (old2 > old1 ? '<span class="wb-old2">' + fmt(old2 * q) + ' ₽</span>' : '') +
            '</div>' +
            '<div class="wb-name">' + esc(x.name) + '</div>' +
            '<div class="wb-date">' + esc(day) + '</div>' +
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

    /* Возвращаем прокрутку на место — окно не дёргается */
    if (scroller) scroller.scrollTop = top;
    body.scrollTop = top;
  }

  /* ---------------- Делегирование кликов (capture: раньше shop.js) ---------------- */
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;

    var inc = t.closest('[data-cart-inc]');
    if (inc) {
      e.preventDefault(); e.stopPropagation();
      qtyChange(inc.getAttribute('data-cart-inc'), +1);
      return;
    }

    var dec = t.closest('[data-cart-dec]');
    if (dec) {
      e.preventDefault(); e.stopPropagation();
      qtyChange(dec.getAttribute('data-cart-dec'), -1);
      return;
    }

    var del = t.closest('[data-cart-del]');
    if (del) {
      e.preventDefault(); e.stopPropagation();
      qtyRemove(del.getAttribute('data-cart-del'));
      return;
    }

    /* «Купить» в строке корзины → перейти к оплате */
    var wbBuy = t.closest('[data-wb-buy]');
    if (wbBuy) {
      e.preventDefault(); e.stopPropagation();
      goPay();
      return;
    }

    /* «Купить» в сетке магазина: первый клик — добавить (зелёная кнопка),
       повторный клик на зелёной — открыть корзину */
    var buy = t.closest('[data-buy]');
    if (buy) {
      if (e.target.closest('#shopModal') || e.target.closest('#cartModal')) return;
      e.preventDefault(); e.stopPropagation();
      if (buy.disabled) return;
      addFromShop(buy);
      return;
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

    var n = 0;
    var t = setInterval(function () {
      watchBody();
      if (observedBody || ++n > 120) clearInterval(t);
    }, 500);

    try {
      document.addEventListener('egais-cart-change', function () { render(false); });
      document.addEventListener('egais-cart-reset', function () { lastSig = ''; render(false); });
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
