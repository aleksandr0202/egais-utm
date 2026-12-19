/* ЕГАИС УТМ — приём накладных. Клиентская логика (общий сервер заявок). */
(function () {
  'use strict';

  /* =========================================================
     1. КОНСТАНТЫ
     ========================================================= */
  const API_BASE        = 'https://egais-api.egais-utm.workers.dev'; // Общий сервер заявок (Cloudflare Worker + D1)
  const ADMIN_PASSWORD  = 'admin';            // Пароль админ-панели. Меняйте синхронно с воркером (ADMIN_PASSWORD).
  const CURRENT_KEY     = 'egais_current_order'; // Номер последней заявки пользователя
  const ADMIN_SESSION   = 'egais_admin_session';
  const LOGO_TAPS       = 5;                  // Сколько быстрых нажатий по логотипу открывают админку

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
     3. ЗАПРОСЫ К ОБЩЕМУ СЕРВЕРУ
     ========================================================= */
  async function api(path, options) {
    const opts = Object.assign({ method: 'GET', headers: {} }, options || {});
    opts.headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
    if (opts.admin) opts.headers['X-Admin-Password'] = ADMIN_PASSWORD;

    let res;
    try {
      res = await fetch(API_BASE + path, opts);
    } catch (e) {
      const err = new Error('Нет связи с сервером. Проверьте соединение и повторите попытку.');
      err.network = true;
      throw err;
    }

    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }

    if (!res.ok) {
      const err = new Error((data && data.error) || 'Ошибка сервера (' + res.status + ').');
      err.status = res.status;
      throw err;
    }
    return data;
  }

  // Создать заявку на сервере
  function createOrder(address) {
    return api('/api/orders', { method: 'POST', body: JSON.stringify({ address: address }) });
  }

  // Получить статус заявки по номеру
  function fetchOrder(id) {
    return api('/api/orders/' + encodeURIComponent(id));
  }

  // Все заявки — только админ
  function fetchAllOrders() {
    return api('/api/admin/orders', { admin: true }).then(function (d) { return (d && d.orders) || []; });
  }

  // Принять заявку — только админ
  function acceptOrderOnServer(id) {
    return api('/api/admin/accept', { method: 'POST', admin: true, body: JSON.stringify({ id: id }) });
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
  let adminOrdersCache = [];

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
     6. БЕЙДЖ НОВЫХ ЗАЯВОК (число заявок в обработке на сервере)
     ========================================================= */
  let lastBadgePending = 0;

  function setBadge(count) {
    if (count > 0) {
      badge.textContent = count > 99 ? '99+' : String(count);
      badge.classList.remove('hidden');
      // Короткая анимация при появлении новых заявок
      if (count > lastBadgePending) {
        badge.classList.remove('pulse');
        void badge.offsetWidth;
        badge.classList.add('pulse');
      }
    } else {
      badge.classList.add('hidden');
    }
    lastBadgePending = count;
  }

  function updateBadge() {
    return api('/api/stats').then(function (d) {
      setBadge(Number((d && d.pending) || 0));
    }).catch(function () { /* сервер недоступен — бейдж не обновляем */ });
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

  orderForm.addEventListener('submit', async function (event) {
    event.preventDefault();
    const address = addressInput.value.trim();
    if (address.length < 5 || btnSubmit.disabled) return;

    const label = btnSubmit.textContent;
    btnSubmit.disabled = true;
    btnSubmit.textContent = 'Отправляем…';

    try {
      const order = await createOrder(address);
      localStorage.setItem(CURRENT_KEY, order.id);

      updateBadge();
      renderStatus(order);
      showScreen('status');
      refreshNote.textContent = '';

      sendTelegramNotification(
        '🆕 Новая заявка №' + order.id + '\nАдрес: ' + order.address + '\nВремя: ' + formatDate(order.createdAt)
      );
    } catch (e) {
      refreshNote.textContent = '';
      addressInput.insertAdjacentHTML('afterend', '');
      window.alert('Не удалось отправить заявку.\n' + e.message);
    } finally {
      btnSubmit.textContent = label;
      btnSubmit.disabled = addressInput.value.trim().length < 5;
    }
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

  async function refreshCurrentOrder(showMessage) {
    const id = localStorage.getItem(CURRENT_KEY);
    if (!id) {
      if (showMessage) refreshNote.textContent = 'Заявка не найдена. Оформите новую заявку.';
      return null;
    }

    try {
      const order = await fetchOrder(id);
      renderStatus(order);
      if (showMessage) {
        refreshNote.textContent = order.status === 'accepted'
          ? 'Статус обновлён: накладные приняты.'
          : 'Статус обновлён: заявка всё ещё в обработке.';
      }
      return order;
    } catch (e) {
      if (showMessage) {
        refreshNote.textContent = e.status === 404
          ? 'Заявка не найдена. Оформите новую заявку.'
          : 'Не удалось проверить статус. ' + e.message;
      }
      return null;
    }
  }

  btnRefresh.addEventListener('click', async function () {
    const label = btnRefresh.textContent;
    btnRefresh.disabled = true;
    btnRefresh.textContent = 'Проверяем…';
    await refreshCurrentOrder(true);
    btnRefresh.disabled = false;
    btnRefresh.textContent = label;
  });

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

  async function tryAdminLogin() {
    const pass = adminPassword.value;
    if (!pass) { adminPassword.focus(); return; }

    btnAdminLogin.disabled = true;
    const label = btnAdminLogin.textContent;
    btnAdminLogin.textContent = 'Проверяем…';

    try {
      // Проверка пароля на сервере (запрос списка заявок)
      await api('/api/admin/orders', { admin: true, headers: { 'X-Admin-Password': pass } });
      sessionStorage.setItem(ADMIN_SESSION, '1');
      sessionStorage.setItem('egais_admin_pass', pass);
      adminPassword.value = '';
      updateAdminView();
    } catch (e) {
      adminError.textContent = e.status === 401 ? 'Неверный пароль. Попробуйте ещё раз.' : 'Не удалось войти. ' + e.message;
      adminError.classList.remove('hidden');
      adminPassword.value = '';
      adminPassword.focus();
    } finally {
      btnAdminLogin.disabled = false;
      btnAdminLogin.textContent = label;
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

  function getAdminPass() {
    return sessionStorage.getItem('egais_admin_pass') || ADMIN_PASSWORD;
  }

  async function renderAdmin() {
    ordersList.innerHTML = '<div class="card empty-state">Загрузка заявок…</div>';

    let list;
    try {
      const d = await api('/api/admin/orders', { admin: true, headers: { 'X-Admin-Password': getAdminPass() } });
      list = (d && d.orders) || [];
    } catch (e) {
      if (e.status === 401) {
        sessionStorage.removeItem(ADMIN_SESSION);
        sessionStorage.removeItem('egais_admin_pass');
        updateAdminView();
        adminError.textContent = 'Сессия истекла. Введите пароль снова.';
        adminError.classList.remove('hidden');
        return;
      }
      ordersList.innerHTML = '<div class="card empty-state">Не удалось загрузить заявки. ' + esc(e.message) + '</div>';
      return;
    }

    adminOrdersCache = list;
    const pending = list.filter(function (o) { return o.status !== 'accepted'; }).length;

    statAll.textContent = String(list.length);
    statPending.textContent = String(pending);
    statAccepted.textContent = String(list.length - pending);

    if (!list.length) {
      ordersList.innerHTML = '<div class="card empty-state">Заявок пока нет. Новые заявки появятся здесь автоматически.</div>';
      return;
    }

    ordersList.innerHTML = list.map(function (o) {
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

  ordersList.addEventListener('click', async function (event) {
    const btn = event.target.closest('[data-accept]');
    if (!btn) return;
    btn.disabled = true;
    btn.textContent = 'Принимаем…';
    try {
      const order = await acceptOrderOnServer(btn.getAttribute('data-accept'));
      sendTelegramNotification('✅ Заявка №' + order.id + ' принята\nАдрес: ' + order.address);
      updateBadge();
      renderAdmin();
    } catch (e) {
      window.alert('Не удалось принять заявку. ' + e.message);
      btn.disabled = false;
      btn.textContent = 'Принять';
    }
  });

  btnClearAll.addEventListener('click', function () {
    window.alert('Заявки хранятся на общем сервере и не удаляются кнопкой. ' +
      'Очистка на этом устройстве не влияет на другие компьютеры.');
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
     12. ПЕРИОДИЧЕСКОЕ ОБНОВЛЕНИЕ
     ========================================================= */
  setInterval(function () {
    if (document.hidden) return;
    updateBadge();
    if (currentScreen === 'admin' && isAdminAuthed()) renderAdmin();
    if (currentScreen === 'status') refreshCurrentOrder(false);
  }, 20000);

  /* =========================================================
     13. СТАРТ
     ========================================================= */
  async function init() {
    updateBadge();

    const savedId = localStorage.getItem(CURRENT_KEY);
    if (savedId) {
      try {
        const order = await fetchOrder(savedId);
        renderStatus(order);
      } catch (e) { /* заявки нет на сервере (например, старые локальные) */ }
    }

    if (location.hash === '#admin') openAdmin();
    else if (location.hash === '#support') showScreen('support');
    else showScreen('home');
  }

  init();
})();
