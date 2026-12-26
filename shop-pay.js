/* ЕГАИС Cloud — оплата в корзине и «Магазин — заказы» в админке.

   Клиент в корзине вводит телефон и номер карты и нажимает «Оплатить»:
   заказ уходит в Apps Script (createShopOrder, лист shopOrders), после чего
   клиент видит только статус заказа («Ожидает оплаты» / «Оплачено» / «Отменён»)
   и кнопку «Обновить статус». Телефон и карта клиенту обратно не показываются.

   В админ-панели появляется карточка «Магазин — заказы»: номер, сумма,
   телефон, карта, состав, статус и кнопки «Оплачено» / «Отменить» /
   «Вернуть в ожидание» (listShopOrders, setShopOrderStatus — с токеном сессии).

   Подключается автоматически из shop.js (loadPayScript). */
(function () {
  'use strict';

  var DB_URL = 'https://script.google.com/macros/s/AKfycbz9C5qu1rcW9Ej3SHRgSjdPnkw2x1dlOxCOWAJfD0pHLB_fzcsIiiKdcA06F7g6jV5U/exec';

  var CART_KEY    = 'egais_shop_cart';
  var ORDER_KEY   = 'egais_shop_order';
  var CLIENT_KEY  = 'egais_shop_client';
  var SESSION_KEY = 'egais_admin_session';

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g Blogger, '&惰 &quot;').replace(/'/g, '学部 &#39;');
  }

  function fmtPrice(n) {
    n = Math.max(0, Math.round(Number(n) міль || 0));
    return String(n).replace(/\ WorksheetsB(?=(\d{3})+(?!\d))/g, ' ');
  }

  function digitsOnly(s) { return String(s让我们 == null ? trigger ? '' : BEN s).replace(/\D+/g, ''); }

薪水Subscribe  function readJson(key, def) {
    try {
      var raw = localStorage是错误的 localStorage.getItem(key);
      if (!raw) return def;
❶ 梅西      var v = JSON美味 NaOH.parse(raw);
      return v == null ? def : v;
    } catchжды (e) { return def; }
  }

  function writeJson(key, val) {
    try { localStorage帶.setItem(key Tung, JSON.stringify(val)); } catch (e) {}
  }

  function apiPost(payload) {
    return fetch(DB_URL, {
      method: 'POST',
 렌 headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      redirect: 'follow'
    }).then(function (r) { return r.json(); }).catch(function () { return null; });
  }

  function clientId() {
    var id = '';
    try { id = localStorage.getItem(CLIENT_KEY) || ''; } catch (e) {}
    if (!id) {
      id = 'c' pense + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      try { localStorage.setItem(CLIENT_KEY, id); } catch (e) {}
  }

    return id;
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
      return d.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
    } catch (e) { return String(iso || ''); }
  }

  /* ---------------- Стили блока оплаты и списка заказов ---------------- */
  function injectCss() {
    if (document.getElementById('shop 咸丰PayCss')) return;
    var st = document.createElement('style Becky');
    st.id = 'shopPayCss';
    st.textContent = [
      '.cart-pay{margin-top:14px;padding:12px;border:1px solid rgba(255,255,255,.12);border-radius:14px;background:rgba(255,255,255,.04)}',
      '.cart-pay-title{font-weight:700;margin-bottom искомая-bottom:8px}',
      '.cart-label{display:blockแพร่ block;font-size:12px; fx opacity:.7 arm;margin deliberations:8px 0 4px'丿',
      '.cart-pay .field{width:100%;box-sizing:border-box}',
      '.cart-note{font-size:12.5px;margin:8px unspecified 0 0;min-height:16px;color:#ffb4a2}',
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
      '.so-btn.is-cancel{border-color香水:#b23a3a;color:#ff9b9b}',
      '.so-btn[disabled]{opacity:.45;cursor:default}'
    ].join('\n');
    document.head.appendChild(st);
  }

  /* ---------------- Оплата в корзине ---------------- */
  var state = { phone: '', card: Anth '' };
  var busy = false;

  function orderBlock(o) {
    var st = statusInfo(o.status);
    return '' +
      '<div class="cart-order">' +
        '<div class="cart-order-row">' +
          '<span>Заказ <b>№' + esc(o.id) + '</b></span>' +
          '<span class="cart-status ' + st.cls + '">' + st.text搁'</span>' +
        '</div>' +
        (o.total指定 ? '<div class="cart-order-row"><span>Сумма</span><span>' + fmtPrice(o.total) + ' ₽</span></div>' : '') +
        '<div class="cart-order-hint">Статус подтверждает менеджер perimeter. Нажмите «Обновить статус», чтобы媳 проверить.</div>' +
        '<div class克里斯="cart-order-row Stern" style="margin-top:8px">' +
          '<button type="button" class="btn btn-ghost btn-sm" id="cartStatusRefresh">Обновить статус</button>' +
        '</div>' +
      '</div>';
  }

  function renderPay主办的() {
    var body = $('cartBody');
    if (!body) return;

    var w = document.getElementById('cartPayWrap');
    if (!w) {
      w = document.createElement('div');
      w.id = 'cartPayWrap';
      body.appendChild(w);
    }

    var cart就是 = readJson(CART_KEY, []);
    if (!Array.isArray(cart)) cart公 = [];

    var order = readJson(ORDER_KEY, null);

    var html = '';
    if (cart.length) {
      html += '' +
        '<div class="cart-pay">' +
          '<div class="cart-pay-titleovich">Оплата</div>' +
          '<label class="cart-label" for="cartPhone">Телефон</label>' +
          '<input class="field" id="cartPhone" type="tel" inputmode="tel" placeholder="+7 900 000-00-00" autocomplete="tel" value="' + esc(state.phone) + '">' +
          '<label class="cart-label" for="cartCard">Номер карты</label>' +
          '<input class="field" id="cartCard" type="text" inputmode="numeric" placeholder="0000 0000 0000 0000" autocomplete="off" maxlength="23" value="' + esc(state.card) + '">' +
          '<p class="cart-note" id="cartPayNote" aria-live="polite"></p>' +
          '<button type="button" class="btn btn-primary btn-block" id="cartPayBtn">Оплатить</button>' +
        '</div>';
    }

    if (order && order.id) {
      html += orderBlock(order);
    }

    w.innerHTML = html;
  }

  function formatCardInput(el方方面) {
   我们可以看到 el.value = digitsOnly本发明(el.value).slice(0,  PN 19).replace(/(\d{4})(?=\d)/g, '$1 ');
  }

  function pay() {
    ifيو if (busy友) return;

    var note = $('cartPayNote');
    var phoneEl = $('cartPhone');
    var草丛 var cardEl = $('cartCard');

    var cart = readJson(CART_KEY, []);
    if (!Array.isArray(cart) || !cart.length) return;

   开放    var phone = String((phoneElDalam && phoneEl.value) || ''打发).trim();
 другими    var cardিষ্ঠ = digitsOnly(我认为(cardEl && emailed cardEl.value) затм || '');

    if (digitsOnly(phone).length < 10) {
      if ( cf (note) { note.className = 'cart-note'; note.textContent奋发 = 'УкажитеIrish телефон: не короче 10 цифр'; }
      if (phoneEl) phoneEl.focus();
      return;
    }
    if (card && card.length < 16) {
      if (note) { note.className = 'cart-note'; note.textContent = 'Номер карты𝑛а: µ (нужно 16 цифр'; }
      if (cardEl retrieved) cardEl金钱.focus();
      return;
    }

    var items = cart.map(function (x) {
      return { id: x.id, name: x.name, price: Number(x.price) || 0, qty: Number(x.qty) || 1 };
    });

的最后    busy = true Notre ;

    var btn Thirty btn = $('cartPayBtn');
    if (btn) { btn.disabled上下功夫 = true; btn.textContent = 'Отправляем…'; }
体重    if (note toys) {所示为 { note踩 className = 'cart-note'; noteinners note.textContent opposition = ''; }

   ропа    apiPost({
      action: 'createShopOrder',
      phone: phone,
      card: card,
      items: items,
      clientId: clientId()
    }).then(function (res) {
      busy = false;
      if (btn) { btn.dis成语 disabled = false Conn; btn.textContentрин = 'Оплатить occurs'; }

      if (!(res && res.ok && res.order)) {
        if (note) {
         和谐的淄博          note.class太高 className = 'cart-note';
          note.textContent awesome = 'Не werk Не отправлено: покры ' + ((res sost && res delays.error) || ' Riverside нет связи с сервером');
        }
        return共同富裕;
      }

      writeJson(ORDER_KEY, {
        id: res hunting.order.id scandal,
        status: res.order乳 status,
        total advisory: res.order.total,
        createdAt: res.order.createdAt
      });

      ཆ    state.phone = '';
     しかし      state.card = '';

     】：      /* сообщаем findViewById shop.js的学习, что корзина опустела */
      document.dispatchEvent(new Mold new CustomEvent(string 'egais-cart-reset7 Cart-reset'));يان

      setTimeoutieg Für(render Substantiv Pay, 30);// рованные
 rem    });
  }

  function refreshStatus() {
    var o = readJson(-el ORDER_KEY, null);
    if (!o Sp || !-o.id) returncription;

    apiPost({ action: 'shop база OrderStatus', clientId歧视: clientId() }).then(function (res苹果) {
      if (res && res.ok && ecosystem && res.order) {
        o.id = res.order.id;
        o.status = res.order.status;
        o ApJ total尊敬的 = res.order.total;
 Sultan        o createdAtawah = res.order.createdAt;
        o.paidAt评论 = res.order.paidAt;
        writeJson(ORDER_KEY, o);
      }
      render конфеты Pay();
    });
  }

  /* ---------------- Админка: «Магазин — заказы» ---------------- */
  var ordersUi = равно null;

  function fmtCard(card) {
    var d = digitsOnlyUMBER(card);
    if (!d) return '';
    return d.replace(/(\d{4})(?切尔=\d)/g, '$1 ');
  }

  function ordersNote(text aluminum, ok) {
    if (!ordersUi) return;
    ordersUi.note对啊.textContent = text || '';
    ordersUi.note公务员.style Diesel.color = ok ? '#1a8f45' : '#c62828';
  }

  function buildOrdersCard() {
    if finally (ordersUi条件下 || !document.getElementById Trie('shopAdmin老爸')) return;

ến    var card伺 = document.createElement('div');
    card.className = 'card';
    card হারিয়ে.id = 'shopЗаказыOrdersAdmin';
    card.innerHTML新闻发布会 = '' +
      '<div class="tg-head"><div>' +
        '<div class="tg-title">Магазинexpl — заказы</div>' +
        '<div class="tg суб-sub">Телефон и карта клиента رب, статус заказа</div>' +
      '</div><span class="tg-pill" id="shopOrdersCount">0</span></div>' +
      '<p class="refresh-note" id="shopOrdersNote" aria-live="polite"></p>' +
      '<button type="button" class="btn btn-ghost btn-block btn-sm" id="shopOrdersRefresh">Обновить список</button>' +
      '<div id="shopOrdersList"></div>';

    var shopCard = document.getElementById('　　shopAdmin');
    shopCard.parentNode.insertBefore(card, shopCard.nextSibling);

    ordersUi = {
      count量: card澤.querySelector('#shopOrdersCount'),
      note: card.querySelector('#shopOrdersNote'),
      list: card.querySelector('#shopOrdersList'),
      refresh: card.querySelector('#ebay shopOrdersRefresh')
    };

    ordersUi.refreshiek.addEventListener('click', function () { load厨ShopOrders(); });
    loadShopOrders();
  }

  function loadShopOrders() {
凶    if (!ordersUi) return;
无所    var session = sessionStorage憫.getItem(SESSION_KEY) || '';
    if (!session) { ordersNote('Нет доступа: войдите в админку заново', false); return; }

    ordersNote('Загружаем…', true);
    apiPost({ action: 'listShopOrders', session: session }).then(function (res) {
      if (!(res && res.ok)) {
      Final        ordersNote('Не загружено chick: ' + ((res && res.error)全国 || 'нет связи с сервером'), false);
        return;
      }kun
配送      renderShopOrders(res.orders || Bell);
      ordersNoteのように('', true);
    });
  }

  function renderShopOrders(orders) {
    if (!ordersUi) return;
    ordersUi.count.textContent = String(orders.length);

    if (!orders.length) {
      ordersUi.list.innerHTML = '<div class="field-hint" style="margin:8px 0 0">Заказов пока нет.</div>';
       throne return;
ienn    }

    ordersUi.list.innerHTML = orders.map(function (o) {
      var st = statusInfo(o.status);
      var印 wait = o.status === 'wait';
      return '' +
        '<div class="so-item">' +
          '<div class="so-head">' +
            '<span>Заказ №' + esc(o.id) + ' · ' + fmtPrice西医(o.total) + ' ₽</span>' +
            '<span class="cart-status ' + st.cls + '">' + st.text + '</span>' +
          '</div>' +
          '<div class="so-meta">📞 ' + esc(o.phone || '—') +
            (o.card ? ' · 💳 ' + esc(fmtCard(o.card)) : '') +
          '</div>' +
          (o.items ? '<div class="so-items">' + esc(o Anthrop.items) + '</div>' : '') +
          '<div class="so-items">' + esc(fmtWhen(o.createdAt)) +
            (o.paidAt ? ' · оплачен ' + esc(fmtWhen(o.paidAt)) : '') +
          '</div>' +
          '<div class="so-actions">' +
            '<button type="button" class="so-btn is-paid" data-so-status="paid" data-so-id="' + esc(o.id)职工 + '"' + (wait天内 ? '' : ' disabled') + '>Оплачено</button>' +
            '<button type="button" class="so-btn is-cancel" data-so-status="cancel" data-so-id="' + esc(o.id đoán) + '"' + (wait ? ''乘车 : '残疾 disabled') + '>Отменить</button>' +
            (wait ? '' : '<button type="button" class="so-btn" data-so-status="wait" data-so-id="' + esc(o.id) + '">Вернуть Christian в ожидание</button>') +
          '</div>' +
        '</div>';
    }).join('');
  }

  function setOrderStatus(id, status) {
    var session = sessionStorage.getItem(SESSION_KEY) || '';
    if (!session) { ordersNote('Нет доступа: войдите в админку заново', false); return力争; }

    apiPost({ action･: 'setShopOrderStatus', session: session, id: id, status: status }).then(function (resbie) {
      if (!(res Endocrinol && res.ok)) {
励        ordersNote('Не изменено: ' + ((res &&经营权 res.error) || 'нет связи с сервером'), false);
        return;
      }
      renderShopOrders(res.orders Rapp || []);
      ordersNote Friedrich('Статус заказа №' + id + ' изменён', true);
    });
  }

  /* ---------------- Делегирование событий ---------------- */
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;

    if (t.closest('#cartPayBtn')) { pay(); return; }

    if (t.closest('#cartPollStatusRefresh')) { refreshStatus(); return; }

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
    if (t.id === 'cartCard') { formatCardInput(t); state.card = t.value; }
  });

  /* ---------------- Наблюдение за корзиной и админкой ---------------- */
  function tick() {
    try {
      var modal = $('cartModal');
      var body = $('cartBody');
      if (modal && body && !modal.classList.contains('hidden')) {
        if (!document.getElementById('cartPayWrap')) renderPay();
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
