/* ЕГАИС Cloud — оплата из корзины: одна кнопка «Оплатить».

   Клиент нажимает «Оплатить» → создаётся заказ (createShopOrder) → сервер
   отдаёт ссылку на страницу банка (payUrl) → браузер сразу переходит туда.
   После оплаты банк возвращает на сайт с ?paid=<номер заказа>: показываем
   «Оплата получена» и чистим корзину.

   В админке — блок «Магазин — оплата» (ссылка на страницу банка) и
   «Магазин — заказы» (список, статусы, кнопки).

   Подключается из shop.js (loadPayScript). */
(function () {
  'use strict';

  var CART_KEY = 'egais_shop_cart';
  var ORDER_KEY = 'egais_shop_order';
  var CLIENT_KEY = 'egais_shop_client';
  var SESSION_KEY = 'egais_admin_session';

  var busy = false;
  var payUi = null;
  var ordersUi = null;
  var lastHtml = '';
  var apiUrlPromise = null;
  var payUrlCache = '';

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
      '.cart-note{font-size:12.5px;margin:8px 0 0;min-height:16px;color:#ffb4a2}' +
      '.cart-status{font-size:12px;font-weight:700;padding:4px 10px;border-radius:999px;white-space:nowrap}' +
      '.cart-status.is-wait{background:#fff4e0;color:#8a5a00}' +
      '.cart-status.is-paid{background:#e3f6ea;color:#1a7a42}' +
      '.cart-status.is-cancel{background:#fdeaea;color:#a12d2d}' +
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

  /* ---------------- Оплата в корзине: ОДНА кнопка ---------------- */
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

    var html = '';
    if (cart.length) {
      html += '' +
        '<div class="cart-pay">' +
          '<p class="cart-note" id="cartPayNote" aria-live="polite"></p>' +
          '<button type="button" class="btn btn-primary btn-block" id="cartPayBtn">Оплатить</button>' +
        '</div>';
    }

    if (html !== lastHtml) {
      lastHtml = html;
      w.innerHTML = html;
    }
  }

  function setNote(text) {
    var note = $('cartPayNote');
    if (note) note.textContent = text || '';
  }

  function pay() {
    if (busy) return;

    var cart = readJson(CART_KEY, []);
    if (!Array.isArray(cart) || !cart.length) return;

    var items = cart.map(function (x) {
      return { id: x.id, name: x.name, price: Number(x.price) || 0, qty: Number(x.qty) || 1 };
    });

    busy = true;
    var btn = $('cartPayBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Готовим оплату…'; }
    setNote('');

    apiPost({
      action: 'createShopOrder',
      items: items,
      clientId: clientId()
    }).then(function (res) {
      busy = false;
      if (btn) { btn.disabled = false; btn.textContent = 'Оплатить'; }

      if (!(res && res.ok && res.order)) {
        setNote('Не удалось: ' + ((res && res.error) || 'нет связи с сервером'));
        return;
      }

      if (res.payUrl) {
        writeJson(ORDER_KEY, {
          id: res.order.id,
          status: res.order.status,
          total: res.order.total,
          createdAt: res.order.createdAt
        });
        window.location.href = res.payUrl;
        return;
      }

      /* Ссылка на банк не задана в админке */
      setNote('Заказ №' + res.order.id + ' создан, но ссылка на оплату не настроена в админ-панели.');
    });
  }

  /* ---------------- Возврат со страницы банка (?paid=0001) ---------------- */
  function handleReturn() {
    var params;
    try { params = new URLSearchParams(window.location.search); } catch (e) { return; }
    var paid = params.get('paid') || params.get('order');
    if (!paid) return;

    apiPost({ action: 'shopOrderReturn', id: paid, clientId: clientId() }).then(function (res) {
      try {
        if (window.history && window.history.replaceState) {
          var u = new URL(window.location.href);
          u.searchParams.delete('paid');
          u.searchParams.delete('order');
          u.searchParams.delete('sum');
          u.searchParams.delete('return');
          window.history.replaceState({}, '', u.toString());
        }
      } catch (e) {}

      if (res && res.ok && res.order) {
        writeJson(ORDER_KEY, res.order);
        try { document.dispatchEvent(new CustomEvent('egais-cart-reset')); } catch (e) {}
        setTimeout(function () { showToast('Оплата получена. Спасибо! Заказ №' + res.order.id); }, 300);
      }
    });
  }

  function showToast(text) {
    var d = document.createElement('div');
    d.id = 'shopPayToast';
    d.textContent = text;
    d.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9999;' +
      'background:#1a8f45;color:#fff;padding:12px 18px;border-radius:12px;font-size:14px;' +
      'box-shadow:0 6px 24px rgba(0,0,0,.35);max-width:90vw;text-align:center';
    document.body.appendChild(d);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 6000);
  }

  /* ---------------- Админка: «Магазин — оплата» ---------------- */
  function adminNote(el, text, ok) {
    if (!el) return;
    el.textContent = text || '';
    el.style.color = ok ? '#1a8f45' : '#c62828';
  }

  function buildPayCard() {
    if (payUi) return;
    var shopCard = $('shopAdmin');
    if (!shopCard) return;

    var card = document.createElement('div');
    card.className = 'card';
    card.id = 'shopPayAdmin';
    card.innerHTML = '' +
      '<div class="tg-head"><div>' +
        '<div class="tg-title">Магазин — оплата</div>' +
        '<div class="tg-sub">Ссылка на страницу банка (кнопка «Оплатить» у клиента)</div>' +
      '</div></div>' +
      '<label class="field-label" for="shopPayUrlInput">Ссылка на оплату</label>' +
      '<input class="field input-single" id="shopPayUrlInput" placeholder="https://…" autocomplete="off">' +
      '<p class="field-hint" style="margin:6px 0 0">Можно вставить ссылку с подстановкой: {id} — номер заказа, {sum} — сумма, {return} — адрес возврата.</p>' +
      '<button type="button" class="btn btn-primary btn-block btn-sm" id="shopPayUrlSave" style="margin-top:10px">Сохранить ссылку</button>' +
      '<p class="refresh-note" id="shopPayUrlNote" aria-live="polite"></p>';

    shopCard.parentNode.insertBefore(card, shopCard.nextSibling);

    payUi = {
      input: card.querySelector('#shopPayUrlInput'),
      save: card.querySelector('#shopPayUrlSave'),
      note: card.querySelector('#shopPayUrlNote')
    };

    payUi.save.addEventListener('click', savePayUrl);

    /* Подтянуть текущую ссылку: она приходит в listProducts (payUrl) */
    apiPost({ action: 'listProducts' }).then(function (res) {
      if (res && res.ok && res.payUrl) {
        payUrlCache = res.payUrl;
        if (payUi && !payUi.input.value) payUi.input.value = res.payUrl;
      }
    });
  }

  function savePayUrl() {
    if (!payUi) return;
    var session = sessionStorage.getItem(SESSION_KEY) || '';
    if (!session) { adminNote(payUi.note, 'Нет доступа: войдите в админку заново', false); return; }

    var url = String(payUi.input.value || '').trim();
    if (url && !/^https?:\/\//i.test(url)) {
      adminNote(payUi.note, 'Ссылка должна начинаться с https://', false);
      return;
    }

    payUi.save.disabled = true;
    payUi.save.textContent = 'Сохраняем…';

    apiPost({ action: 'saveShopPayUrl', session: session, url: url }).then(function (res) {
      payUi.save.disabled = false;
      payUi.save.textContent = 'Сохранить ссылку';
      if (res && res.ok) {
        payUrlCache = url;
        adminNote(payUi.note, url ? 'Ссылка сохранена' : 'Ссылка удалена', true);
      } else {
        adminNote(payUi.note, 'Не сохранено: ' + ((res && res.error) || 'нет связи с сервером'), false);
      }
    });
  }

  /* ---------------- Админка: «Магазин — заказы» ---------------- */
  function buildOrdersCard() {
    if (ordersUi) return;
    var shopCard = $('shopAdmin');
    if (!shopCard) return;

    var anchor = $('shopPayAdmin') || shopCard;

    var card = document.createElement('div');
    card.className = 'card';
    card.id = 'shopOrdersAdmin';
    card.innerHTML = '' +
      '<div class="tg-head"><div>' +
        '<div class="tg-title">Магазин — заказы</div>' +
        '<div class="tg-sub">Заказы из корзины и их статус</div>' +
      '</div><span class="tg-pill" id="shopOrdersCount">0</span></div>' +
      '<p class="refresh-note" id="shopOrdersNote" aria-live="polite"></p>' +
      '<button type="button" class="btn btn-ghost btn-block btn-sm" id="shopOrdersRefresh">Обновить список</button>' +
      '<div id="shopOrdersList"></div>';

    anchor.parentNode.insertBefore(card, anchor.nextSibling);

    ordersUi = {
      count: card.querySelector('#shopOrdersCount'),
      note: card.querySelector('#shopOrdersNote'),
      list: card.querySelector('#shopOrdersList'),
      refresh: card.querySelector('#shopOrdersRefresh')
    };

    ordersUi.refresh.addEventListener('click', loadShopOrders);
    loadShopOrders();
  }

  function loadShopOrders() {
    if (!ordersUi) return;
    var session = sessionStorage.getItem(SESSION_KEY) || '';
    if (!session) { adminNote(ordersUi.note, 'Нет доступа: войдите в админку заново', false); return; }

    adminNote(ordersUi.note, 'Загружаем…', true);
    apiPost({ action: 'listShopOrders', session: session }).then(function (res) {
      if (!(res && res.ok)) {
        adminNote(ordersUi.note, 'Не загружено: ' + ((res && res.error) || 'нет связи с сервером'), false);
        return;
      }
      renderShopOrders(res.orders || []);
      adminNote(ordersUi.note, '', true);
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
    if (!session) { adminNote(ordersUi && ordersUi.note, 'Нет доступа: войдите в админку заново', false); return; }

    apiPost({ action: 'setShopOrderStatus', session: session, id: id, status: status }).then(function (res) {
      if (!(res && res.ok)) {
        adminNote(ordersUi && ordersUi.note, 'Не изменено: ' + ((res && res.error) || 'нет связи с сервером'), false);
        return;
      }
      renderShopOrders(res.orders || []);
      adminNote(ordersUi && ordersUi.note, 'Статус заказа №' + id + ' изменён', true);
    });
  }

  /* ---------------- Делегирование событий ---------------- */
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;

    if (t.closest('#cartPayBtn')) { pay(); return; }

    var so = t.closest('[data-so-status]');
    if (so && !so.disabled) {
      setOrderStatus(so.getAttribute('data-so-id'), so.getAttribute('data-so-status'));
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

      if (!payUi || !ordersUi) {
        var panel = $('adminPanel');
        if (panel && !panel.classList.contains('hidden') && $('shopAdmin')) {
          buildPayCard();
          buildOrdersCard();
        }
      }
    } catch (e) {}
  }

  function start() {
    if (window.__shopPayStarted) return;
    window.__shopPayStarted = true;

    injectCss();
    setInterval(tick, 400);
    tick();
    handleReturn();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
