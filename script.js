/* ЕГАИС УТМ — приём накладных. Клиентская логика. */
(function () {
  'use strict';

  /* =========================================================
     1. КОНСТАНТЫ
     ========================================================= */
  const ADMIN_PASSWORD = 'admin';            // Пароль-заглушка админ-панели. Замените при необходимости.
  const STORAGE_KEY    = 'egais_orders';     // Ключ localStorage со списком заявок
  const CURRENT_KEY    = 'egais_current_order'; // Номер последней заявки пользователя
  const ADMIN_SESSION  = 'egais_admin_session';
  const LOGO_TAPS      = 5;                  // Сколько быстрых нажатий по логотипу открывают админку

  const CLOCK_ICON = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  const CHECK_ICON = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 12.4l2.7 2.7L16 9.6"/></svg>';

  /* =========================================================
     2. TELEGRAM-УВЕДОМЛЕНИЯ (ЗАГЛУШКА)
     ---------------------------------------------------------
     Чтобы включить реальную отправку, раскомментируйте блок
     ниже и подставьте свои BOT_TOKEN и CHAT_ID.
     ========================================================= */
  async function sendTelegramNotification(text) {
    // TODO: настроить локально позже
    // const BOT_TOKEN = 'ВСТАВЬТЕ_ТОКЕН';
    // const CHAT_ID = 'ВСТАВЬТЕ_CHAT_ID';
    // await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    //   method: 'POST',
    //   headers: { 'Content-Type': 'application/json' },
    //   body: JSON.stringify({ chat_id: CHAT_ID, text, parse_mode: 'HTML' })
    // });
    console.log('[Telegram]', text);
  }

  /* =========================================================
     3. ХРАНИЛИЩЕ
     ========================================================= */
  function loadOrders() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  function saveOrders(list) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  }

  function nextId(list) {
    let max = 0;
    list.forEach(function (o) {
      const n = parseInt(o && o.id, 10);
      if (!isNaN(n) && n > max) max = n;
    });
    return String(max + 1).padStart(4, '0').slice(-4);
  }

  function findOrder(id) {
    return loadOrders().find(function (o) { return o.id === id; }) || null;
  }

  function formatDate(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleString('ru-RU', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* =========================================================
     4. ЭЛЕМЕНТЫ
     ========================================================= */
  const $ = function (id) { return document.getElementById(id); };

  const screens = {
    home:    $('screen-home'),
    form:    $('screen-form'),
    status:  $('screen-status'),
    support: $('screen-support'),
    admin:   $('screen-admin')
  };

  const logoBtn        = $('logoBtn');
  const badge          = $('adminBadge');
  const btnStart       = $('btnStart');
  const btnSupport     = $('btnSupport');
  const btnSupportBack = $('btnSupportBack');
  const btnBack        = $('btnBack');
  const btnCancel      = $('btnCancel');
  const orderForm      = $('orderForm');
  const addressInput   = $('address');
  const btnSubmit      = $('btnSubmit');
  const btnStatusBack  = $('btnStatusBack');
  const btnRefresh     = $('btnRefresh');
  const btnNewOrder    = $('btnNewOrder');
  const refreshNote    = $('refreshNote');
  const statusBanner   = $('statusBanner');
  const statusIcon     = $('statusIcon');
  const statusTitle    = $('statusTitle');
  const statusSub      = $('statusSub');
  const detailNumber   = $('detailNumber');
  const detailAddress  = $('detailAddress');
  const detailDate     = $('detailDate');
  const adminLogin     = $('adminLogin');
  const adminPanel     = $('adminPanel');
  const adminPassword  = $('adminPassword');
  const adminError     = $('adminError');
  const btnAdminLogin  = $('btnAdminLogin');
  const btnAdminExit   = $('btnAdminExit');
  const ordersList     = $('ordersList');
  const btnClearAll    = $('btnClearAll');
  const statAll        = $('statAll');
  const statPending    = $('statPending');
  const statAccepted   = $('statAccepted');

  let currentScreen = 'home';

  /* =========================================================
     5. НАВИГАЦИЯ ПО ЭКРАНАМ
     ========================================================= */
  function showScreen(name) {
    Object.keys(screens).forEach(function (key) {
      screens[key].classList.toggle('is-active', key === name);
    });
    currentScreen = name;
    window.scrollTo(0, 0);
  }

  /* =========================================================
     6. БЕЙДЖ НОВЫХ ЗАЯВОК
     ========================================================= */
  function updateBadge() {
    const pending = loadOrders().filter(function (o) { return o.status === 'pending'; }).length;
    if (pending > 0) {
      badge.textContent = pending > 99 ? '99+' : String(pending);
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  }

  /* =========================================================
     7. ЭКРАН 2 — ФОРМА ЗАЯВКИ
     ========================================================= */
  function openForm() {
    addressInput.value = '';
    btnSubmit.disabled = true;
    showScreen('form');
    setTimeout(function () { addressInput.focus(); }, 220);
  }

  addressInput.addEventListener('input', function () {
    btnSubmit.disabled = addressInput.value.trim().length < 5;
  });

  btnStart.addEventListener('click', openForm);

  btnBack.addEventListener('click', function () { showScreen('home'); });
  btnCancel.addEventListener('click', function () {
    addressInput.value = '';
    btnSubmit.disabled = true;
    showScreen('home');
  });

  orderForm.addEventListener('submit', function (event) {
    event.preventDefault();
    const address = addressInput.value.trim();
    if (address.length < 5) return;

    const list = loadOrders();
    const order = {
      id: nextId(list),
      address: address,
      createdAt: new Date().toISOString(),
      status: 'pending'
    };
    list.push(order);
    saveOrders(list);
    localStorage.setItem(CURRENT_KEY, order.id);

    updateBadge();
    renderStatus(order);
    showScreen('status');
    refreshNote.textContent = '';

    sendTelegramNotification(
      '🆕 Новая заявка №' + order.id + '\nАдрес: ' + order.address + '\nВремя: ' + formatDate(order.createdAt)
    );
  });

  /* =========================================================
     8. ЭКРАН 3 — СТАТУС
     ========================================================= */
  function renderStatus(order) {
    if (!order) return;
    const accepted = order.status === 'accepted';

    statusBanner.classList.toggle('is-pending', !accepted);
    statusBanner.classList.toggle('is-accepted', accepted);
    statusIcon.innerHTML = accepted ? CHECK_ICON : CLOCK_ICON;

    statusTitle.textContent = accepted ? 'Накладные приняты' : 'Ваша заявка в обработке';
    statusSub.textContent = accepted
      ? 'Накладные успешно приняты. Спасибо за обращение.'
      : 'Заявка №' + order.id + ' принята. Ожидайте подтверждения.';

    detailNumber.textContent = '№' + order.id;
    detailAddress.textContent = order.address;
    detailDate.textContent = formatDate(order.createdAt);
  }

  function refreshCurrentOrder(showMessage) {
    const id = localStorage.getItem(CURRENT_KEY);
    const order = id ? findOrder(id) : null;
    if (!order) {
      if (showMessage) refreshNote.textContent = 'Заявка не найдена. Оформите новую заявку.';
      return null;
    }
    renderStatus(order);
    if (showMessage) {
      refreshNote.textContent = order.status === 'accepted'
        ? 'Статус обновлён: накладные приняты.'
        : 'Статус обновлён: заявка всё ещё в обработке.';
    }
    return order;
  }

  btnRefresh.addEventListener('click', function () { refreshCurrentOrder(true); });

  btnStatusBack.addEventListener('click', function () { showScreen('home'); });

  btnNewOrder.addEventListener('click', openForm);

  /* =========================================================
     9. ЭКРАН ТЕХНИЧЕСКОЙ ПОДДЕРЖКИ
     ========================================================= */
  btnSupport.addEventListener('click', function () { showScreen('support'); });
  btnSupportBack.addEventListener('click', function () { showScreen('home'); });

  /* =========================================================
     10. АДМИН-ПАНЕЛЬ
     ========================================================= */
  function isAdminAuthed() {
    return sessionStorage.getItem(ADMIN_SESSION) === '1';
  }

  function openAdmin() {
    showScreen('admin');
    updateAdminView();
  }

  function updateAdminView() {
    const authed = isAdminAuthed();
    adminLogin.classList.toggle('hidden', authed);
    adminPanel.classList.toggle('hidden', !authed);
    adminError.classList.add('hidden');
    if (authed) renderAdmin();
    else adminPassword.focus();
  }

  function tryAdminLogin() {
    if (adminPassword.value === ADMIN_PASSWORD) {
      sessionStorage.setItem(ADMIN_SESSION, '1');
      adminPassword.value = '';
      updateAdminView();
    } else {
      adminError.classList.remove('hidden');
      adminPassword.value = '';
      adminPassword.focus();
    }
  }

  btnAdminLogin.addEventListener('click', tryAdminLogin);
  adminPassword.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); tryAdminLogin(); }
  });

  btnAdminExit.addEventListener('click', function () {
    if (location.hash === '#admin') history.replaceState(null, '', location.pathname + location.search);
    showScreen('home');
  });

  function renderAdmin() {
    const list = loadOrders();
    const pending = list.filter(function (o) { return o.status !== 'accepted'; }).length;

    statAll.textContent = String(list.length);
    statPending.textContent = String(pending);
    statAccepted.textContent = String(list.length - pending);

    if (!list.length) {
      ordersList.innerHTML = '<div class="card empty-state">Заявок пока нет. Новые заявки появятся здесь автоматически.</div>';
      return;
    }

    const sorted = list.slice().sort(function (a, b) {
      return new Date(b.createdAt) - new Date(a.createdAt);
    });

    ordersList.innerHTML = sorted.map(function (o) {
      const done = o.status === 'accepted';
      return '' +
        '<div class="card order-card">' +
          '<div class="order-head">' +
            '<span class="order-number">Заявка №' + esc(o.id) + '</span>' +
            '<span class="pill ' + (done ? 'pill-ok' : 'pill-wait') + '">' + (done ? 'Принята' : 'В обработке') + '</span>' +
          '</div>' +
          '<div class="order-address">' + esc(o.address) + '</div>' +
          '<div class="order-date">' + esc(formatDate(o.createdAt)) + '</div>' +
          (done
            ? '<div class="order-done">Накладные приняты</div>'
            : '<button type="button" class="btn btn-primary btn-block btn-sm" data-accept="' + esc(o.id) + '">Принять</button>') +
        '</div>';
    }).join('');
  }

  ordersList.addEventListener('click', function (event) {
    const btn = event.target.closest('[data-accept]');
    if (!btn) return;
    acceptOrder(btn.getAttribute('data-accept'));
  });

  function acceptOrder(id) {
    const list = loadOrders();
    const order = list.find(function (o) { return o.id === id; });
    if (!order || order.status === 'accepted') return;

    order.status = 'accepted';
    saveOrders(list);
    updateBadge();
    renderAdmin();

    sendTelegramNotification(
      '✅ Заявка №' + order.id + ' принята\nАдрес: ' + order.address
    );
  }

  btnClearAll.addEventListener('click', function () {
    if (!window.confirm('Удалить все заявки? Действие необратимо.')) return;
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(CURRENT_KEY);
    updateBadge();
    renderAdmin();
  });

  /* =========================================================
     11. ДОСТУП К АДМИН-ПАНЕЛИ: #admin И 5 НАЖАТИЙ ПО ЛОГОТИПУ
     ========================================================= */
  let tapCount = 0;
  let tapTimer = null;

  logoBtn.addEventListener('click', function () {
    tapCount += 1;
    clearTimeout(tapTimer);
    tapTimer = setTimeout(function () { tapCount = 0; }, 1600);
    if (tapCount >= LOGO_TAPS) {
      tapCount = 0;
      clearTimeout(tapTimer);
      openAdmin();
    }
  });

  function handleHash() {
    if (location.hash === '#admin') openAdmin();
    else if (location.hash === '#support') showScreen('support');
  }
  window.addEventListener('hashchange', handleHash);

  /* =========================================================
     12. СИНХРОНИЗАЦИЯ МЕЖДУ ВКЛАДКАМИ
     ========================================================= */
  window.addEventListener('storage', function (event) {
    if (event.key !== STORAGE_KEY) return;
    updateBadge();
    if (currentScreen === 'status') refreshCurrentOrder(false);
    if (currentScreen === 'admin' && isAdminAuthed()) renderAdmin();
  });

  /* =========================================================
     13. СТАРТ
     ========================================================= */
  function init() {
    updateBadge();

    const savedId = localStorage.getItem(CURRENT_KEY);
    const savedOrder = savedId ? findOrder(savedId) : null;
    if (savedOrder) renderStatus(savedOrder);

    if (location.hash === '#admin') openAdmin();
    else if (location.hash === '#support') showScreen('support');
    else showScreen('home');
  }

  init();
})();
