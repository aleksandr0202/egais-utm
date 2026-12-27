/* ЕГАИС Cloud — порядок в админ-панели:
   1) все карточки магазина собираются в одну сворачиваемую секцию «Магазин»
      (и «Заявки» тоже сворачиваются, состояние запоминается);
   2) кнопка «Очистить историю» переименована в «Очистить историю заявок ЕГАИС»,
      рядом добавлена «Очистить историю магазина (заказы)» — action clearShopOrders;
   3) «Магазин — доступ»: вместо кнопки — ползунок вкл/выкл (.toggle, зелёный).
   Подключается из last-order.js после shop-fix.js. */
(function () {
  'use strict';
  if (window.__adminOrderStarted) return;
  window.__adminOrderStarted = true;

  var SHOP_CARDS   = ['shopAdmin', 'shopPayAdmin', 'shopOrdersAdmin', 'shopAccessAdmin'];
  var SESSION_KEY  = 'egais_admin_session';
  var SHOP_ACC_KEY = 'egais_admin_shop_acc';
  var ORD_ACC_KEY  = 'egais_admin_orders_acc';
  var ORDER_KEYS   = ['egais_shop_orders', 'egais_shop_order'];

  var apiUrlPromise = null;
  var acc = null;
  var toastTimer = null;
  var ordersInit = false;

  function $(id) { return document.getElementById(id); }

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

  function session() {
    try { return sessionStorage.getItem(SESSION_KEY) || ''; } catch (e) { return ''; }
  }

  function toast(text, ok) {
    var old = $('adminOrderToast');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    clearTimeout(toastTimer);
    var d = document.createElement('div');
    d.id = 'adminOrderToast';
    d.textContent = text;
    d.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9999;' +
      'background:' + (ok === false ? '#a12d2d' : '#1a8f45') + ';color:#fff;padding:12px 18px;' +
      'border-radius:12px;font-size:14px;box-shadow:0 6px 24px rgba(0,0,0,.35);max-width:90vw;text-align:center';
    document.body.appendChild(d);
    toastTimer = setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 4500);
  }

  /* ---------------- Стили ---------------- */
  function injectCss() {
    if ($('adminOrderCss')) return;
    var st = document.createElement('style');
    st.id = 'adminOrderCss';
    st.textContent = '' +
      '#shopAccBody > .card{margin-top:10px}' +
      '#shopAccBody > .card:first-child{margin-top:0}' +
      '#shopAccessAdmin .toggle{margin-top:4px}' +
      '#btnClearShop{margin-top:10px}';
    document.head.appendChild(st);
  }

  /* ---------------- Секция «Магазин»: сворачиваемая ---------------- */
  function ensureAcc() {
    if (acc && document.body.contains(acc.root)) return acc;
    acc = null;

    var panel = $('adminPanel');
    if (!panel || panel.classList.contains('hidden')) return null;

    var root = $('shopAcc');
    if (!root) {
      root = document.createElement('div');
      root.className = 'card admin-acc';
      root.id = 'shopAcc';
      root.innerHTML = '' +
        '<button type="button" class="admin-acc-head" id="shopAccToggle" aria-expanded="true" aria-controls="shopAccBody">' +
          '<span class="admin-acc-title">Магазин</span>' +
          '<span class="admin-acc-count" id="shopAccCount">0</span>' +
          '<span class="admin-acc-arrow" aria-hidden="true">' +
            '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>' +
          '</span>' +
        '</button>' +
        '<div class="admin-acc-body" id="shopAccBody"></div>';

      var clearBtn = $('btnClearAll');
      if (clearBtn && clearBtn.parentNode === panel) panel.insertBefore(root, clearBtn);
      else panel.appendChild(root);
    }

    acc = {
      root: root,
      body: root.querySelector('#shopAccBody'),
      toggle: root.querySelector('#shopAccToggle'),
      count: root.querySelector('#shopAccCount')
    };

    acc.toggle.addEventListener('click', function () {
      var collapsed = acc.body.classList.toggle('hidden');
      acc.root.classList.toggle('is-collapsed', collapsed);
      acc.toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      try { localStorage.setItem(SHOP_ACC_KEY, collapsed ? '0' : '1'); } catch (e) {}
    });

    /* По умолчанию — свёрнуто; если человек разворачивал — помним */
    var saved = '';
    try { saved = localStorage.getItem(SHOP_ACC_KEY) || ''; } catch (e) {}
    if (saved !== '1') {
      acc.body.classList.add('hidden');
      acc.root.classList.add('is-collapsed');
      acc.toggle.setAttribute('aria-expanded', 'false');
    }

    return acc;
  }

  /* Карточки магазина (их создают shop.js, shop-pay.js, shop-fix.js)
     переносим внутрь секции «Магазин» и держим в одном порядке */
  function syncCards() {
    var a = ensureAcc();
    if (!a) return;

    var want = [];
    for (var i = 0; i < SHOP_CARDS.length; i++) {
      var el = $(SHOP_CARDS[i]);
      if (el) want.push(el);
    }

    var kids = a.body.children;
    var same = kids.length === want.length;
    if (same) {
      for (var k = 0; k < want.length; k++) {
        if (kids[k] !== want[k]) { same = false; break; }
      }
    }
    if (!same) {
      for (var m = 0; m < want.length; m++) a.body.appendChild(want[m]);
    }

    /* счётчик у заголовка — сколько товаров */
    var pc = $('shopAdminCount');
    var n = pc ? String(pc.textContent || '').trim() : '';
    if (a.count) a.count.textContent = n || '';
  }

  /* ---------------- «Заявки»: тоже сворачиваются, состояние помним ---------------- */
  function syncOrdersAcc() {
    if (ordersInit) return;
    var body = $('ordersAccBody');
    var toggle = $('ordersAccToggle');
    var root = $('ordersAcc');
    if (!body || !toggle) return;

    ordersInit = true;

    var saved = '';
    try { saved = localStorage.getItem(ORD_ACC_KEY) || ''; } catch (e) {}
    if (saved === '1') {
      body.classList.remove('hidden');
      if (root) root.classList.remove('is-collapsed');
      toggle.setAttribute('aria-expanded', 'true');
    } else {
      body.classList.add('hidden');
      if (root) root.classList.add('is-collapsed');
      toggle.setAttribute('aria-expanded', 'false');
    }

    /* script.js уже переключает классы — мы просто запоминаем итог */
    toggle.addEventListener('click', function () {
      var collapsed = body.classList.contains('hidden');
      try { localStorage.setItem(ORD_ACC_KEY, collapsed ? '0' : '1'); } catch (e) {}
    });
  }

  /* ---------------- Кнопки очистки ---------------- */
  function syncClearBtns() {
    var btn = $('btnClearAll');
    if (!btn) return;

    if (String(btn.textContent || '').trim() !== 'Очистить историю заявок ЕГАИС') {
      btn.textContent = 'Очистить историю заявок ЕГАИС';
    }

    if ($('btnClearShop') || !btn.parentNode) return;

    var b2 = document.createElement('button');
    b2.type = 'button';
    b2.className = 'btn btn-danger-ghost btn-block';
    b2.id = 'btnClearShop';
    b2.style.marginTop = '10px';
    b2.textContent = 'Очистить историю магазина (заказы)';
    btn.parentNode.insertBefore(b2, btn.nextSibling);
    b2.addEventListener('click', clearShopHistory);
  }

  function clearShopHistory() {
    if (!window.confirm('Очистить историю магазина? Все заказы клиентов будут удалены.')) return;

    var s = session();
    if (!s) { toast('Нет доступа: войдите в админку заново', false); return; }

    var b2 = $('btnClearShop');
    var label = b2 ? b2.textContent : '';
    if (b2) { b2.disabled = true; b2.textContent = 'Очищаем…'; }

    apiPost({ action: 'clearShopOrders', session: s }).then(function (res) {
      if (b2) { b2.disabled = false; b2.textContent = label; }

      if (res && res.ok) {
        for (var i = 0; i < ORDER_KEYS.length; i++) {
          try { localStorage.removeItem(ORDER_KEYS[i]); } catch (e) {}
        }
        var rf = $('shopOrdersRefresh');
        if (rf) { try { rf.click(); } catch (e) {} }
        toast('История магазина очищена', true);
      } else {
        toast('Не удалось очистить: ' + ((res && res.error) || 'нет связи с сервером'), false);
      }
    });
  }

  /* ---------------- «Магазин — доступ»: ползунок вместо кнопки ---------------- */
  function syncToggle() {
    var card = $('shopAccessAdmin');
    if (!card) return;

    var btn = card.querySelector('#shopAccessBtn');
    if (!btn) return;

    var t = card.querySelector('#shopAccessToggle');
    if (!t) {
      btn.style.display = 'none';

      t = document.createElement('button');
      t.type = 'button';
      t.className = 'toggle';
      t.id = 'shopAccessToggle';
      t.setAttribute('role', 'switch');
      t.setAttribute('aria-checked', 'true');
      t.innerHTML = '<span class="toggle-track"><span class="toggle-knob"></span></span>' +
                    '<span class="toggle-label">Магазин открыт для клиентов</span>';
      btn.parentNode.insertBefore(t, btn);

      t.addEventListener('click', function () {
        var b = card.querySelector('#shopAccessBtn');
        if (b && !b.disabled) b.click();
      });
    }

    /* Идёт сохранение (кнопка заблокирована) — ползунок не трогаем */
    if (btn.disabled) return;

    /* shop-fix.js: при закрытом магазине кнопка «Включить магазин»,
       при открытом — «Остановить магазин (тех. работы)» */
    var txt = String(btn.textContent || '');
    var on = txt.indexOf('Остановить') === 0;
    t.classList.toggle('is-on', on);
    t.setAttribute('aria-checked', on ? 'true' : 'false');
  }

  /* ---------------- Наблюдение ---------------- */
  function tick() {
    var panel = $('adminPanel');
    if (!panel || panel.classList.contains('hidden')) return;
    syncOrdersAcc();
    syncCards();
    syncClearBtns();
    syncToggle();
  }

  function start() {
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
