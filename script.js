/* ЕГАИС УТМ — приём накладных. Клиентская логика: общий список заявок через Google Apps Script Web App (GET/POST) + офлайн-копия в localStorage. Настройка Telegram-уведомлений — в админ-панели. */
(function () {
  'use strict';

  /* =========================================================
     1. КОНСТАНТЫ
     ========================================================= */

  /* ---------------------------------------------------------
     DB_URL — адрес Web App из Google Apps Script (мини-API поверх
     Google Таблицы). Один адрес на все устройства.

     Подключённый Web App:
       https://script.google.com/macros/s/AKfycbz9C5qu1rcW9Ej3SHRgSjdPnkw2x1dlOxCOWAJfD0pHLB_fzcsIiiKdcA06F7g6jV5U/exec

     Токен Telegram-бота и Chat ID хранятся НЕ здесь, а в свойствах
     Apps Script (PropertiesService) и вводятся в админ-панели →
     «Telegram-уведомления».

     Формат ответа API:
       { "ok": true, "orders": [ { "id": "0001", "address": "…",
         "createdAt": "ISO-дата", "status": "pending" } ],
         "telegramConfigured": true|false }

     Если DB_URL вернуть в пустую строку, сайт работает только с
     localStorage — заявки видны лишь на этом устройстве.
     --------------------------------------------------------- */
  const DB_URL = 'https://script.google.com/macros/s/AKfycbz9C5qu1rcW9Ej3SHRgSjdPnkw2x1dlOxCOWAJfD0pHLB_fzcsIiiKdcA06F7g6jV5U/exec';

  const ADMIN_PASSWORD = 'admin';   // Пароль админ-панели
  const LOGO_TAPS      = 5;         // 5 быстрых нажатий по логотипу → админка

  const STORAGE_KEY    = 'egais_orders';        // локальная копия заявок
  const CURRENT_KEY    = 'egais_current_order'; // номер последней заявки
  const ADMIN_SESSION  = 'egais_admin_session'; // вход в админку на время вкладки

  const NET_TIMEOUT = 12000;  // мс: сколько ждём ответа Apps Script (холодный старт бывает 2–4 с)
  const SYNC_EVERY  = 30000;  // мс: как часто подтягиваем изменения

  const CLOCK_ICON = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  const CHECK_ICON = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 12.4l2.7 2.7L16 9.6"/></svg>';

  const WARN_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="flex:none;margin-top:1px"><path d="M12 3.5 2.8 20h18.4L12 3.5z"/><path d="M12 10v4.6"/><path d="M12 17.4h.01"/></svg>';
  const INFO_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="flex:none;margin-top:1px"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><path d="M12 7.6h.01"/></svg>';
  const OK_ICON   = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="flex:none;margin-top:1px"><circle cx="12" cy="12" r="9"/><path d="M8 12.4l2.7 2.7L16 9.6"/></svg>';

  /* =========================================================
     2. TELEGRAM-УВЕДОМЛЕНИЯ (ЗАГЛУШКА В БРАУЗЕРЕ)
     ---------------------------------------------------------
     Реальная отправка из браузера НЕ выполняется: токен в статичном
     сайте увидел бы любой посетитель.

     Реальные уведомления шлёт Google Apps Script (Code.gs): при
     сохранении списка он находит новые заявки status "pending" и
     отправляет их в Telegram. Токен и Chat ID вводятся в админ-панели
     и хранятся в PropertiesService Apps Script.

     Эта функция оставлена для локальной отладки — см. TODO ниже.
     ========================================================= */
  async function sendTelegramNotification(text) {
    // TODO: настроить локально позже (реальные уведомления — в Code.gs, не здесь)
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
     3. ХРАНИЛИЩЕ: ОБЩИЙ СПИСОК (Google Apps Script) + ЛОКАЛЬНАЯ КОПИЯ
     ========================================================= */

  function loadLocal() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  function saveLocal(list) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch (e) { /* приватный режим или переполнение — работаем в памяти */ }
  }

  function normalizeOrder(o) {
    const out = {
      id: String(o && o.id != null ? o.id : ''),
      address: String((o && o.address) || ''),
      createdAt: (o && o.createdAt) || new Date().toISOString(),
      status: o && o.status === 'accepted' ? 'accepted' : 'pending'
    };
    if (o && o.acceptedAt) out.acceptedAt = o.acceptedAt;
    return out;
  }

  /* Слияние локальных и общих заявок:
     — по одному id остаётся одна запись; статус accepted важнее pending;
     — если номер занят заявкой с другим адресом/временем (офлайн-создание
       на двух устройствах), новой заявке выдаётся следующий свободный номер. */
  function mergeOrders(local, remote) {
    const all = []
      .concat(Array.isArray(remote) ? remote : [])
      .concat(Array.isArray(local) ? local : []);

    const result = [];
    const index = {};

    function nextFreeId() {
      let max = 0;
      result.concat(all).forEach(function (o) {
        const n = parseInt(o && o.id, 10);
        if (!isNaN(n) && n > max) max = n;
      });
      return String(max + 1).padStart(4, '0').slice(-4);
    }

    all.forEach(function (raw) {
      if (!raw || raw.id == null) return;
      const id = String(raw.id);
      if (index[id] === undefined) {
        index[id] = result.length;
        result.push(normalizeOrder(raw));
        return;
      }

      const same = result[index[id]];
      const o = normalizeOrder(raw);
      const sameDoc = same.createdAt === o.createdAt && same.address === o.address;

      if (sameDoc) {
        if (o.status === 'accepted' && same.status !== 'accepted') {
          same.status = 'accepted';
          if (o.acceptedAt) same.acceptedAt = o.acceptedAt;
        }
        return;
      }

      const copy = o;
      copy.id = nextFreeId();
      index[copy.id] = result.length;
      result.push(copy);
    });

    result.sort(function (a, b) { return new Date(a.createdAt) - new Date(b.createdAt); });
    return result;
  }

  function nextId(list) {
    let max = 0;
    (list || []).forEach(function (o) {
      const n = parseInt(o && o.id, 10);
      if (!isNaN(n) && n > max) max = n;
    });
    return String(max + 1).padStart(4, '0').slice(-4);
  }

  /* GET — читаем общий список заявок из Web App.
     Параметр t — чтобы ни браузер, ни Apps Script не отдавали старый кеш.
     Заодно запоминаем telegramConfigured (есть ли токен и Chat ID). */
  async function loadOrders() {
    if (!DB_URL) throw new Error('DB_URL не задан');
    const ctrl = new AbortController();
    const timer = setTimeout(function () { ctrl.abort(); }, NET_TIMEOUT);
    try {
      const url = DB_URL + (DB_URL.indexOf('?') === -1 ? '?' : '&') + 't=' + Date.now();
      const res = await fetch(url, {
        method: 'GET',
        headers: { 'Accept': 'application/json' },
        cache: 'no-store',
        redirect: 'follow',
        signal: ctrl.signal
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json().catch(function () { return null; });
      if (data && data.ok === false) throw new Error(data.error || 'Ошибка скрипта');
      if (data && typeof data.telegramConfigured === 'boolean') {
        telegramConfigured = data.telegramConfigured;
        updateTelegramStatus();
      }
      return data && Array.isArray(data.orders) ? data.orders : [];
    } finally {
      clearTimeout(timer);
    }
  }

  /* POST — отправляем весь список заявок в Web App.
     Важно: Content-Type text/plain, а не application/json — это «простой»
     запрос без CORS-preflight (Apps Script не отвечает на OPTIONS и не
     поддерживает PUT). Тело — JSON-текст, скрипт разбирает его сам. */
  async function saveOrders(list) {
    if (!DB_URL) throw new Error('DB_URL не задан');
    const ctrl = new AbortController();
    const timer = setTimeout(function () { ctrl.abort(); }, NET_TIMEOUT);
    try {
      const res = await fetch(DB_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ orders: list }),
        redirect: 'follow',
        signal: ctrl.signal
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json().catch(function () { return null; });
      if (data && data.ok === false) throw new Error(data.error || 'Ошибка скрипта');
      if (data && typeof data.telegramConfigured === 'boolean') {
        telegramConfigured = data.telegramConfigured;
        updateTelegramStatus();
      }
      return true;
    } finally {
      clearTimeout(timer);
    }
  }

  /* =========================================================
     4. СОСТОЯНИЕ
     ========================================================= */
  let orders = loadLocal();       // кэш заявок для отрисовки
  let offline = false;            // связь с общим хранилищем потеряна
  let telegramConfigured = null;  // null — ещё не спрашивали сервер

  /* =========================================================
     5. ПЛАШКА СОСТОЯНИЯ СВЯЗИ
     ========================================================= */
  let syncBar = null;
  let syncBarTimer = null;

  function ensureSyncBar() {
    if (syncBar) return syncBar;
    syncBar = document.createElement('div');
    syncBar.id = 'syncBar';
    syncBar.setAttribute('role', 'status');
    syncBar.setAttribute('aria-live', 'polite');
    syncBar.style.cssText = [
      'position:fixed', 'left:12px', 'right:12px',
      'bottom:calc(12px + env(safe-area-inset-bottom))',
      'max-width:696px', 'margin:0 auto', 'z-index:60',
      'display:flex', 'align-items:flex-start', 'gap:10px',
      'padding:12px 14px', 'border-radius:12px',
      'font:13.5px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif',
      'box-shadow:0 6px 22px rgba(16,42,76,.18)',
      'border:1px solid #f0c07a', 'background:#fff4e0', 'color:#7a4a00',
      'opacity:0', 'transform:translateY(8px)',
      'transition:opacity .25s ease, transform .25s ease',
      'pointer-events:none'
    ].join(';');
    document.body.appendChild(syncBar);
    return syncBar;
  }

  function hideSyncBar() {
    if (!syncBar) return;
    syncBar.style.opacity = '0';
    syncBar.style.transform = 'translateY(8px)';
  }

  function setSyncBar(state) {
    const cfg = {
      offline:  { bg: '#fff4e0', border: '#f0c07a', color: '#7a4a00', icon: WARN_ICON,
                  text: 'Нет связи с общим хранилищем. Заявки сохранены на этом устройстве и отправятся автоматически, когда связь появится.' },
      local:    { bg: '#eef4fb', border: '#b9d4f0', color: '#0a4b8c', icon: INFO_ICON,
                  text: 'Общее хранилище не настроено — заявки видны только на этом устройстве.' },
      restored: { bg: '#e8f6ee', border: '#a9d9bb', color: '#1a6b3c', icon: OK_ICON, hideAfter: 2600,
                  text: 'Связь восстановлена — заявки синхронизированы.' }
    }[state];

    if (!cfg) { hideSyncBar(); return; }

    const bar = ensureSyncBar();
    clearTimeout(syncBarTimer);
    bar.style.background = cfg.bg;
    bar.style.borderColor = cfg.border;
    bar.style.color = cfg.color;
    bar.innerHTML = cfg.icon + '<span>' + cfg.text + '</span>';
    bar.style.opacity = '1';
    bar.style.transform = 'translateY(0)';
    if (cfg.hideAfter) syncBarTimer = setTimeout(hideSyncBar, cfg.hideAfter);
  }

  /* =========================================================
     6. СИНХРОНИЗАЦИЯ
     ========================================================= */
  let syncing = false;

  async function syncOrders() {
    if (!DB_URL) {
      orders = loadLocal();
      setSyncBar('local');
      refreshAll();
      return orders;
    }
    if (syncing) return orders;
    syncing = true;

    try {
      const remote = await loadOrders();
      const merged = mergeOrders(loadLocal(), remote);
      const remoteNorm = mergeOrders([], remote);

      if (JSON.stringify(merged) !== JSON.stringify(remoteNorm)) {
        await saveOrders(merged);
      }

      orders = merged;
      saveLocal(merged);

      const wasOffline = offline;
      offline = false;
      setSyncBar(wasOffline ? 'restored' : 'online');
    } catch (e) {
      offline = true;
      orders = loadLocal();
      setSyncBar('offline');
    } finally {
      syncing = false;
    }

    updateTelegramStatus();
    refreshAll();
    return orders;
  }

  /* =========================================================
     6.1 TELEGRAM-УВЕДОМЛЕНИЯ: БЛОК В АДМИН-ПАНЕЛИ
     ---------------------------------------------------------
     Токен и Chat ID вводятся в админке и отправляются в Apps Script
     (действие saveTelegramSettings). В браузере и в localStorage они
     не сохраняются. Сервер хранит их в PropertiesService.
     ========================================================= */
  let tgUi = null;

  function tgStyles() {
    if (document.getElementById('tgStyle')) return;
    var st = document.createElement('style');
    st.id = 'tgStyle';
    st.textContent = [
      '.tg-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px}',
      '.tg-title{font-size:15px;font-weight:700;color:var(--primary,#0a4b8c)}',
      '.tg-sub{font-size:12.5px;color:var(--muted,#64748b);margin-top:2px}',
      '.tg-pill{padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:700;background:#eef2f6;color:#64748b;white-space:nowrap}',
      '.tg-pill.pill-ok{background:#e8f6ee;color:#1a8f45}',
      '#tgCard{margin-bottom:10px}',
      '#tgCard .btn + .btn{margin-top:10px}'
    ].join('');
    document.head.appendChild(st);
  }

  function buildTelegramBlock() {
    if (tgUi || !btnClearAll || !adminPanel) return tgUi;
    tgStyles();

    var card = document.createElement('div');
    card.className = 'card';
    card.id = 'tgCard';
    card.innerHTML = '' +
      '<div class="tg-head">' +
        '<div>' +
          '<div class="tg-title">Telegram-уведомления</div>' +
          '<div class="tg-sub">Новые заявки приходят в Telegram</div>' +
        '</div>' +
        '<span class="tg-pill" id="tgStatus">Проверяем…</span>' +
      '</div>' +
      '<label class="field-label" for="tgToken">Токен бота</label>' +
      '<input class="field input-single" type="password" id="tgToken" placeholder="123456789:AA..." autocomplete="off" autocapitalize="off" spellcheck="false" style="margin-bottom:12px">' +
      '<label class="field-label" for="tgChat">Chat ID</label>' +
      '<input class="field input-single" id="tgChat" placeholder="числовой id" inputmode="numeric" autocomplete="off" spellcheck="false">' +
      '<p class="field-hint">Токен выдаёт @BotFather, Chat ID — бот @userinfobot. Хранятся только в Google Apps Script и в браузере не сохраняются.</p>' +
      '<button type="button" class="btn btn-primary btn-block btn-sm" id="tgSave">Сохранить</button>' +
      '<button type="button" class="btn btn-ghost btn-block btn-sm" id="tgTest">Отправить тест</button>' +
      '<p class="refresh-note" id="tgNote" aria-live="polite"></p>';

    // Блок ставим перед кнопкой «Очистить всё»
    btnClearAll.parentNode.insertBefore(card, btnClearAll);

    tgUi = {
      card:   card,
      status: card.querySelector('#tgStatus'),
      token:  card.querySelector('#tgToken'),
      chat:   card.querySelector('#tgChat'),
      save:   card.querySelector('#tgSave'),
      test:   card.querySelector('#tgTest'),
      note:   card.querySelector('#tgNote')
    };

    tgUi.save.addEventListener('click', onTgSave);
    tgUi.test.addEventListener('click', onTgTest);

    updateTelegramStatus();
    return tgUi;
  }

  function setTgNote(text, kind) {
    if (!tgUi) return;
    tgUi.note.textContent = text || '';
    tgUi.note.style.color = kind === 'ok' ? '#1a8f45' : (kind === 'err' ? '#c62828' : '');
  }

  function updateTelegramStatus() {
    if (!tgUi || !tgUi.status) return;
    var el = tgUi.status;
    if (telegramConfigured === true) {
      el.textContent = 'Подключено';
      el.classList.add('pill-ok');
    } else if (telegramConfigured === false) {
      el.textContent = 'Не настроено';
      el.classList.remove('pill-ok');
    } else {
      el.textContent = 'Проверяем…';
      el.classList.remove('pill-ok');
    }
  }

  /* POST произвольного действия в Apps Script.
     Content-Type text/plain — простой запрос без CORS-preflight. */
  async function postAction(payload) {
    if (!DB_URL) return { ok: false, error: 'Общее хранилище не настроено' };
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, NET_TIMEOUT);
    try {
      var res = await fetch(DB_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
        redirect: 'follow',
        signal: ctrl.signal
      });
      if (!res.ok) return { ok: false, error: 'HTTP ' + res.status };
      var data = await res.json().catch(function () { return null; });
      if (!data) return { ok: false, error: 'Пустой ответ сервера' };
      if (typeof data.telegramConfigured === 'boolean') {
        telegramConfigured = data.telegramConfigured;
        updateTelegramStatus();
      }
      return data;
    } catch (e) {
      var msg = (e && e.name === 'AbortError') ? 'Сервер не ответил (таймаут)' : 'Нет связи с сервером';
      return { ok: false, error: msg };
    } finally {
      clearTimeout(timer);
    }
  }

  async function onTgSave() {
    if (!tgUi) return;
    var token = tgUi.token.value.trim();
    var chatId = tgUi.chat.value.trim();

    if (!token && !chatId) {
      setTgNote('Введите токен бота и Chat ID.', 'err');
      return;
    }

    var label = tgUi.save.textContent;
    tgUi.save.disabled = true;
    tgUi.save.textContent = 'Сохраняем…';
    setTgNote('');

    var res = await postAction({ action: 'saveTelegramSettings', token: token, chatId: chatId });

    tgUi.save.disabled = false;
    tgUi.save.textContent = label;

    if (res && res.ok) {
      updateTelegramStatus();
      tgUi.token.value = '';
      tgUi.chat.value = '';
      setTgNote(telegramConfigured ? 'Сохранено — уведомления включены.' : 'Сохранено. Укажите и токен, и Chat ID.', 'ok');
    } else {
      setTgNote('Не сохранено: ' + ((res && res.error) || 'неизвестная ошибка'), 'err');
    }
  }

  async function onTgTest() {
    if (!tgUi) return;
    var label = tgUi.test.textContent;
    tgUi.test.disabled = true;
    tgUi.test.textContent = 'Отправляем…';
    setTgNote('');

    var res = await postAction({ action: 'testTelegram' });

    tgUi.test.disabled = false;
    tgUi.test.textContent = label;

    if (res && res.ok) setTgNote('Тест отправлен — проверьте Telegram.', 'ok');
    else setTgNote('Не отправлено: ' + ((res && res.error) || 'неизвестная ошибка'), 'err');
  }

  /* =========================================================
     7. УТИЛИТЫ
     ========================================================= */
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
     8. ЭЛЕМЕНТЫ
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
     9. НАВИГАЦИЯ ПО ЭКРАНАМ
     ========================================================= */
  function showScreen(name) {
    Object.keys(screens).forEach(function (key) {
      screens[key].classList.toggle('is-active', key === name);
    });
    currentScreen = name;
    window.scrollTo(0, 0);
  }

  /* =========================================================
     10. БЕЙДЖ НОВЫХ ЗАЯВОК
     ========================================================= */
  let lastBadgePending = 0;

  function setBadge(count) {
    if (count > 0) {
      badge.textContent = count > 99 ? '99+' : String(count);
      badge.classList.remove('hidden');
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
    const pending = orders.filter(function (o) { return o.status !== 'accepted'; }).length;
    setBadge(pending);
  }

  function refreshAll() {
    updateBadge();
    if (currentScreen === 'admin' && isAdminAuthed()) renderAdmin();
    if (currentScreen === 'status') {
      const id = localStorage.getItem(CURRENT_KEY);
      const cur = id ? orders.find(function (o) { return o.id === id; }) : null;
      if (cur) renderStatus(cur);
    }
  }

  /* =========================================================
     11. ЭКРАН 2 — ФОРМА ЗАЯВКИ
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

    const order = {
      id: nextId(orders),
      address: address,
      createdAt: new Date().toISOString(),
      status: 'pending'
    };

    // 1) Сначала сохраняем на устройстве — заявка не потеряется без сети
    orders = orders.concat([order]);
    saveLocal(orders);
    localStorage.setItem(CURRENT_KEY, order.id);

    updateBadge();
    renderStatus(order);
    showScreen('status');
    refreshNote.textContent = dbNote('');

    sendTelegramNotification(
      '🆕 Новая заявка №' + order.id + '\nАдрес: ' + order.address + '\nВремя: ' + formatDate(order.createdAt)
    );

    btnSubmit.textContent = label;
    btnSubmit.disabled = addressInput.value.trim().length < 5;

    // 2) Отправляем в общий список (уведомление в Telegram шлёт Apps Script)
    if (DB_URL) await syncOrders();
  });

  function dbNote(text) {
    if (!DB_URL) return text || 'Заявка сохранена на этом устройстве: общее хранилище не настроено.';
    if (offline) return 'Нет связи с общим хранилищем — заявка отправлена, когда связь появится.';
    return text || '';
  }

  /* =========================================================
     12. ЭКРАН 3 — СТАТУС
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

    if (DB_URL) await syncOrders();

    const order = orders.find(function (o) { return o.id === id; }) || null;
    if (!order) {
      if (showMessage) refreshNote.textContent = 'Заявка не найдена. Оформите новую заявку.';
      return null;
    }

    renderStatus(order);

    if (showMessage) {
      if (DB_URL && offline) {
        refreshNote.textContent = 'Нет связи с общим хранилищем — показан статус из сохранённой копии.';
      } else {
        refreshNote.textContent = order.status === 'accepted'
          ? 'Статус обновлён: накладные приняты.'
          : 'Статус обновлён: заявка всё ещё в обработке.';
      }
    }
    return order;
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
     13. ЭКРАН ТЕХНИЧЕСКОЙ ПОДДЕРЖКИ
     ========================================================= */
  btnSupport.addEventListener('click', function () { showScreen('support'); });
  btnSupportBack.addEventListener('click', function () { showScreen('home'); });

  /* =========================================================
     14. АДМИН-ПАНЕЛЬ
     ========================================================= */
  function isAdminAuthed() {
    return sessionStorage.getItem(ADMIN_SESSION) === '1';
  }

  function openAdmin() {
    showScreen('admin');
    updateAdminView();
    if (isAdminAuthed()) {
      renderAdmin();
      if (DB_URL) syncOrders();
    }
  }

  function updateAdminView() {
    const authed = isAdminAuthed();
    adminLogin.classList.toggle('hidden', authed);
    adminPanel.classList.toggle('hidden', !authed);
    adminError.classList.add('hidden');
    if (authed) {
      buildTelegramBlock();
      renderAdmin();
      updateTelegramStatus();
    } else {
      adminPassword.focus();
    }
  }

  function tryAdminLogin() {
    if (adminPassword.value === ADMIN_PASSWORD) {
      sessionStorage.setItem(ADMIN_SESSION, '1');
      adminPassword.value = '';
      updateAdminView();
      if (DB_URL) syncOrders();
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
    const list = orders.slice().sort(function (a, b) {
      return new Date(b.createdAt) - new Date(a.createdAt);
    });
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

    const id = btn.getAttribute('data-accept');
    let accepted = null;

    orders = mergeOrders(orders.map(function (o) {
      if (o.id === id && o.status !== 'accepted') {
        accepted = { id: o.id, address: o.address };
        return Object.assign({}, o, { status: 'accepted', acceptedAt: new Date().toISOString() });
      }
      return o;
    }), []);
    saveLocal(orders);

    if (accepted) {
      sendTelegramNotification('✅ Заявка №' + accepted.id + ' принята\nАдрес: ' + accepted.address);
    }

    renderAdmin();
    updateBadge();

    if (DB_URL) await syncOrders();
  });

  btnClearAll.addEventListener('click', async function () {
    const question = DB_URL
      ? 'Удалить все заявки? Это очистит общий список для всех устройств.'
      : 'Удалить все заявки? Действие необратимо.';
    if (!window.confirm(question)) return;

    orders = [];
    saveLocal([]);
    localStorage.removeItem(CURRENT_KEY);
    renderAdmin();
    updateBadge();

    if (DB_URL) {
      try {
        await saveOrders([]);
        offline = false;
      } catch (e) {
        offline = true;
        setSyncBar('offline');
      }
    }
  });

  /* =========================================================
     15. ДОСТУП К АДМИН-ПАНЕЛИ: #admin И 5 НАЖАТИЙ ПО ЛОГОТИПУ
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
     16. СОБЫТИЯ СЕТИ И ВКЛАДОК
     ========================================================= */
  window.addEventListener('online', function () { if (DB_URL) syncOrders(); });
  window.addEventListener('offline', function () {
    offline = true;
    setSyncBar('offline');
  });

  window.addEventListener('storage', function (event) {
    if (event.key !== STORAGE_KEY) return;
    orders = loadLocal();
    refreshAll();
  });

  /* =========================================================
     17. СТАРТ
     ========================================================= */
  async function init() {
    orders = loadLocal();
    updateBadge();

    const savedId = localStorage.getItem(CURRENT_KEY);
    const saved = savedId ? orders.find(function (o) { return o.id === savedId; }) : null;
    if (saved) renderStatus(saved);

    if (location.hash === '#admin') openAdmin();
    else if (location.hash === '#support') showScreen('support');
    else showScreen('home');

    if (DB_URL) {
      await syncOrders();
      if (savedId) {
        const cur = orders.find(function (o) { return o.id === savedId; });
        if (cur) renderStatus(cur);
      }
      setInterval(function () { if (!document.hidden) syncOrders(); }, SYNC_EVERY);
    } else {
      setSyncBar('local');
    }
  }

  init();
})();
