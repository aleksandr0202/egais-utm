/* ЕГАИС Cloud — окно «Моя последняя заявка» (3D) + загрузка модулей «Магазин» и 3D-главной.
   Самостоятельный скрипт: подключается в index.html после script.js,
   читает кэш заявок из localStorage и открывает объёмное окно
   при нажатии на карточку «Заявка онлайн».
   Также подключает splash.js (заставка при загрузке), home3d.js (3D-стиль главной), menu3d.js (3D-стиль бокового меню),
   shop.js (магазин), shop-photo.js (картинка товара файлом),
   shop-tabbar.js (нижняя панель магазина: Поиск · Заказы · Корзина · Магазин),
   shop-client.js (личный кабинет клиента: регистрация имя + телефон),
   shop-fix.js (компактная корзина, статус заказа по номеру),
   admin-order.js (порядок в админке) и adapt.js (адаптив под телефон/планшет/компьютер). */
(function () {
  'use strict';

  var CACHE_KEY   = 'egais_orders';
  var OUTBOX_KEY  = 'egais_outbox';
  var CURRENT_KEY = 'egais_current_order';
  var ASSET_VER   = '10';   /* версия ассетов: сбрасывает кэш браузера */

  function readJson(key, def) {
    try {
      var raw = localStorage.getItem(key);
      var v = raw ? JSON.parse(raw) : def;
      return Array.isArray(def) ? (Array.isArray(v) ? v : def) : v;
    } catch (e) { return def; }
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function fmtDate(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleString('ru-RU', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });
  }

  function relTime(iso) {
    var d = new Date(iso);
    if (!iso || isNaN(d.getTime())) return '';
    var diff = Date.now() - d.getTime();
    if (diff < 0) return 'только что';
    var min = Math.floor(diff / 60000);
    if (min < 1) return 'только что';
    if (min < 60) return min + ' мин назад';
    var h = Math.floor(min / 60);
    if (h < 24) return h + ' ч назад';
    var days = Math.floor(h / 24);
    if (days === 1) return 'вчера';
    if (days < 30) return days + ' дн назад';
    var mo = Math.floor(days / 30);
    if (mo < 12) return mo + ' мес назад';
    return Math.floor(mo / 12) + ' г назад';
  }

  /* Последняя заявка этого устройства: по egais_current_order,
     иначе — самая свежая из кэша и очереди */
  function lastOrder() {
    var cached = readJson(CACHE_KEY, []);
    var outbox = readJson(OUTBOX_KEY, []);
    var cid = localStorage.getItem(CURRENT_KEY) || '';

    var seen = {};
    cached.forEach(function (o) { if (o && o.clientId) seen[o.clientId] = true; });

    var pending = outbox
      .filter(function (o) { return o && !seen[o.clientId]; })
      .map(function (o) {
        return {
          clientId: o.clientId, id: '', address: o.address,
          createdAt: o.createdAt, status: 'pending', _pending: true
        };
      });

    var all = pending.concat(cached).filter(Boolean);

    if (cid) {
      for (var i = 0; i < all.length; i++) {
        if (all[i].clientId === cid) return all[i];
      }
    }

    all.sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
    return all[0] || null;
  }

  /* ---------- Стили окна: объёмная 3D-карточка ---------- */
  function injectStyles() {
    if (document.getElementById('lastOrderStyle')) return;
    var st = document.createElement('style');
    st.id = 'lastOrderStyle';
    st.textContent = [
      '#lastOrderModal .modal-card{max-width:440px;background:transparent;border:0;box-shadow:none;padding:0}',
      '.lo-wrap{perspective:900px}',
      '.lo-card{position:relative;transform-style:preserve-3d;background:linear-gradient(160deg,#ffffff 0%,#f4f8ff 100%);border:1px solid #dbe7f5;border-radius:20px;padding:20px 18px 16px;box-shadow:0 2px 4px rgba(16,42,76,.10),0 14px 34px rgba(16,42,76,.24),0 30px 60px rgba(16,42,76,.16),inset 0 1px 0 rgba(255,255,255,.95);animation:loIn .32s cubic-bezier(.2,.8,.2,1) both}',
      '@keyframes loIn{from{opacity:0;transform:translateY(18px) rotateX(8deg) scale(.96)}to{opacity:1;transform:none}}',
      '.lo-card::after{content:"";position:absolute;inset:0;border-radius:20px;background:linear-gradient(120deg,rgba(255,255,255,.75) 0%,rgba(255,255,255,0) 38%);pointer-events:none}',
      '.lo-top{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:14px;position:relative;z-index:1}',
      '.lo-num{font-size:26px;font-weight:800;letter-spacing:.5px;color:#0a4b8c;line-height:1;text-shadow:0 2px 2px rgba(10,75,140,.14)}',
      '.lo-num small{display:block;font-size:11px;font-weight:600;letter-spacing:1.2px;text-transform:uppercase;color:#7b8ea3;margin-bottom:6px;text-shadow:none}',
      '.lo-status{font-size:12px;font-weight:700;padding:6px 12px;border-radius:999px;white-space:nowrap;margin-top:2px}',
      '.lo-status.is-wait{background:#fff4e0;color:#8a5a00;border:1px solid #f0c07a}',
      '.lo-status.is-ok{background:#e8f6ee;color:#1a7a42;border:1px solid #a9d9bb}',
      '.lo-status.is-off{background:#eef2f6;color:#5a6b7d;border:1px solid #d3dde8}',
      '.lo-rows{position:relative;z-index:1}',
      '.lo-row{display:flex;justify-content:space-between;gap:14px;padding:9px 0;border-bottom:1px solid #e8eff7;font-size:13.5px}',
      '.lo-row:last-child{border-bottom:0}',
      '.lo-row .lo-k{color:#7b8ea3;flex:none}',
      '.lo-row .lo-v{font-weight:600;text-align:right;word-break:break-word;color:#1a2b3d}',
      '.lo-ago{margin:12px 0 2px;font-size:12.5px;color:#1a8f45;font-weight:600;text-align:center;position:relative;z-index:1}',
      '.lo-actions{display:flex;gap:10px;margin-top:14px;position:relative;z-index:1}',
      '.lo-actions .btn{flex:1;margin-top:0;min-height:46px;font-size:14px}',
      '.lo-empty{text-align:center;padding:6px 4px 2px;position:relative;z-index:1}',
      '.lo-empty-ico{width:56px;height:56px;margin:0 auto 10px;border-radius:16px;display:grid;place-items:center;background:linear-gradient(160deg,#e8f1fb,#d7e5f4);color:#0a4b8c;box-shadow:0 6px 14px rgba(16,42,76,.14),inset 0 1px 0 #fff}',
      '.lo-empty-t{font-weight:700;color:#0a4b8c;margin-bottom:4px}',
      '.lo-empty-s{font-size:13px;color:#6b7d90;margin-bottom:14px}',
      'body.theme-dark .lo-card{background:linear-gradient(160deg,#243347 0%,#1e293b 100%);border-color:#334155;box-shadow:0 2px 4px rgba(0,0,0,.3),0 14px 34px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.08)}',
      'body.theme-dark .lo-card::after{background:linear-gradient(120deg,rgba(255,255,255,.10) 0%,rgba(255,255,255,0) 40%)}',
      'body.theme-dark .lo-num{color:#8ec5ff;text-shadow:0 2px 2px rgba(0,0,0,.35)}',
      'body.theme-dark .lo-num small,body.theme-dark .lo-row .lo-k{color:#94a8bf}',
      'body.theme-dark .lo-row{border-bottom-color:#334155}',
      'body.theme-dark .lo-row .lo-v{color:#f1f5f9}',
      'body.theme-dark .lo-empty-ico{background:linear-gradient(160deg,#2b3d55,#22304a);color:#8ec5ff}',
      'body.theme-dark .lo-empty-t{color:#8ec5ff}',
      'body.theme-dark .lo-empty-s{color:#a9bacd}',
      '@media (prefers-reduced-motion: reduce){.lo-card{animation:none}}'
    ].join('\n');
    document.head.appendChild(st);
  }

  /* ---------- Разметка окна ---------- */
  var ui = null;

  function ensureUi() {
    if (ui) return ui;
    injectStyles();

    var m = document.createElement('div');
    m.className = 'modal hidden';
    m.id = 'lastOrderModal';
    m.setAttribute('role', 'dialog');
    m.setAttribute('aria-modal', 'true');
    m.setAttribute('aria-labelledby', 'lastOrderTitle');
    m.innerHTML = '' +
      '<div class="modal-backdrop" data-lo-close></div>' +
      '<div class="modal-card">' +
        '<div class="lo-wrap">' +
          '<div class="lo-card" id="lastOrderCard">' +
            '<div class="lo-top">' +
              '<div class="lo-num"><small id="lastOrderTitle">Моя последняя заявка</small><span id="loNum">—</span></div>' +
              '<span class="lo-status is-off" id="loStatus">—</span>' +
            '</div>' +
            '<div class="lo-rows" id="loRows"></div>' +
            '<div class="lo-ago" id="loAgo"></div>' +
            '<div class="lo-actions">' +
              '<button type="button" class="btn btn-primary btn-sm" id="loRefresh">Проверить статус</button>' +
              '<button type="button" class="btn btn-ghost btn-sm" data-lo-close>Закрыть</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(m);

    ui = {
      root: m,
      num: m.querySelector('#loNum'),
      status: m.querySelector('#loStatus'),
      rows: m.querySelector('#loRows'),
      ago: m.querySelector('#loAgo'),
      refresh: m.querySelector('#loRefresh')
    };

    m.addEventListener('click', function (e) {
      if (e.target.closest('[data-lo-close]')) closeWindow();
    });

    ui.refresh.addEventListener('click', function () {
      render();
    });

    return ui;
  }

  function statusView(o) {
    if (o._pending) return { cls: 'is-wait', text: 'Ждёт отправки' };
    if (o.status === 'accepted') return { cls: 'is-ok', text: 'Накладные приняты' };
    return { cls: 'is-wait', text: 'В обработке' };
  }

  function render() {
    var u = ensureUi();
    var o = lastOrder();

    if (!o) {
      u.num.textContent = '—';
      u.status.className = 'lo-status is-off';
      u.status.textContent = 'Заявок нет';
      u.ago.textContent = '';
      u.rows.innerHTML = '' +
        '<div class="lo-empty">' +
          '<div class="lo-empty-ico">' +
            '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/></svg>' +
          '</div>' +
          '<div class="lo-empty-t">Заявок пока нет</div>' +
          '<div class="lo-empty-s">Отправьте первую заявку — она появится здесь.</div>' +
        '</div>';
      u.refresh.style.display = 'none';
      return;
    }

    var st = statusView(o);

    u.num.textContent = o.id ? ('№' + o.id) : '—';
    u.status.className = 'lo-status ' + st.cls;
    u.status.textContent = st.text;

    u.rows.innerHTML = '' +
      '<div class="lo-row"><span class="lo-k">Адрес</span><span class="lo-v">' + esc(o.address) + '</span></div>' +
      '<div class="lo-row"><span class="lo-k">Отправлена</span><span class="lo-v">' + esc(fmtDate(o.createdAt)) + '</span></div>' +
      '<div class="lo-row"><span class="lo-k">Статус</span><span class="lo-v">' + esc(st.text) + '</span></div>' +
      (o.id ? '' : '<div class="lo-row"><span class="lo-k">Номер</span><span class="lo-v">присвоится после отправки</span></div>');

    u.ago.textContent = o.createdAt ? ('это было ' + relTime(o.createdAt)) : '';
    u.refresh.style.display = '';
  }

  function openWindow() {
    var u = ensureUi();
    render();
    u.root.classList.remove('hidden');
    document.body.classList.add('modal-open');
    document.body.style.overflow = 'hidden';
  }

  function closeWindow() {
    if (!ui) return;
    ui.root.classList.add('hidden');
    document.body.classList.remove('modal-open');
    document.body.style.overflow = '';
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && ui && !ui.root.classList.contains('hidden')) closeWindow();
  });

  /* ---------- Нажатие на карточку «Заявка онлайн» ---------- */
  function bindCard() {
    var live = document.getElementById('liveOnline');
    if (!live) return;
    var card = live.closest('.feature');
    if (!card) return;

    card.style.cursor = 'pointer';
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');
    card.setAttribute('aria-label', 'Показать мою последнюю заявку');

    card.addEventListener('click', function (e) {
      if (e && e.preventDefault) e.preventDefault();
      openWindow();
    });

    card.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openWindow();
      }
    });
  }

  /* ---------- Загрузка модулей заставки, «Магазин», 3D-главной, меню и картинок ---------- */
  function loadScript(id, src) {
    if (document.getElementById(id)) return;
    var s = document.createElement('script');
    s.id = id;
    s.src = src;
    s.defer = true;
    document.body.appendChild(s);
  }

  function loadShop() {
    loadScript('splashScript', 'splash.js?v=' + ASSET_VER);
    loadScript('adaptScript', 'adapt.js?v=' + ASSET_VER);
    loadScript('home3dScript', 'home3d.js?v=' + ASSET_VER);
    loadScript('menu3dScript', 'menu3d.js?v=' + ASSET_VER);
    loadScript('shopScript', 'shop.js?v=' + ASSET_VER);
    loadScript('shopPhotoScript', 'shop-photo.js?v=' + ASSET_VER);
    loadScript('shopTabbarScript', 'shop-tabbar.js?v=' + ASSET_VER);
    loadScript('shopClientScript', 'shop-client.js?v=' + ASSET_VER);
    loadScript('shopFixScript', 'shop-fix.js?v=' + ASSET_VER);
    loadScript('adminOrderScript', 'admin-order.js?v=' + ASSET_VER);
  }

  function start() {
    injectStyles();
    bindCard();
    loadShop();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
