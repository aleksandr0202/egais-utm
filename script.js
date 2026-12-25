/* ЕГАИС Cloud — приём накладных. Клиентская логика: общий список заявок через Google Apps Script Web App, офлайн-копия в localStorage.
   Пароль админ-панели проверяется ТОЛЬКО на сервере (Apps Script), здесь он не хранится и не сравнивается.
   Бейдж с числом заявок из шапки убран: статус показывают живые карточки на главной.
   Согласие на обработку персональных данных: script.js сам подключает consent.js (страницу править не нужно),
   не даёт отправить заявку без согласия и показывает список согласий в админ-панели. */
(function () {
  'use strict';

  /* =========================================================
     1. КОНСТАНТЫ
     ========================================================= */

  /* Адрес Web App из Google Apps Script (мини-API поверх Google Таблицы) */
  const DB_URL = 'https://script.google.com/macros/s/AKfycbz9C5qu1rcW9Ej3SHRgSjdPnkw2x1dlOxCOWAJfD0pHLB_fzcsIiiKdcA06F7g6jV5U/exec';

  const LOGO_TAPS = 5;   // 5 быстрых нажатий по логотипу → админка

  const STORAGE_KEY   = 'egais_orders';        // кэш списка заявок с сервера
  const OUTBOX_KEY    = 'egais_outbox';        // заявки, ещё не отправленные на сервер
  const CURRENT_KEY   = 'egais_current_order'; // clientId текущей заявки
  const ADMIN_SESSION = 'egais_admin_session'; // токен сессии админ-панели (только sessionStorage)
  const AI_CHAT_KEY   = 'egais_ai_chat';       // история чата ИИ-консультанта
  const AI_CHAT_MAX   = 20;
  const DARK_KEY      = 'egais_dark_theme';    // кэш тёмной темы (глобальный флаг с сервера)
  const MAINT_KEY     = 'egais_maintenance_mode'; // кэш режима «Ведутся технические работы»
  const CLOUD_KEY     = 'egais_cloud_utm_active'; // кэш статуса «Облачный УТМ»
  const CONSENT_KEY     = 'egais_consent';        // факт согласия на обработку ПД (пишет consent.js)
  const CONSENT_VERSION = 1;                      // версия текста согласия

  const NET_TIMEOUT = 12000;  // мс: ответ Apps Script
  const AI_TIMEOUT  = 60000;  // мс: ответ ИИ через Apps Script
  const SYNC_EVERY  = 30000;  // мс: как часто подтягиваем изменения
  const CARDS_EVERY = 30000;  // мс: как часто обновляем живые карточки на главной

  /* Пункт «Другое (ввести вручную)» в списке адресов */
  const MANUAL_VALUE = '__manual';
  const ADDR_PLACEHOLDER = 'Выберите адрес организации';

  /* Значения по умолчанию для полей админки. Ключ API здесь не хранится. */
  const AI_URL_DEFAULT    = 'https://foundation-models.api.cloud.ru/v1/chat/completions';
  const AI_MODEL_DEFAULT  = 'GigaChat/GigaChat-4-708B-A41';
  const AI_PROMPT_DEFAULT = 'Ты — вежливый и умный ИИ-консультант на сайте. Отвечай на русском языке, кратко, понятно и по делу на любые вопросы пользователя. Если не знаешь точного ответа — честно скажи об этом. Не ограничивайся темой ЕГАИС и УТМ; при вопросах о сайте и поддержке подскажи обратиться к кнопке «Техническая поддержка».';
  const AI_GREETING = 'Здравствуйте! Я ИИ-консультант. Чем могу помочь?';

  const CLOCK_ICON = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  const CHECK_ICON = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 12.4l2.7 2.7L16 9.6"/></svg>';

  const WARN_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="flex:none;margin-top:1px"><path d="M12 3.5 2.8 20h18.4L12 3.5z"/><path d="M12 10v4.6"/><path d="M12 17.4h.01"/></svg>';
  const INFO_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="flex:none;margin-top:1px"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><path d="M12 7.6h.01"/></svg>';
  const OK_ICON   = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="flex:none;margin-top:1px"><circle cx="12" cy="12" r="9"/><path d="M8 12.4l2.7 2.7L16 9.6"/></svg>';

  /* =========================================================
     2. TELEGRAM-УВЕДОМЛЕНИЯ (ЗАГЛУШКА В БРАУЗЕРЕ)
     ========================================================= */
  async function sendTelegramNotification(text) {
    // TODO: реальные уведомления шлёт Apps Script (Code.gs), эта функция — для отладки
    console.log('[Telegram]', text);
  }

  /* =========================================================
     3. СЕТЬ: GET и POST к Apps Script
     ========================================================= */

  async function apiGet() {
    if (!DB_URL) return { ok: false, error: 'DB_URL не задан' };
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
      if (!res.ok) return { ok: false, error: 'HTTP ' + res.status };
      const data = await res.json().catch(function () { return null; });
      if (!data) return { ok: false, error: 'Пустой ответ сервера' };
      applyFlags(data);
      return data;
    } catch (e) {
      return { ok: false, error: (e && e.name === 'AbortError') ? 'Сервер не ответил (таймаут)' : 'Нет связи с сервером' };
    } finally {
      clearTimeout(timer);
    }
  }

  /* Content-Type text/plain — простой запрос без CORS-preflight (Apps Script не отвечает на OPTIONS) */
  async function apiPost(payload, timeoutMs) {
    if (!DB_URL) return { ok: false, error: 'Общее хранилище не настроено' };
    const ctrl = new AbortController();
    const timer = setTimeout(function () { ctrl.abort(); }, timeoutMs || NET_TIMEOUT);
    try {
      const res = await fetch(DB_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
        redirect: 'follow',
        signal: ctrl.signal
      });
      if (!res.ok) return { ok: false, error: 'HTTP ' + res.status };
      const data = await res.json().catch(function () { return null; });
      if (!data) return { ok: false, error: 'Пустой ответ сервера' };
      applyFlags(data);
      return data;
    } catch (e) {
      return { ok: false, error: (e && e.name === 'AbortError') ? 'Сервер не ответил (таймаут)' : 'Нет связи с сервером' };
    } finally {
      clearTimeout(timer);
    }
  }

  /* ---------- Тёмная тема: глобальный флаг darkTheme с сервера ---------- */
  function cachedDarkTheme() {
    try { return localStorage.getItem(DARK_KEY) === 'true'; } catch (e) { return false; }
  }

  function applyTheme(on) {
    const dark = !!on;
    document.body.classList.toggle('theme-dark', dark);
    try { localStorage.setItem(DARK_KEY, dark ? 'true' : 'false'); } catch (e) {}
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#0f172a' : '#0a4b8c');
  }

  /* ---------- Кэш булевых флагов сервера (офлайн) ---------- */
  function readFlag(key) {
    try {
      const v = localStorage.getItem(key);
      if (v === 'true') return true;
      if (v === 'false') return false;
    } catch (e) {}
    return null;
  }

  function writeFlag(key, val) {
    if (typeof val !== 'boolean') return;
    try { localStorage.setItem(key, val ? 'true' : 'false'); } catch (e) {}
  }

  function applyFlags(data) {
    if (!data) return;
    if (typeof data.telegramConfigured === 'boolean') {
      telegramConfigured = data.telegramConfigured;
      updateTelegramStatus();
    }
    if (typeof data.aiConfigured === 'boolean') {
      aiConfigured = data.aiConfigured;
      updateAiStatus();
    }
    if (typeof data.cloudUtmActive === 'boolean') {
      cloudUtmActive = data.cloudUtmActive;
      writeFlag(CLOUD_KEY, cloudUtmActive);
      updateCloudStatus();
      updateLiveCards();
    }
    if (typeof data.maintenanceMode === 'boolean') {
      maintenanceMode = data.maintenanceMode;
      writeFlag(MAINT_KEY, maintenanceMode);
      updateMaintStatus();
    }
    if (typeof data.darkTheme === 'boolean') {
      darkTheme = data.darkTheme;
      applyTheme(darkTheme);
      updateDarkStatus();
    }
  }

  /* =========================================================
     4. ЛОКАЛЬНОЕ ХРАНИЛИЩЕ
     ========================================================= */

  function loadJson(key, def) {
    try {
      const raw = localStorage.getItem(key);
      const v = raw ? JSON.parse(raw) : def;
      return Array.isArray(def) ? (Array.isArray(v) ? v : def) : v;
    } catch (e) { return def; }
  }

  function saveJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }

  function loadCache() { return loadJson(STORAGE_KEY, []); }
  function saveCache(list) { saveJson(STORAGE_KEY, list); }

  function loadOutbox() { return loadJson(OUTBOX_KEY, []); }
  function saveOutbox(list) { saveJson(OUTBOX_KEY, list); }

  function newClientId() {
    try {
      if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    } catch (e) {}
    return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }

  /* =========================================================
     5. СОСТОЯНИЕ
     ========================================================= */
  let orders = loadCache();
  let offline = false;
  let telegramConfigured = null;
  let aiConfigured = null;
  /* Статус «Облачного УТМ» с сервера: true — активен, false — не активен, null — нет связи.
     Значение кэшируется в localStorage (CLOUD_KEY) и используется при офлайне. */
  let cloudUtmActive = readFlag(CLOUD_KEY);
  /* Шуточный режим «Ведутся технические работы»: true — включён, false — выключен, null — неизвестно.
     Значение кэшируется в localStorage (MAINT_KEY): при офлайне берём из кэша, а не сбрасываем. */
  let maintenanceMode = readFlag(MAINT_KEY);
  /* Глобальная тёмная тема: true — включена, false — выключена, null — ещё не спрашивали */
  let darkTheme = null;
  let adminGranted = false;   // сессия подтверждена сервером в этой вкладке

  /* Видимый список: кэш сервера + ещё не отправленные локальные заявки */
  function localView() {
    const cached = loadCache();
    const outbox = loadOutbox();
    const seen = {};
    cached.forEach(function (o) { if (o.clientId) seen[o.clientId] = true; });

    const pending = outbox
      .filter(function (o) { return !seen[o.clientId]; })
      .map(function (o) {
        return {
          clientId: o.clientId, id: '', address: o.address,
          createdAt: o.createdAt, status: 'pending', _pending: true
        };
      });

    return pending.concat(cached);
  }

  /* =========================================================
     6. ПЛАШКА СОСТОЯНИЯ СВЯЗИ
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
     7. СИНХРОНИЗАЦИЯ ЗАЯВОК
     ========================================================= */
  let syncing = false;

  async function syncOrders() {
    if (!DB_URL) {
      orders = localView();
      setSyncBar('local');
      refreshAll();
      return orders;
    }
    if (syncing) return orders;
    syncing = true;

    try {
      /* 1) Отправляем заявки, созданные офлайн */
      const queue = loadOutbox().slice();
      for (let i = 0; i < queue.length; i++) {
        const item = queue[i];
        const res = await apiPost({
          action: 'createOrder',
          clientId: item.clientId,
          address: item.address,
          createdAt: item.createdAt
        });
        if (res && (res.ok || res.error === 'DUPLICATE')) {
          saveOutbox(loadOutbox().filter(function (x) { return x.clientId !== item.clientId; }));
        }
      }

      /* 2) Читаем общий список */
      const data = await apiGet();
      if (!data || data.ok === false) throw new Error((data && data.error) || 'Ошибка сервера');

      orders = Array.isArray(data.orders) ? data.orders : [];
      saveCache(orders);

      if (typeof data.cloudUtmActive === 'boolean') {
        cloudUtmActive = data.cloudUtmActive;
        writeFlag(CLOUD_KEY, cloudUtmActive);
      }
      if (typeof data.maintenanceMode === 'boolean') {
        maintenanceMode = data.maintenanceMode;
        writeFlag(MAINT_KEY, maintenanceMode);
      }
      if (typeof data.darkTheme === 'boolean') { darkTheme = data.darkTheme; applyTheme(darkTheme); }

      const wasOffline = offline;
      offline = false;
      setSyncBar(wasOffline ? 'restored' : 'online');
    } catch (e) {
      offline = true;
      /* Офлайн: берём последние известные значения из кэша, а не сбрасываем в null/false */
      cloudUtmActive = readFlag(CLOUD_KEY);
      maintenanceMode = readFlag(MAINT_KEY);
      orders = localView();
      setSyncBar('offline');
    } finally {
      syncing = false;
    }

    updateCloudStatus();
    updateMaintStatus();
    updateDarkStatus();
    refreshAll();
    return orders;
  }

  /* =========================================================
     8. УТИЛИТЫ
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

  function setNote(el, text, kind) {
    if (!el) return;
    el.textContent = text || '';
    el.style.color = kind === 'ok' ? '#1a8f45' : (kind === 'err' ? '#c62828' : '');
  }

  /* ---------- Относительное время и склонения ---------- */
  function relTime(iso) {
    const d = new Date(iso);
    if (!iso || isNaN(d.getTime())) return '';
    const diff = Date.now() - d.getTime();
    if (diff < 0) return 'только что';
    const min = Math.floor(diff / 60000);
    if (min < 1) return 'только что';
    if (min < 60) return min + ' мин назад';
    const hours = Math.floor(min / 60);
    if (hours < 24) return hours + ' ч назад';
    const days = Math.floor(hours / 24);
    if (days === 1) return 'вчера';
    if (days < 30) return days + ' дн назад';
    const months = Math.floor(days / 30);
    if (months < 12) return months + ' мес назад';
    return Math.floor(months / 12) + ' г назад';
  }

  function pluralOrders(n) {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return n + ' заявка';
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return n + ' заявки';
    return n + ' заявок';
  }

  /* ---------- Живые карточки на главной ---------- */
  function setFeature(prefix, text, state, progress) {
    const box = $('live' + prefix);
    const bar = $('bar' + prefix);

    if (box) {
      const dot = box.querySelector('.feature-dot');
      const txt = box.querySelector('.feature-status-text');
      if (txt) txt.textContent = text;
      if (dot) dot.className = 'feature-dot' + (state ? ' is-' + state : ' is-idle');
      box.classList.toggle('is-ok', state === 'ok');
      box.classList.toggle('is-wait', state === 'wait');
      box.classList.toggle('is-on', state === 'on');
      box.classList.toggle('is-bad', state === 'bad');
    }

    if (bar) {
      const p = Math.max(0, Math.min(100, typeof progress === 'number' ? progress : 0));
      bar.style.width = p + '%';
      bar.classList.toggle('is-ok', state === 'ok');
      bar.classList.toggle('is-wait', state === 'wait');
      bar.classList.toggle('is-on', state === 'on');
      bar.classList.toggle('is-bad', state === 'bad');
    }
  }

  function updateLiveCards() {
    /* 1) Заявка онлайн — время последней отправки с этого устройства */
    let last = currentOrder();
    if (!last) {
      const sorted = orders.slice().sort(function (a, b) {
        return new Date(b.createdAt) - new Date(a.createdAt);
      });
      last = sorted[0] || null;
    }

    if (!last) {
      setFeature('Online', 'Заявок пока нет — отправьте первую', 'idle', 0);
    } else if (last._pending) {
      setFeature('Online', 'Заявка создана ' + relTime(last.createdAt) + ' · ждёт отправки', 'wait', 40);
    } else if (offline) {
      setFeature('Online', 'Последняя заявка ' + relTime(last.createdAt) + ' · офлайн-копия', 'wait', 45);
    } else {
      const mins = Math.floor((Date.now() - new Date(last.createdAt).getTime()) / 60000);
      const p = mins < 10 ? 100 : (mins < 60 ? 72 : (mins < 1440 ? 45 : 22));
      setFeature('Online', 'Последняя заявка отправлена ' + relTime(last.createdAt), 'ok', p);
    }

    /* 2) Контроль статуса — сколько заявок в обработке */
    const total = orders.length;
    const pendingCount = orders.filter(function (o) { return o.status !== 'accepted'; }).length;
    const accepted = total - pendingCount;
    const share = total ? Math.round((accepted / total) * 100) : 0;

    if (!total) {
      setFeature('Status', 'Статус появится после отправки', 'idle', 0);
    } else if (pendingCount > 0) {
      setFeature('Status', pluralOrders(pendingCount) + ' в обработке' + (offline ? ' · офлайн' : ''), 'wait', share);
    } else {
      setFeature('Status', 'Все заявки обработаны', 'ok', 100);
    }

    /* 3) Облачный УТМ — статус с сервера (cloudUtmActive), при офлайне — из кэша */
    if (cloudUtmActive === true) {
      setFeature('Cloud', 'Сервер активен · синхронизация в норме', 'on', 100);
    } else if (cloudUtmActive === false) {
      setFeature('Cloud', 'Сервер не активен · приём приостановлен', 'bad', 6);
    } else {
      setFeature('Cloud', 'Нет связи с сервером', 'idle', 0);
    }
  }

  /* =========================================================
     9. ЭЛЕМЕНТЫ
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
  const badge          = $('adminBadge');   // бейджа в шапке нет — обращения защищены
  const btnHowItWorks  = $('btnHowItWorks');
  const btnMenu        = $('btnMenu');
  const btnStart       = $('btnStart');
  const btnSupport     = $('btnSupport');
  const btnSupportBack = $('btnSupportBack');
  const btnAiChat      = $('btnAiChat');
  const btnBack        = $('btnBack');
  const btnCancel      = $('btnCancel');
  const orderForm      = $('orderForm');

  /* Кастомный выпадающий список адреса */
  const addrDd         = $('addrDd');
  const addrField      = $('addrField');
  const addrValue      = $('addrValue');
  const addrList       = $('addrList');
  const manualWrap     = $('manualWrap');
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

  /* Папка «Заявки» в админке (аккордеон) */
  const ordersAcc       = $('ordersAcc');
  const ordersAccToggle = $('ordersAccToggle');
  const ordersAccBody   = $('ordersAccBody');
  const ordersAccCount  = $('ordersAccCount');

  /* Боковое меню и разделы «Документооборот» / «Тарифы» */
  const drawer         = $('drawer');
  const ddDocsToggle   = $('ddDocsToggle');
  const ddDocsSub      = $('ddDocsSub');
  const btnInvoices    = $('btnInvoices');
  const btnTariffs     = $('btnTariffs');

  let currentScreen = 'home';

  /* =========================================================
     10. НАВИГАЦИЯ
     ========================================================= */
  function showScreen(name) {
    Object.keys(screens).forEach(function (key) {
      screens[key].classList.toggle('is-active', key === name);
    });
    currentScreen = name;
    window.scrollTo(0, 0);
    updateLiveCards();
  }

  /* =========================================================
     11. БЕЙДЖ НОВЫХ ЗАЯВОК
     ========================================================= */
  let lastBadgePending = 0;

  function setBadge(count) {
    if (!badge) return;   // бейджа в шапке нет — статус показывают живые карточки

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
    if (!badge) return;
    const pending = orders.filter(function (o) { return o.status !== 'accepted'; }).length;
    setBadge(pending);
  }

  function refreshAll() {
    updateBadge();
    updateLiveCards();
    if (currentScreen === 'admin' && adminGranted) renderAdmin();
    if (currentScreen === 'status') {
      const cur = currentOrder();
      if (cur) renderStatus(cur);
    }
  }

  function currentOrder() {
    const cid = localStorage.getItem(CURRENT_KEY);
    if (!cid) return null;
    return orders.find(function (o) { return o.clientId === cid; }) || null;
  }

  /* =========================================================
     12. ЭКРАН 2 — ФОРМА ЗАЯВКИ (кастомный список адресов)
     ========================================================= */
  let selectedAddress = '';
  let ddOpen = false;

  function currentAddress() {
    if (selectedAddress === MANUAL_VALUE) {
      return addressInput ? addressInput.value.trim() : '';
    }
    if (selectedAddress) return selectedAddress;
    return '';
  }

  function updateSubmitState() {
    btnSubmit.disabled = currentAddress().length < 5;
  }

  function updateDdView() {
    if (!addrField || !addrValue) return;
    const isManual = selectedAddress === MANUAL_VALUE;
    const isSelected = !!selectedAddress;

    addrField.classList.toggle('is-placeholder', !isSelected);
    addrValue.textContent = isSelected
      ? (isManual ? 'Другое (ввести вручную)' : selectedAddress)
      : ADDR_PLACEHOLDER;

    if (addrList) {
      Array.prototype.forEach.call(addrList.querySelectorAll('.dd-item'), function (li) {
        const on = li.getAttribute('data-value') === selectedAddress;
        li.classList.toggle('is-selected', on);
        li.setAttribute('aria-selected', on ? 'true' : 'false');
      });
    }
  }

  function openDd() {
    if (!addrList || ddOpen) return;
    ddOpen = true;
    if (addrDd) addrDd.classList.add('is-open');
    addrList.classList.remove('hidden');
    if (addrField) {
      addrField.classList.add('is-open');
      addrField.setAttribute('aria-expanded', 'true');
    }
    const sel = addrList.querySelector('.is-selected');
    if (sel && sel.scrollIntoView) {
      try { sel.scrollIntoView({ block: 'nearest' }); } catch (e) {}
    }
  }

  function closeDd() {
    if (!ddOpen) return;
    ddOpen = false;
    if (addrDd) addrDd.classList.remove('is-open');
    if (addrList) addrList.classList.add('hidden');
    if (addrField) {
      addrField.classList.remove('is-open');
      addrField.setAttribute('aria-expanded', 'false');
    }
  }

  function selectAddress(value) {
    selectedAddress = value || '';

    if (selectedAddress === MANUAL_VALUE) {
      if (manualWrap) manualWrap.classList.remove('hidden');
      setTimeout(function () { if (addressInput) addressInput.focus(); }, 60);
    } else {
      if (manualWrap) manualWrap.classList.add('hidden');
      if (addressInput) addressInput.value = '';
    }

    updateDdView();
    updateSubmitState();
    closeDd();
  }

  function resetAddressForm() {
    selectedAddress = '';
    ddOpen = false;
    if (addrDd) addrDd.classList.remove('is-open');
    if (addrList) addrList.classList.add('hidden');
    if (addrField) {
      addrField.classList.remove('is-open');
      addrField.setAttribute('aria-expanded', 'false');
    }
    if (addressInput) addressInput.value = '';
    if (manualWrap) manualWrap.classList.add('hidden');
    updateDdView();
    btnSubmit.disabled = true;
  }

  /* ---------- Тап по касанию с защитой от двойного срабатывания ---------- */
  const TAP_DELAY = 350;
  const TAP_MOVE  = 10;

  function bindTap(el, handler) {
    if (!el || el.dataset.tapBound) return;
    el.dataset.tapBound = '1';

    let startX = 0, startY = 0, moved = false, fired = false, timer = null, lastTapAt = 0;

    function fire(ev) {
      if (fired) return;
      fired = true;
      clearTimeout(timer);
      lastTapAt = Date.now();
      handler(ev);
      setTimeout(function () { fired = false; }, 0);
    }

    el.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      if (fired) return;
      startX = e.clientX; startY = e.clientY; moved = false;
      clearTimeout(timer);
      timer = setTimeout(function () { if (!moved) fire(e); }, TAP_DELAY);
    }, { passive: true });

    el.addEventListener('pointermove', function (e) {
      if (Math.abs(e.clientX - startX) > TAP_MOVE || Math.abs(e.clientY - startY) > TAP_MOVE) {
        moved = true;
        clearTimeout(timer);
      }
    }, { passive: true });

    el.addEventListener('pointerup', function (e) {
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      clearTimeout(timer);
      if (!moved) fire(e);
    }, { passive: true });

    el.addEventListener('pointercancel', function () { clearTimeout(timer); });

    /* Fallback для WebView без Pointer Events */
    el.addEventListener('touchstart', function (e) {
      if (window.PointerEvent) return;
      if (fired) return;
      const t = (e.touches && e.touches[0]) || null;
      startX = t ? t.clientX : 0; startY = t ? t.clientY : 0; moved = false;
      clearTimeout(timer);
      timer = setTimeout(function () { if (!moved) fire(e); }, TAP_DELAY);
    }, { passive: true });

    el.addEventListener('touchmove', function (e) {
      if (window.PointerEvent) return;
      const t = (e.touches && e.touches[0]) || null;
      if (t && (Math.abs(t.clientX - startX) > TAP_MOVE || Math.abs(t.clientY - startY) > TAP_MOVE)) {
        moved = true;
        clearTimeout(timer);
      }
    }, { passive: true });

    el.addEventListener('touchend', function (e) {
      if (window.PointerEvent) return;
      clearTimeout(timer);
      if (!moved) fire(e);
    }, { passive: true });

    el.addEventListener('click', function (e) {
      if (Date.now() - lastTapAt < 600) return;
      handler(e);
    });
  }

  if (addrField) {
    bindTap(addrField, function (e) {
      if (e) { e.stopPropagation(); if (e.preventDefault) e.preventDefault(); }
      if (ddOpen) closeDd(); else openDd();
    });
  }

  if (addrList) {
    Array.prototype.forEach.call(addrList.querySelectorAll('.dd-item'), function (li) {
      bindTap(li, function (e) {
        if (e) { e.stopPropagation(); if (e.preventDefault) e.preventDefault(); }
        selectAddress(li.getAttribute('data-value') || '');
      });
    });
  }

  document.addEventListener('click', function (e) {
    if (!ddOpen) return;
    if (addrDd && !addrDd.contains(e.target)) closeDd();
  });

  document.addEventListener('pointerdown', function (e) {
    if (!ddOpen) return;
    if (addrDd && !addrDd.contains(e.target)) closeDd();
  }, { passive: true });

  if (addressInput) addressInput.addEventListener('input', updateSubmitState);

  function openForm() {
    resetAddressForm();
    showScreen('form');
    setTimeout(function () { if (addrField) addrField.focus(); }, 220);
  }

  /* Кнопка «Принять накладные»: без согласия на обработку ПД — окно согласия.
     При включённом режиме техработ — шуточное окно.
     maintenanceMode берётся из сети или из кэша localStorage — офлайн не открывает форму. */
  btnStart.addEventListener('click', function () {
    if (!requireConsent()) return;
    if (maintenanceMode === true) openModal('maintModal');
    else openForm();
  });

  btnBack.addEventListener('click', function () { closeDd(); showScreen('home'); });
  btnCancel.addEventListener('click', function () {
    resetAddressForm();
    showScreen('home');
  });

  orderForm.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (!requireConsent()) return;

    const address = currentAddress();
    if (address.length < 5 || btnSubmit.disabled) return;

    const label = btnSubmit.textContent;
    btnSubmit.disabled = true;
    btnSubmit.textContent = 'Отправляем…';

    const clientId = newClientId();
    const order = {
      clientId: clientId,
      id: '',
      address: address,
      createdAt: new Date().toISOString(),
      status: 'pending'
    };

    /* 1) Сначала сохраняем на устройстве — заявка не потеряется без сети */
    const outbox = loadOutbox();
    outbox.push(order);
    saveOutbox(outbox);
    localStorage.setItem(CURRENT_KEY, clientId);

    orders = localView();
    updateBadge();
    updateLiveCards();
    renderStatus(order);
    showScreen('status');
    refreshNote.textContent = dbNote('');

    sendTelegramNotification('🆕 Новая заявка: ' + order.address);

    btnSubmit.textContent = label;
    updateSubmitState();

    /* 2) Отправляем на сервер (номер присвоит Apps Script) */
    if (DB_URL) {
      await syncOrders();
      const cur = currentOrder();
      if (cur) renderStatus(cur);
      updateLiveCards();
    }
  });

  function dbNote(text) {
    if (!DB_URL) return text || 'Заявка сохранена на этом устройстве: общее хранилище не настроено.';
    if (offline) return 'Нет связи с общим хранилищем — заявка отправится, когда связь появится.';
    return text || '';
  }

  /* =========================================================
     13. ЭКРАН 3 — СТАТУС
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
      : (order.id
          ? 'Заявка №' + order.id + ' принята. Ожидайте подтверждения.'
          : 'Заявка сохранена. Ожидайте подтверждения.');

    detailNumber.textContent = order.id ? '№' + order.id : '—';
    detailAddress.textContent = order.address;
    detailDate.textContent = formatDate(order.createdAt);
  }

  async function refreshCurrentOrder(showMessage) {
    if (!localStorage.getItem(CURRENT_KEY)) {
      if (showMessage) refreshNote.textContent = 'Заявка не найдена. Оформите новую заявку.';
      return null;
    }

    if (DB_URL) await syncOrders();

    const order = currentOrder();
    if (!order) {
      if (showMessage) refreshNote.textContent = 'Заявка не найдена. Оформите новую заявку.';
      return null;
    }

    renderStatus(order);
    updateLiveCards();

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
     14. МОДАЛЬНЫЕ ОКНА: ПОДДЕРЖКА, «КАК ЭТО РАБОТАЕТ», ИИ, ТЕХРАБОТЫ
     ========================================================= */
  function openModal(id) {
    const m = $(id);
    if (!m) return;
    m.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    const box = m.querySelector('.modal-card');
    if (box) box.scrollTop = 0;
    if (id === 'aiModal') {
      renderChat();
      setTimeout(function () { const inp = $('aiInput'); if (inp) inp.focus(); }, 200);
    }
  }

  function closeModal(id) {
    const m = $(id);
    if (!m) return;
    m.classList.add('hidden');
    document.body.style.overflow = '';
  }

  if (btnSupport) btnSupport.addEventListener('click', function () { closeDrawer(); openModal('supportModal'); });
  if (btnSupportBack) btnSupportBack.addEventListener('click', function () { showScreen('home'); });
  if (btnAiChat) btnAiChat.addEventListener('click', function () { closeDrawer(); openModal('aiModal'); });
  if (btnHowItWorks) btnHowItWorks.addEventListener('click', function () { openModal('howModal'); });

  document.addEventListener('click', function (e) {
    const el = e.target.closest('[data-close]');
    if (el) closeModal(el.getAttribute('data-close'));
  });

  /* Кнопка «Проверить снова» в шуточном окне техработ.
     Сначала спрашиваем сервер; если связи нет — используем кэш localStorage. */
  const maintAgain = $('maintAgain');
  if (maintAgain) {
    maintAgain.addEventListener('click', async function () {
      const note = $('maintNote');
      setNote(note, '');

      if (DB_URL) await syncOrders();

      if (maintenanceMode === false) {
        closeModal('maintModal');
        openForm();
      } else if (offline) {
        if (maintenanceMode === true) {
          setNote(note, 'Нет связи с сервером. Показано последнее известное состояние: работы ещё идут.', 'err');
        } else {
          setNote(note, 'Нет связи с сервером. Попробуйте ещё раз чуть позже.', 'err');
        }
      } else if (maintenanceMode === null) {
        setNote(note, 'Нет связи с сервером. Попробуйте ещё раз чуть позже.', 'err');
      } else {
        setNote(note, 'Всё ещё идут работы. Подождите немного.', 'err');
      }
    });
  }

  /* =========================================================
     14.1 БОКОВОЕ МЕНЮ (drawer) И РАЗДЕЛЫ
     ========================================================= */
  function openDrawer() {
    if (!drawer) return;
    drawer.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    if (btnMenu) btnMenu.setAttribute('aria-expanded', 'true');
  }

  function closeDrawer() {
    if (!drawer) return;
    drawer.classList.add('hidden');
    document.body.style.overflow = '';
    if (btnMenu) btnMenu.setAttribute('aria-expanded', 'false');
  }

  if (btnMenu) btnMenu.addEventListener('click', openDrawer);

  document.addEventListener('click', function (e) {
    const el = e.target.closest('[data-drawer-close]');
    if (el) closeDrawer();
  });

  if (ddDocsToggle) {
    ddDocsToggle.addEventListener('click', function () {
      const open = ddDocsToggle.getAttribute('aria-expanded') === 'true';
      ddDocsToggle.setAttribute('aria-expanded', open ? 'false' : 'true');
      if (ddDocsSub) ddDocsSub.classList.toggle('hidden', open);
    });
  }

  if (btnInvoices) {
    btnInvoices.addEventListener('click', function () {
      closeDrawer();
      openModal('invoicesModal');
    });
  }

  if (btnTariffs) {
    btnTariffs.addEventListener('click', function () {
      closeDrawer();
      openModal('tariffsModal');
    });
  }

  /* Esc: сначала меню, потом список адресов, потом модальные окна */
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;

    if (drawer && !drawer.classList.contains('hidden')) {
      closeDrawer();
      return;
    }

    if (ddOpen) {
      closeDd();
      if (addrField) addrField.focus();
      return;
    }

    closeModal('aiModal');
    closeModal('supportModal');
    closeModal('howModal');
    closeModal('invoicesModal');
    closeModal('tariffsModal');
    closeModal('maintModal');
  });

  /* --- чат ИИ-консультанта --- */
  let chatHistory = [];
  let chatBusy = false;

  function loadChat() {
    try {
      const raw = localStorage.getItem(AI_CHAT_KEY);
      const list = raw ? JSON.parse(raw) : [];
      chatHistory = Array.isArray(list) ? list.slice(-AI_CHAT_MAX) : [];
    } catch (e) { chatHistory = []; }
  }

  function saveChat() {
    try {
      chatHistory = chatHistory.slice(-AI_CHAT_MAX);
      localStorage.setItem(AI_CHAT_KEY, JSON.stringify(chatHistory));
    } catch (e) {}
  }

  function renderChat() {
    const box = $('aiMessages');
    if (!box) return;
    if (!chatHistory.length) {
      box.innerHTML = '<div class="bubble bubble-ai">' + esc(AI_GREETING) + '</div>';
      return;
    }
    box.innerHTML = chatHistory.map(function (m) {
      const cls = m.role === 'user' ? 'bubble bubble-user' : 'bubble bubble-ai';
      return '<div class="' + cls + '">' + esc(m.content) + '</div>';
    }).join('');
    box.scrollTop = box.scrollHeight;
  }

  function showTyping(on) {
    const box = $('aiMessages');
    if (!box) return;
    const t = box.querySelector('.typing');
    if (on && !t) {
      const el = document.createElement('div');
      el.className = 'typing';
      el.textContent = 'Печатает…';
      box.appendChild(el);
      box.scrollTop = box.scrollHeight;
    } else if (!on && t) {
      t.remove();
    }
  }

  function appendError(text) {
    const box = $('aiMessages');
    if (!box) return;
    const err = document.createElement('div');
    err.className = 'bubble bubble-ai bubble-error';
    err.textContent = text;
    box.appendChild(err);
    box.scrollTop = box.scrollHeight;
  }

  function autoGrow(el) {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 120) + 'px';
  }

  async function sendChat(text) {
    const q = String(text || '').trim();
    if (!q || chatBusy) return;

    chatBusy = true;
    const sendBtn = $('aiSend');
    if (sendBtn) sendBtn.disabled = true;

    chatHistory.push({ role: 'user', content: q });
    saveChat();
    renderChat();

    const inp = $('aiInput');
    if (inp) { inp.value = ''; autoGrow(inp); }

    showTyping(true);

    const res = await apiPost({ action: 'aiChat', messages: chatHistory }, AI_TIMEOUT);

    showTyping(false);

    if (res && res.ok && res.reply) {
      chatHistory.push({ role: 'assistant', content: res.reply });
      saveChat();
      renderChat();
    } else {
      appendError('Не удалось получить ответ: ' + ((res && res.error) || 'неизвестная ошибка') + '. Попробуйте позже или обратитесь в техподдержку.');
    }

    chatBusy = false;
    if (sendBtn) sendBtn.disabled = false;
  }

  const aiInput = $('aiInput');
  const aiSend  = $('aiSend');

  if (aiSend) aiSend.addEventListener('click', function () { sendChat(aiInput ? aiInput.value : ''); });
  if (aiInput) {
    aiInput.addEventListener('input', function () { autoGrow(aiInput); });
    aiInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(aiInput.value); }
    });
  }

  const quickBox = $('aiQuick');
  if (quickBox) {
    quickBox.addEventListener('click', function (e) {
      const chip = e.target.closest('[data-q]');
      if (chip) sendChat(chip.getAttribute('data-q'));
    });
  }

  const aiClear = $('aiClear');
  if (aiClear) {
    aiClear.addEventListener('click', function () {
      chatHistory = [];
      saveChat();
      renderChat();
    });
  }

  /* =========================================================
     15. АДМИН-ПАНЕЛЬ: ВХОД ТОЛЬКО ЧЕРЕЗ СЕРВЕР
     ========================================================= */

  function getToken() { return sessionStorage.getItem(ADMIN_SESSION) || ''; }
  function setToken(t) {
    if (t) sessionStorage.setItem(ADMIN_SESSION, t);
    else sessionStorage.removeItem(ADMIN_SESSION);
  }

  async function adminApi(action, payload, timeoutMs) {
    const body = Object.assign({ action: action, session: getToken() }, payload || {});
    const res = await apiPost(body, timeoutMs);
    if (res && res.error === 'NO_ACCESS') {
      setToken('');
      adminGranted = false;
      showAdminLogin('Нет доступа: сессия истекла. Войдите снова.');
    }
    return res;
  }

  function showAdminLogin(message) {
    adminGranted = false;
    adminLogin.classList.remove('hidden');
    adminPanel.classList.add('hidden');
    adminError.textContent = message || 'Неверный пароль. Попробуйте ещё раз.';
    adminError.classList.add('hidden');
    if (message) {
      adminError.textContent = message;
      adminError.classList.remove('hidden');
    }
    btnAdminLogin.disabled = false;
    btnAdminLogin.textContent = 'Войти';
    try { adminPassword.focus(); } catch (e) {}
  }

  /* Карточки настроек встают ПЕРЕД папкой «Заявки» */
  function insertAdminCard(card) {
    const anchor = $('ordersAcc');
    if (anchor && anchor.parentNode) { anchor.parentNode.insertBefore(card, anchor); return; }
    if (btnClearAll && btnClearAll.parentNode) btnClearAll.parentNode.insertBefore(card, btnClearAll);
  }

  function showAdminPanel() {
    adminGranted = true;
    adminLogin.classList.add('hidden');
    adminPanel.classList.remove('hidden');
    adminError.classList.add('hidden');
    buildAdminMsg();
    buildTelegramBlock();
    buildAiBlock();
    buildCloudBlock();
    buildMaintBlock();
    buildDarkBlock();
    buildConsentBlock();
    buildPwdBlock();
    renderAdmin();
    updateTelegramStatus();
    updateAiStatus();
    updateCloudStatus();
    updateMaintStatus();
    updateDarkStatus();
  }

  let adminMsgEl = null;

  function buildAdminMsg() {
    if (adminMsgEl || !ordersList) return adminMsgEl;
    adminMsgEl = document.createElement('p');
    adminMsgEl.id = 'adminMsg';
    adminMsgEl.className = 'refresh-note';
    adminMsgEl.setAttribute('aria-live', 'polite');
    ordersList.parentNode.insertBefore(adminMsgEl, ordersList);
    return adminMsgEl;
  }

  function setAdminMsg(text, kind) {
    if (!adminMsgEl) return;
    adminMsgEl.textContent = text || '';
    adminMsgEl.style.color = kind === 'ok' ? '#1a8f45' : (kind === 'err' ? '#c62828' : '');
  }

  async function openAdmin() {
    showScreen('admin');

    if (getToken()) {
      const res = await apiPost({ action: 'adminCheck', session: getToken() });
      if (res && res.ok) {
        showAdminPanel();
        if (DB_URL) syncOrders();
        return;
      }
      setToken('');
    }

    showAdminLogin();
  }

  async function tryAdminLogin() {
    const pwd = adminPassword.value;
    if (!pwd) {
      adminError.textContent = 'Введите пароль';
      adminError.classList.remove('hidden');
      return;
    }

    btnAdminLogin.disabled = true;
    btnAdminLogin.textContent = 'Проверяем…';
    adminError.classList.add('hidden');

    const res = await apiPost({ action: 'adminLogin', password: pwd });

    btnAdminLogin.disabled = false;
    btnAdminLogin.textContent = 'Войти';

    if (res && res.ok && res.token) {
      setToken(res.token);
      adminPassword.value = '';
      if (typeof res.cloudUtmActive === 'boolean') { cloudUtmActive = res.cloudUtmActive; writeFlag(CLOUD_KEY, cloudUtmActive); }
      if (typeof res.maintenanceMode === 'boolean') { maintenanceMode = res.maintenanceMode; writeFlag(MAINT_KEY, maintenanceMode); }
      if (typeof res.darkTheme === 'boolean') { darkTheme = res.darkTheme; applyTheme(darkTheme); }
      showAdminPanel();
      updateLiveCards();
      if (DB_URL) syncOrders();
    } else {
      adminPassword.value = '';
      adminError.textContent = (res && res.error) || 'Неверный пароль. Попробуйте ещё раз.';
      adminError.classList.remove('hidden');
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

  /* ---------- Папка «Заявки»: сворачиваемая секция ---------- */
  if (ordersAccToggle && ordersAccBody) {
    ordersAccToggle.addEventListener('click', function () {
      const collapsed = ordersAccBody.classList.toggle('hidden');
      ordersAccToggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      if (ordersAcc) ordersAcc.classList.toggle('is-collapsed', collapsed);
    });
  }

  /* ---------- Список заявок ---------- */
  function renderAdmin() {
    const list = orders.slice().sort(function (a, b) {
      return new Date(b.createdAt) - new Date(a.createdAt);
    });
    const pending = list.filter(function (o) { return o.status !== 'accepted'; }).length;

    statAll.textContent = String(list.length);
    statPending.textContent = String(pending);
    statAccepted.textContent = String(list.length - pending);
    if (ordersAccCount) ordersAccCount.textContent = String(list.length);

    if (!list.length) {
      ordersList.innerHTML = '<div class="card empty-state">Заявок пока нет. Новые заявки появятся здесь автоматически.</div>';
      return;
    }

    ordersList.innerHTML = list.map(function (o) {
      const done = o.status === 'accepted';
      return '' +
        '<div class="card order-card">' +
          '<div class="order-head">' +
            '<span class="order-number">Заявка №' + esc(o.id || '—') + '</span>' +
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
    setAdminMsg('');

    const id = btn.getAttribute('data-accept');
    const res = await adminApi('acceptOrder', { id: id });

    if (res && res.ok) {
      if (Array.isArray(res.orders)) {
        orders = res.orders;
        saveCache(orders);
      }
      setAdminMsg('Заявка №' + id + ' принята.', 'ok');
    } else {
      setAdminMsg('Не удалось принять: ' + ((res && res.error) || 'ошибка'), 'err');
    }

    renderAdmin();
    updateBadge();
    updateLiveCards();
    if (DB_URL) syncOrders();
  });

  btnClearAll.addEventListener('click', async function () {
    if (!window.confirm('Очистить историю заявок? Это удалит все заявки для всех устройств.')) return;

    setAdminMsg('');
    const res = await adminApi('clearOrders');

    if (res && res.ok) {
      orders = [];
      saveCache([]);
      saveOutbox([]);
      localStorage.removeItem(CURRENT_KEY);
      setAdminMsg('История заявок очищена.', 'ok');
    } else {
      setAdminMsg('Не удалось очистить: ' + ((res && res.error) || 'ошибка'), 'err');
    }

    renderAdmin();
    updateBadge();
    updateLiveCards();
  });

  /* =========================================================
     16. БЛОКИ АДМИН-ПАНЕЛИ: Telegram, ИИ, Облачный УТМ, техработы, тема, пароль
     ========================================================= */
  let tgUi = null;
  let aiUi = null;
  let cloudUi = null;
  let maintUi = null;
  let darkUi = null;
  let pwdUi = null;

  function buildTelegramBlock() {
    if (tgUi || !btnClearAll || !adminPanel) return tgUi;

    const card = document.createElement('div');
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
      '<p class="field-hint">Токен выдаёт @BotFather, Chat ID — бот @userinfobot. Хранятся только в Google Apps Script.</p>' +
      '<button type="button" class="btn btn-primary btn-block btn-sm" id="tgSave">Сохранить</button>' +
      '<button type="button" class="btn btn-ghost btn-block btn-sm" id="tgTest">Отправить тест</button>' +
      '<p class="refresh-note" id="tgNote" aria-live="polite"></p>';

    insertAdminCard(card);

    tgUi = {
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

  function buildAiBlock() {
    if (aiUi || !btnClearAll || !adminPanel) return aiUi;

    const card = document.createElement('div');
    card.className = 'card';
    card.id = 'aiCard';
    card.innerHTML = '' +
      '<div class="tg-head">' +
        '<div>' +
          '<div class="tg-title">Настройки ИИ (ЕГАИС-Гид)</div>' +
          '<div class="tg-sub">Cloud.ru Foundation Models · OpenAI-совместимый API</div>' +
        '</div>' +
        '<span class="tg-pill" id="aiStatus">Проверяем…</span>' +
      '</div>' +
      '<label class="field-label" for="aiUrl">API URL</label>' +
      '<input class="field input-single" id="aiUrl" autocomplete="off" spellcheck="false" style="margin-bottom:12px">' +
      '<label class="field-label" for="aiKey">API-ключ / Токен</label>' +
      '<input class="field input-single" type="password" id="aiKey" placeholder="ключ из Cloud.ru" autocomplete="off" autocapitalize="off" spellcheck="false" style="margin-bottom:12px">' +
      '<label class="field-label" for="aiModel">Модель</label>' +
      '<input class="field input-single" id="aiModel" autocomplete="off" spellcheck="false" style="margin-bottom:12px">' +
      '<label class="field-label" for="aiPrompt">Системный промпт</label>' +
      '<textarea class="field" id="aiPrompt" rows="4"></textarea>' +
      '<p class="field-hint">Ключ хранится только в Google Apps Script. Пустое поле ключа не затирает сохранённый.</p>' +
      '<button type="button" class="btn btn-primary btn-block btn-sm" id="aiSave">Сохранить</button>' +
      '<button type="button" class="btn btn-ghost btn-block btn-sm" id="aiTest">Проверить ИИ</button>' +
      '<p class="refresh-note" id="aiNote" aria-live="polite"></p>';

    insertAdminCard(card);

    aiUi = {
      status: card.querySelector('#aiStatus'),
      url:    card.querySelector('#aiUrl'),
      key:    card.querySelector('#aiKey'),
      model:  card.querySelector('#aiModel'),
      prompt: card.querySelector('#aiPrompt'),
      save:   card.querySelector('#aiSave'),
      test:   card.querySelector('#aiTest'),
      note:   card.querySelector('#aiNote')
    };

    aiUi.url.value = AI_URL_DEFAULT;
    aiUi.model.value = AI_MODEL_DEFAULT;
    aiUi.prompt.value = AI_PROMPT_DEFAULT;

    aiUi.save.addEventListener('click', onAiSave);
    aiUi.test.addEventListener('click', onAiTest);
    updateAiStatus();
    return aiUi;
  }

  /* Блок «Облачный УТМ»: переключатель-ползунок + бейдж статуса */
  function buildCloudBlock() {
    if (cloudUi || !btnClearAll || !adminPanel) return cloudUi;

    const card = document.createElement('div');
    card.className = 'card';
    card.id = 'cloudCard';
    card.innerHTML = '' +
      '<div class="tg-head">' +
        '<div>' +
          '<div class="tg-title">Облачный УТМ</div>' +
          '<div class="tg-sub">Статус на главной странице</div>' +
        '</div>' +
        '<span class="tg-pill" id="cloudStatus">Проверяем…</span>' +
      '</div>' +
      '<button type="button" class="toggle" id="cloudToggle" role="switch" aria-checked="false">' +
        '<span class="toggle-track"><span class="toggle-knob"></span></span>' +
        '<span class="toggle-label">Облачный УТМ активен</span>' +
      '</button>' +
      '<p class="field-hint">Когда выключен — карточка на главной станет красной, а приём накладных будет приостановлен.</p>' +
      '<p class="refresh-note" id="cloudNote" aria-live="polite"></p>';

    insertAdminCard(card);

    cloudUi = {
      status: card.querySelector('#cloudStatus'),
      toggle: card.querySelector('#cloudToggle'),
      note:   card.querySelector('#cloudNote')
    };

    cloudUi.toggle.addEventListener('click', function () { setCloudUtm(cloudUtmActive !== true); });

    updateCloudStatus();
    return cloudUi;
  }

  async function setCloudUtm(active) {
    if (!cloudUi) return;

    cloudUi.toggle.disabled = true;
    setNote(cloudUi.note, '');

    const res = await adminApi('saveCloudUtmStatus', { active: !!active });

    cloudUi.toggle.disabled = false;

    if (res && res.ok) {
      cloudUtmActive = (typeof res.cloudUtmActive === 'boolean') ? res.cloudUtmActive : !!active;
      writeFlag(CLOUD_KEY, cloudUtmActive);
      setNote(cloudUi.note, 'Сохранено', 'ok');
    } else {
      setNote(cloudUi.note, 'Не сохранено: ' + ((res && res.error) || 'неизвестная ошибка'), 'err');
    }

    updateCloudStatus();
    updateLiveCards();
  }

  function updateCloudStatus() {
    if (!cloudUi) return;

    const on = cloudUtmActive === true;
    cloudUi.toggle.classList.toggle('is-on', on);
    cloudUi.toggle.setAttribute('aria-checked', on ? 'true' : 'false');

    const pill = cloudUi.status;
    if (cloudUtmActive === true) {
      pill.textContent = 'Активен';
      pill.classList.add('pill-ok');
      pill.classList.remove('pill-bad');
    } else if (cloudUtmActive === false) {
      pill.textContent = 'Не активен';
      pill.classList.remove('pill-ok');
      pill.classList.add('pill-bad');
    } else {
      pill.textContent = 'Нет связи';
      pill.classList.remove('pill-ok');
      pill.classList.remove('pill-bad');
    }
  }

  /* Блок «Технические работы»: шуточный режим, отдельно от «Облачного УТМ» */
  function buildMaintBlock() {
    if (maintUi || !btnClearAll || !adminPanel) return maintUi;

    const card = document.createElement('div');
    card.className = 'card';
    card.id = 'maintCard';
    card.innerHTML = '' +
      '<div class="tg-head">' +
        '<div>' +
          '<div class="tg-title">Технические работы</div>' +
          '<div class="tg-sub">Шуточное окно вместо формы приёма</div>' +
        '</div>' +
        '<span class="tg-pill" id="maintStatus">Выключено</span>' +
      '</div>' +
      '<button type="button" class="toggle" id="maintToggle" role="switch" aria-checked="false">' +
        '<span class="toggle-track"><span class="toggle-knob"></span></span>' +
        '<span class="toggle-label">Ведутся технические работы</span>' +
      '</button>' +
      '<p class="field-hint">Когда включено, кнопка «Принять накладные» открывает шуточное окно «Ведутся технические работы».</p>' +
      '<p class="refresh-note" id="maintNote" aria-live="polite"></p>';

    insertAdminCard(card);

    maintUi = {
      status: card.querySelector('#maintStatus'),
      toggle: card.querySelector('#maintToggle'),
      note:   card.querySelector('#maintNote')
    };

    maintUi.toggle.addEventListener('click', function () {
      setMaintenanceMode(maintenanceMode !== true);
    });

    updateMaintStatus();
    return maintUi;
  }

  async function setMaintenanceMode(on) {
    if (!maintUi) return;

    maintUi.toggle.disabled = true;
    setNote(maintUi.note, '');

    const res = await adminApi('saveMaintenanceMode', { enabled: !!on });

    maintUi.toggle.disabled = false;

    if (res && res.ok) {
      maintenanceMode = (typeof res.maintenanceMode === 'boolean') ? res.maintenanceMode : !!on;
      writeFlag(MAINT_KEY, maintenanceMode);
      setNote(maintUi.note, 'Сохранено', 'ok');
    } else {
      setNote(maintUi.note, 'Не сохранено: ' + ((res && res.error) || 'неизвестная ошибка'), 'err');
    }

    updateMaintStatus();
    updateLiveCards();
  }

  function updateMaintStatus() {
    if (!maintUi) return;

    const on = maintenanceMode === true;
    maintUi.toggle.classList.toggle('is-on', on);
    maintUi.toggle.setAttribute('aria-checked', on ? 'true' : 'false');
    maintUi.status.textContent = on ? 'Включено' : 'Выключено';
    maintUi.status.classList.toggle('pill-bad', on);
    maintUi.status.classList.toggle('pill-ok', !on);
  }

  /* Блок «Тёмная тема» — глобально, для всех пользователей */
  function buildDarkBlock() {
    if (darkUi || !btnClearAll || !adminPanel) return darkUi;

    const card = document.createElement('div');
    card.className = 'card';
    card.id = 'darkCard';
    card.innerHTML = '' +
      '<div class="tg-head">' +
        '<div>' +
          '<div class="tg-title">Тёмная тема</div>' +
          '<div class="tg-sub">Для всех пользователей сайта</div>' +
        '</div>' +
        '<span class="tg-pill" id="darkStatus">Выключена</span>' +
      '</div>' +
      '<button type="button" class="toggle" id="darkToggle" role="switch" aria-checked="false">' +
        '<span class="toggle-track"><span class="toggle-knob"></span></span>' +
        '<span class="toggle-label">Тёмная тема включена</span>' +
      '</button>' +
      '<p class="field-hint">Тема применится у всех при следующем открытии или синхронизации сайта.</p>' +
      '<p class="refresh-note" id="darkNote" aria-live="polite"></p>';

    insertAdminCard(card);

    darkUi = {
      status: card.querySelector('#darkStatus'),
      toggle: card.querySelector('#darkToggle'),
      note:   card.querySelector('#darkNote')
    };

    darkUi.toggle.addEventListener('click', function () { setDarkTheme(darkTheme !== true); });

    updateDarkStatus();
    return darkUi;
  }

  async function setDarkTheme(on) {
    if (!darkUi) return;

    darkUi.toggle.disabled = true;
    setNote(darkUi.note, '');

    const res = await adminApi('saveDarkTheme', { enabled: !!on });

    darkUi.toggle.disabled = false;

    if (res && res.ok) {
      darkTheme = (typeof res.darkTheme === 'boolean') ? res.darkTheme : !!on;
      applyTheme(darkTheme);
      setNote(darkUi.note, 'Сохранено', 'ok');
    } else {
      setNote(darkUi.note, 'Не сохранено: ' + ((res && res.error) || 'неизвестная ошибка'), 'err');
    }

    updateDarkStatus();
  }

  function updateDarkStatus() {
    if (!darkUi) return;

    const on = darkTheme === true;
    darkUi.toggle.classList.toggle('is-on', on);
    darkUi.toggle.setAttribute('aria-checked', on ? 'true' : 'false');
    darkUi.status.textContent = on ? 'Включена' : 'Выключена';
    darkUi.status.classList.toggle('pill-ok', on);
    darkUi.status.classList.toggle('pill-bad', false);
  }

  /* Смена пароля и выход из админ-панели */
  function buildPwdBlock() {
    if (pwdUi || !btnClearAll || !adminPanel) return pwdUi;

    const card = document.createElement('div');
    card.className = 'card';
    card.id = 'pwdCard';
    card.innerHTML = '' +
      '<div class="tg-head">' +
        '<div>' +
          '<div class="tg-title">Вход в админ-панель</div>' +
          '<div class="tg-sub">Пароль проверяется на сервере</div>' +
        '</div>' +
      '</div>' +
      '<label class="field-label" for="pwdOld">Текущий пароль</label>' +
      '<input class="field input-single" type="password" id="pwdOld" placeholder="Текущий пароль" autocomplete="off" style="margin-bottom:12px">' +
      '<label class="field-label" for="pwdNew">Новый пароль</label>' +
      '<input class="field input-single" type="password" id="pwdNew" placeholder="Не короче 6 символов" autocomplete="off">' +
      '<p class="field-hint">После смены пароля все сессии завершатся — войдите заново.</p>' +
      '<button type="button" class="btn btn-primary btn-block btn-sm" id="pwdSave">Сменить пароль</button>' +
      '<button type="button" class="btn btn-ghost btn-block btn-sm" id="btnLogout">Выйти из админ-панели</button>' +
      '<p class="refresh-note" id="pwdNote" aria-live="polite"></p>';

    insertAdminCard(card);

    pwdUi = {
      old:  card.querySelector('#pwdOld'),
      neu:  card.querySelector('#pwdNew'),
      save: card.querySelector('#pwdSave'),
      out:  card.querySelector('#btnLogout'),
      note: card.querySelector('#pwdNote')
    };

    pwdUi.save.addEventListener('click', onPwdSave);
    pwdUi.out.addEventListener('click', onLogout);
    return pwdUi;
  }

  /* =========================================================
     16.1 БЛОК «СОГЛАСИЯ НА ОБРАБОТКУ ПД» (лист consents)
     ========================================================= */
  let consentUi = null;

  function buildConsentBlock() {
    if (consentUi || !btnClearAll || !adminPanel) return consentUi;

    const card = document.createElement('div');
    card.className = 'card';
    card.id = 'consentCard';
    card.innerHTML = '' +
      '<div class="tg-head">' +
        '<div>' +
          '<div class="tg-title">Согласия на обработку ПД</div>' +
          '<div class="tg-sub">Лист consents: кто и когда принял согласие</div>' +
        '</div>' +
        '<span class="tg-pill" id="consentsStatus">Не загружено</span>' +
      '</div>' +
      '<button type="button" class="btn btn-ghost btn-block btn-sm" id="consentsLoad">Показать согласия</button>' +
      '<div id="consentsList"></div>' +
      '<p class="refresh-note" id="consentsNote" aria-live="polite"></p>';

    insertAdminCard(card);

    consentUi = {
      status: card.querySelector('#consentsStatus'),
      load:   card.querySelector('#consentsLoad'),
      list:   card.querySelector('#consentsList'),
      note:   card.querySelector('#consentsNote')
    };

    consentUi.load.addEventListener('click', loadConsents);
    return consentUi;
  }

  async function loadConsents() {
    if (!consentUi) return;

    consentUi.load.disabled = true;
    consentUi.load.textContent = 'Загружаем…';
    setNote(consentUi.note, '');

    const res = await adminApi('listConsents');

    consentUi.load.disabled = false;
    consentUi.load.textContent = 'Обновить список';

    if (res && res.ok) {
      const list = Array.isArray(res.consents) ? res.consents : [];
      renderConsents(list);
      consentUi.status.textContent = list.length ? ('Всего: ' + list.length) : 'Пока нет';
      consentUi.status.classList.toggle('pill-ok', list.length > 0);
      if (!list.length) setNote(consentUi.note, 'Согласий пока нет — окно ещё никто не подтверждал.', '');
    } else {
      consentUi.status.textContent = 'Ошибка';
      consentUi.status.classList.remove('pill-ok');
      setNote(consentUi.note, 'Не удалось загрузить: ' + ((res && res.error) || 'неизвестная ошибка'), 'err');
    }
  }

  function consentWhere(c) {
    const parts = [];
    if (c.city) parts.push(c.city);
    if (c.region && c.region !== c.city) parts.push(c.region);
    if (c.country) parts.push(c.country);
    return parts.join(', ');
  }

  function renderConsents(list) {
    if (!consentUi) return;
    if (!list.length) { consentUi.list.innerHTML = ''; return; }

    consentUi.list.innerHTML = list.map(function (c) {
      const where = consentWhere(c);
      const geo = (c.lat || c.lon) ? ((c.lat || '—') + ', ' + (c.lon || '—')) : '';
      const device = [c.model, c.os, c.browser].filter(Boolean).join(' · ');
      const tech = [c.lang, c.screen, c.timezone].filter(Boolean).join(' · ');

      const rows = [
        ['Дата', esc(formatDate(c.acceptedAt))],
        ['IP', esc(c.ip || '—')],
        ['Город, регион, страна', esc(where || '—')]
      ];
      if (geo) rows.push(['Координаты', esc(geo)]);
      rows.push(['Устройство', esc(device || '—')]);
      rows.push(['Язык · экран · пояс', esc(tech || '—')]);
      rows.push(['Страница', esc(c.page || '—')]);

      return '' +
        '<div class="card order-card">' +
          '<div class="order-head">' +
            '<span class="order-number">Согласие №' + esc(c.id || '—') + '</span>' +
            '<span class="pill pill-ok">Принято</span>' +
          '</div>' +
          '<dl class="details">' + rows.map(function (r) {
            return '<div class="detail-row"><dt>' + r[0] + '</dt><dd>' + r[1] + '</dd></div>';
          }).join('') + '</dl>' +
        '</div>';
    }).join('');
  }

  function paintPill(el, flag) {
    if (!el) return;
    if (flag === true) { el.textContent = 'Подключено'; el.classList.add('pill-ok'); }
    else if (flag === false) { el.textContent = 'Не настроено'; el.classList.remove('pill-ok'); }
    else { el.textContent = 'Проверяем…'; el.classList.remove('pill-ok'); }
  }

  function updateTelegramStatus() { if (tgUi) paintPill(tgUi.status, telegramConfigured); }
  function updateAiStatus() { if (aiUi) paintPill(aiUi.status, aiConfigured); }

  async function onTgSave() {
    if (!tgUi) return;
    const botToken = tgUi.token.value.trim();
    const chatId = tgUi.chat.value.trim();

    if (!botToken && !chatId) { setNote(tgUi.note, 'Введите токен бота и Chat ID.', 'err'); return; }

    const label = tgUi.save.textContent;
    tgUi.save.disabled = true;
    tgUi.save.textContent = 'Сохраняем…';
    setNote(tgUi.note, '');

    const res = await adminApi('saveTelegramSettings', { botToken: botToken, chatId: chatId });

    tgUi.save.disabled = false;
    tgUi.save.textContent = label;

    if (res && res.ok) {
      updateTelegramStatus();
      tgUi.token.value = '';
      tgUi.chat.value = '';
      setNote(tgUi.note, telegramConfigured ? 'Сохранено — уведомления включены.' : 'Сохранено. Укажите и токен, и Chat ID.', 'ok');
    } else {
      setNote(tgUi.note, 'Не сохранено: ' + ((res && res.error) || 'неизвестная ошибка'), 'err');
    }
  }

  async function onTgTest() {
    if (!tgUi) return;
    const label = tgUi.test.textContent;
    tgUi.test.disabled = true;
    tgUi.test.textContent = 'Отправляем…';
    setNote(tgUi.note, '');

    const res = await adminApi('testTelegram');

    tgUi.test.disabled = false;
    tgUi.test.textContent = label;

    if (res && res.ok) setNote(tgUi.note, 'Тест отправлен — проверьте Telegram.', 'ok');
    else setNote(tgUi.note, 'Не отправлено: ' + ((res && res.error) || 'неизвестная ошибка'), 'err');
  }

  async function onAiSave() {
    if (!aiUi) return;
    const promptText = aiUi.prompt.value.trim();

    const label = aiUi.save.textContent;
    aiUi.save.disabled = true;
    aiUi.save.textContent = 'Сохраняем…';
    setNote(aiUi.note, '');

    const res = await adminApi('saveAiSettings', {
      aiUrl: aiUi.url.value.trim(),
      aiKey: aiUi.key.value.trim(),
      aiModel: aiUi.model.value.trim(),
      aiSystemPrompt: promptText
    });

    aiUi.save.disabled = false;
    aiUi.save.textContent = label;

    if (res && res.ok) {
      updateAiStatus();
      aiUi.key.value = '';
      if (!promptText) aiUi.prompt.value = AI_PROMPT_DEFAULT;
      setNote(aiUi.note, aiConfigured ? 'Сохранено — ИИ подключён.' : 'Сохранено. Укажите API-ключ.', 'ok');
    } else {
      setNote(aiUi.note, 'Не сохранено: ' + ((res && res.error) || 'неизвестная ошибка'), 'err');
    }
  }

  async function onAiTest() {
    if (!aiUi) return;
    const label = aiUi.test.textContent;
    aiUi.test.disabled = true;
    aiUi.test.textContent = 'Проверяем…';
    setNote(aiUi.note, '');

    const res = await adminApi('testAi', null, AI_TIMEOUT);

    aiUi.test.disabled = false;
    aiUi.test.textContent = label;

    if (res && res.ok) setNote(aiUi.note, 'Ответ ИИ: ' + (res.reply || 'ок'), 'ok');
    else setNote(aiUi.note, 'Ошибка: ' + ((res && res.error) || 'неизвестная ошибка'), 'err');
  }

  async function onPwdSave() {
    if (!pwdUi) return;
    const oldPassword = pwdUi.old.value;
    const newPassword = pwdUi.neu.value;

    if (!oldPassword || !newPassword) {
      setNote(pwdUi.note, 'Укажите текущий и новый пароль.', 'err');
      return;
    }
    if (newPassword.length < 6) {
      setNote(pwdUi.note, 'Новый пароль — не короче 6 символов.', 'err');
      return;
    }

    const label = pwdUi.save.textContent;
    pwdUi.save.disabled = true;
    pwdUi.save.textContent = 'Меняем…';
    setNote(pwdUi.note, '');

    const res = await adminApi('changePassword', { oldPassword: oldPassword, newPassword: newPassword });

    pwdUi.save.disabled = false;
    pwdUi.save.textContent = label;

    if (res && res.ok) {
      pwdUi.old.value = '';
      pwdUi.neu.value = '';
      setToken('');
      showAdminLogin('Пароль изменён. Войдите с новым паролем.');
    } else {
      setNote(pwdUi.note, 'Не изменён: ' + ((res && res.error) || 'неизвестная ошибка'), 'err');
    }
  }

  async function onLogout() {
    await apiPost({ action: 'adminLogout', session: getToken() });
    setToken('');
    showAdminLogin('');
    adminError.classList.add('hidden');
  }

  /* =========================================================
     17. ДОСТУП К АДМИН-ПАНЕЛИ: #admin И 5 НАЖАТИЙ ПО ЛОГОТИПУ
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
     18. СОБЫТИЯ СЕТИ, ВКЛАДОК И ТАЙМЕРЫ
     ========================================================= */
  window.addEventListener('online', function () { if (DB_URL) syncOrders(); });
  window.addEventListener('offline', function () {
    offline = true;
    /* Офлайн: берём последние известные значения из кэша, а не сбрасываем */
    cloudUtmActive = readFlag(CLOUD_KEY);
    maintenanceMode = readFlag(MAINT_KEY);
    setSyncBar('offline');
    updateCloudStatus();
    updateMaintStatus();
    updateLiveCards();
  });

  window.addEventListener('storage', function (event) {
    if (event.key !== STORAGE_KEY) return;
    orders = loadCache();
    refreshAll();
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) return;
    updateLiveCards();
    if (DB_URL) syncOrders();
  });

  setInterval(function () {
    if (!document.hidden) updateLiveCards();
  }, CARDS_EVERY);

  /* =========================================================
     18.1 СОГЛАСИЕ НА ОБРАБОТКУ ПЕРСОНАЛЬНЫХ ДАННЫХ (consent.js)
     ========================================================= */

  /* Подключает consent.js, если в index.html его нет (страницу править не нужно) */
  function ensureConsentScript() {
    const scripts = document.getElementsByTagName('script');
    for (let i = 0; i < scripts.length; i++) {
      const src = scripts[i].getAttribute('src') || '';
      if (/(^|\/)consent\.js(\?|$)/.test(src)) return;
    }
    if ($('egaisConsentScript')) return;
    const s = document.createElement('script');
    s.id = 'egaisConsentScript';
    s.src = 'consent.js';
    document.body.appendChild(s);
  }

  /* Согласие считается данным, если consent.js сохранил отметку с той же версией */
  function hasConsent() {
    try {
      const o = JSON.parse(localStorage.getItem(CONSENT_KEY) || 'null');
      return !!(o && o.version === CONSENT_VERSION && o.acceptedAt);
    } catch (e) { return false; }
  }

  function showConsentModal() {
    const m = $('consentModal');
    if (!m) return false;
    m.classList.remove('hidden');
    document.body.classList.add('modal-open');
    return true;
  }

  /* Без согласия окно открывается снова, действие не выполняется */
  function requireConsent() {
    if (hasConsent()) return true;
    showConsentModal();
    return false;
  }

  /* =========================================================
     19. СТАРТ
     ========================================================= */
  async function init() {
    /* Согласие на обработку ПД: подключаем consent.js, если он не подключён в index.html */
    ensureConsentScript();

    /* Тема и флаги из кэша — сразу, чтобы не было мигания до ответа сервера */
    applyTheme(cachedDarkTheme());
    cloudUtmActive = readFlag(CLOUD_KEY);
    maintenanceMode = readFlag(MAINT_KEY);

    orders = loadCache();
    loadChat();
    updateBadge();
    updateLiveCards();
    updateCloudStatus();
    updateMaintStatus();

    const saved = currentOrder();
    if (saved) renderStatus(saved);

    if (location.hash === '#admin') openAdmin();
    else if (location.hash === '#support') showScreen('support');
    else showScreen('home');

    if (DB_URL) {
      await syncOrders();
      if (localStorage.getItem(CURRENT_KEY)) {
        const cur = currentOrder();
        if (cur) renderStatus(cur);
      }
      updateLiveCards();
      setInterval(function () { if (!document.hidden) syncOrders(); }, SYNC_EVERY);
    } else {
      setSyncBar('local');
    }
  }

  init();
})();
