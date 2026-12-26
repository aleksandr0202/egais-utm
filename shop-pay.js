/* ЕГАИС Cloud — оплата в корзине (телефон и карта) и «Магазин — заказы» в админке.

   Клиент в корзине вводит телефон и номер карты и нажимает «Оплатить»:
   заказ уходит в Apps Script (createShopOrder, лист shopOrders).
   Дальше клиент видит статус заказа и кнопку «Обновить статус».

   В админке появляется карточка «Магазин — заказы»: телефон, карта, сумма,
   состав заказа, статус и кнопки смены статуса.

   Подключается из shop.js (loadPayScript). Адрес Web App вычитывается
   из shop.js при первом запросе (или берётся из window.__shopApiUrl). */
(function () {
  'use strict';

  var CART_KEY = 'egais_shop_cart';
  var ORDER_KEY = 'egais_shop_order';
  var CLIENT_KEY = 'egais_shop_client';
  var SESSION_KEY = 'egais_admin_session';

  var state = { phone: '', card: '' };
  var busy = false;
  var ordersUi = null;
  var lastHtml = '';
  var apiUrlPromise = null;

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    var t = String(s == null ? '' : s);
    t = t.split('&').join('&amp;');
    t = t.split('<').join('&lt;');
    t = t.split('>').join('&gt;');
    t = t.replace(/"/g, '&quot;');
    t = t.replace(/'/g, '&#39;');
    return t;
  }

  function fmtPrice(n) {
    var v = Math.max(0, Math.round(Number(n) || 0));
    return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  }

  function digitsOnly(s) {
    return String(s == null ? '' : s).replace(/[^0-9]/g, '');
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

  function clientId() {
    var id = '';
    try { id = localStorage.getItem(CLIENT_KEY) || ''; } catch (e) { id = ''; }
    if (!id) {
      id = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      try { localStorage.setItem(CLIENT_KEY, id); } catch (e) {}
    }
    return id;
  }

  /* Адрес Apps Script: из window.__shopApiUrl или из текста shop.js */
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

  function statusInfo(s) {
    if (s === 'paid') return { cls: 'is-paid', text: 'Оплачено' };
    if (s === 'cancel') return { cls: 'is-cancel', text: 'Отменён' };
    return { cls: 'is-wait', text: 'Ожидает оплаты' };
  }

  function fmtWhen(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso || '');
    try {
      return d.toLocaleString('ru-RU', {
        day: '2-digit', month: '2-digit', year: '2-digit',
        hour: '2-digit', minute: '2-digit'
      });
    } catch (e) { return String(iso || ''); }
  }

  /* ---------------- Стили ---------------- */
  function injectCss() {
    if (document.getElementById('shopPayCss')) return;
    var st = document.createElement('style');
    st.id = 'shopPayCss';
    st.textContent = '' +
      '.cart-pay{margin-top:14px;padding:12px;border:1px solid rgba(255,255,255,.12);border-radius:14px;background:rgba(255,255,255,.04)}' +
      '.cart-pay-title{font-weight:700;margin-bottom:8px}' +
      '.cart-label{display:block;font-size:12px;opacity:.7;margin:8px 0 4px}' +
      '.cart-pay .field{width:100%;box-sizing:border-box}' +
      '.cart-note{font-size:12.5px;margin:8px 0 0;min-height:16px;color:#ffb4a2}' +
      '.cart-order{margin-top:14px;padding:12px;border-radius:14px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05)}' +
      '.cart-order-row{display:flex;justify-content:space-between;gap:10px;align-items:center;font-size:13.5px;padding:4px 0}' +
      '.cart-status{font-size:12px;font-weight:700;padding:4px 10px;border-radius:999px;white-space:nowrap}' +
      '.cart-status.is-wait{background:#fff4e0;color:#8a5a00}' +
      '.cart-status.is-paid{background:#e3f6ea;color:#1a7a42}' +
      '.cart-status.is-cancel{background:#fdeaea;color:#a12d2d}' +
      '.cart-order-hint{font-size:12px;opacity:.68;margin-top:6px}' +
      '.so-item{padding:10px;border:1px solid rgba(255,255,255,.12);border-radius:12px;margin-top:8px;font-size:13px;line-height:1.45}' +
      '.so-head{display:flex;justify-content:space-between;gap:8px;align-items:center;font-weight:700}' +
      '.so-meta{margin-top:4px;opacity:.85;word-break:break-word}' +
      '.so-items{margin-top:4px;opacity:.7;font-size:12px}' +
      '.so-actions{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}' +
      '.so-btn{padding:6px 10px;border-radius:9px;border:1px solid rgba(255,255,255,.2);background:transparent;color:inherit;font-size:12px;cursor:pointer}' +
      '.so-btn.is-paid{background:#1a8f45;border-color:#1a8f45;color:#fff}' +
      '.so-btn.is-cancel{border-color:#b23a3a;color:#ff9b9b}' +
      '.so-btn[disabled]{opacity:.45;cursor:default}';
    document.head.appendChild(st);
  }

  /* ---------------- Оплата в корзине ---------------- */
  function orderBlock(o) {
    var st = statusInfo(o.status);
    return '' +
      '<div class="cart-order">' +
        '<div class="cart-order-row">' +
          '<span>Заказ <b>№' + esc(o.id) + '</b></span>' +
          '<span class="cart-status ' + st.cls + '">' + st.text + '</span>' +
        '</div>' +
        (o.total ? '<div class="cart-order-row"><span>Сумма</span><span>' + fmtPrice(o.total) + ' ₽</span></div>' : '') +
        '<div class="cart-order-hint">Статус подтверждает менеджер. Нажмите «Обновить статус», чтобы проверить.</div>' +
        '<div class="cart-order-row" style="margin-top:8px">' +
          '<button type="button" class="btn btn-ghost btn-sm" id="cartStatusRefresh">Обновить статус</button>' +
        '</div>' +
      '</div>';
  }

  function renderPay() {
    var body = $('cartBody');
    if (!body) return;

    var w = $('cartPayWrap');
    if (!w) {
      w = document.createElement('div');
      w.id = 'cartPayWrap';
      body.appendChild(w);
    }

    var cart = readJson(CART_KEY, []);
    if (!Array.isArray(cart)) cart = [];
    var order = readJson(ORDER_KEY, null);

    var html = '';
    if (cart.length) {
      html += '' +
        '<div class="cart-pay">' +
          '<div class="cart-pay-title">Оплата</div>' +
          '<label class="cart-label" for="cartPhone">Телефон</label>' +
          '<input class="field" id="cartPhone" type="tel" inputmode="tel" placeholder="+7 900 000-00-00" autocomplete="tel" value="' + esc(state.phone) + '">' +
          '<label class="cart-label" for="cartCard">Номер карты</label>' +
          '<input class="field" id="cartCard" type="text" inputmode="numeric" placeholder="0000 0000 0000 0000" autocomplete="off" maxlength="23" value="' + esc(state.card) + '">' +
          '<p class="cart-note" id="cartPayNote" aria-live="polite"></p>' +
          '<button type="button" class="btn btn-primary btn-block" id="cartPayBtn">Оплатить</button>' +
        '</div>';
    }

    if (order && order.id) html += orderBlock(order);

    if (html !== lastHtml) {
      lastHtml = html;
      w.innerHTML = html;
    }
  }

  function pay() {
    if (busy) return;

    var note = $('cartPayNote');
    var phoneEl = $('cartPhone');
    var cardEl = $('cartCard');

    var cart = readJson(CART_KEY, []);
    if (!Array.isArray(cart) || !cart.length) return;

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

    busy = true;
    var btn = $('cartPayBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Отправляем…'; }
    if (note) { note.className = 'cart-note'; note.textContent = ''; }

    apiPost({
      action: 'createShopOrder',
      phone: phone,
      card: card,
      items: items,
      clientId: clientId()
    }).then(function (res) {
      busy = false;
      if (btn) { btn.disabled = false; btn.textContent = 'Оплатить'; }

      if (!(res && res.ok && res.order)) {
        if (note) {
          note.className = 'cart-note';
          note.textContent = 'Не отправлено: ' + ((res && res.error) || 'нет связи с сервером');
        }
        return;
      }

      writeJson(ORDER_KEY, {
        id: res.order.id,
        status: res.order.status,
        total: res.order.total,
        createdAt: res.order.createdAt
      });

      state.phone = '';
      state.card = '';

      /* сообщаем shop.js, что корзина опустела */
      try { document.dispatchEvent(new CustomEvent('egais-cart-reset')); } catch (e) {}

      lastHtml = '';
      setTimeout(renderPay, 30);
    });
  }

  function refreshStatus() {
    var o = readJson(ORDER_KEY, null);
    if (!o || !o.id) return;

    apiPost({ action: 'shopOrderStatus', clientId: clientId() }).then(function (res) {
      if (res && res.ok && res.order) {
        o.id = res.order.id;
        o.status = res.order.status;
        o.total = res.order.total;
        o.createdAt = res.order.createdAt;
        o.paidAt = res.order.paidAt;
        writeJson(ORDER_KEY, o);
      }
      lastHtml = '';
      renderPay();
    });
  }

  /* ---------------- Админка: «Магазин — заказы» ---------------- */
  function fmtCard(card) {
    var d = digitsOnly(card);
    if (!d) return '';
    return d.replace(/(\d{4})(?=\d)/g, '$1 ');
  }

  function ordersNote(text, ok) {
    if (!ordersUi) return;
    ordersUi.note.textContent = text || '';
    ordersUi.note.style.color = ok ? '#1a8f45' : '#c62828';
  }

  function buildOrdersCard() {
    if (ordersUi) return;
    var shopCard = $('shopAdmin');
    if (!shopCard) return;

    var card = document.createElement('div');
    card.className = 'card';
    card.id = 'shopOrdersAdmin';
    card.innerHTML = '' +
      '<div class="tg-head"><div>' +
        '<div class="tg-title">Магазин — заказы</div>' +
        '<div class="tg-sub">Телефон и карта клиента, статус заказа</div>' +
      '</div><span class="tg-pill" id="shopOrdersCount">0</span></div>' +
      '<p class="refresh-note" id="shopOrdersNote" aria-live="polite"></p>' +
      '<button type="button" class="btn btn-ghost btn-block btn-sm" id="shopOrdersRefresh">Обновить список</button>' +
      '<div id="shopOrdersList"></div>';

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
      var st = statusInfo(o.status);
      var wait = o.status === 'wait';
      return '' +
        '<div class="so-item">' +
          '<div class="so-head">' +
            '<span>Заказ №' + esc(o.id) + ' · ' + fmtPrice(o.total) + ' ₽</span>' +
            '<span class="cart-status ' + st.cls + '">' + st.text + '</span>' +
          '</div>' +
          '<div class="so-meta">' +
            'Тел.: ' + esc(o.phone || '—') +
            (o.card ? ' · Карта: ' + esc(fmtCard(o.card)) : '') +
          '</div>' +
          (o.items ? '<div class="so-items">' + esc(o.items) + '</div>' : '') +
          '<div class="so-items">' + esc(fmtWhen(o.createdAt)) +
            (o.paidAt ? ' · оплачен ' + esc(fmtWhen(o.paidAt)) : '') +
          '</div>' +
          '<div class="so-actions">' +
            '<button type="button" class="so-btn is-paid" data-so-status="paid" data-so-id="' + esc(o.id) + '"' + (wait ? '' : ' disabled') + '>Оплачено</button>' +
            '<button type="button" class="so-btn is-cancel" data-so-status="cancel" data-so-id="' + esc(o.id) + '"' + (wait ? '' : ' disabled') + '>Отменить</button>' +
            (wait ? '' : '<button type="button" class="so-btn" data-so-status="wait" data-so-id="' + esc(o.id) + '">Вернуть в ожидание</button>') +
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

  /* ---------------- Делегирование событий ---------------- */
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;

    if (t.closest('#cartPayBtn')) { pay(); return; }
    if (t.closest('#cartStatusRefresh')) { refreshStatus(); return; }

    var so = t.closest('[data-so-status]');
    if (so && !so.disabled) {
      setOrderStatus(so.getAttribute('data-so-id'), so.getAttribute('data-so-status'));
      return;
    }
  });

  document.addEventListener('input', function (e) {
    var t = e.target;
    if (!t) return;
    if (t.id === 'cartPhone') state.phone = t.value;
    if (t.id === 'cartCard') {
      t.value = digitsOnly(t.value).slice(0, 19).replace(/(\d{4})(?=\d)/g, '$1 ');
      state.card = t.value;
    }
  });

  /* ---------------- Наблюдение за корзиной и админкой ---------------- */
  function tick() {
    try {
      var modal = $('cartModal');
      var body = $('cartBody');
      if (modal && body && !modal.classList.contains('hidden') && !$('cartPayWrap')) {
        lastHtml = '';
        renderPay();
      }

      if (!ordersUi) {
        var panel = $('adminPanel');
        if (panel && !panel.classList.contains('hidden') && $('shopAdmin')) buildOrdersCard();
      }
    } catch (e) {}
  }

  function start() {
    if (window.__shopPayStarted) return;
    window.__shopPayStarted = true;

    injectCss();
    setInterval(tick, 400);
    tick();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
