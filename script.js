/* ЕГАИС УТМ — приём накладных. Клиентская логика: общий список заявок через Google Apps Script Web App (GET/POST) + офлайн-копия в localStorage. Настройка Telegram и ИИ-консультанта — в админ-панели. */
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

     Секреты (BOT_TOKEN, CHAT_ID, AI_KEY) хранятся НЕ здесь, а в
     PropertiesService Apps Script и вводятся в админ-панели.
     --------------------------------------------------------- */
  const DB_URL = 'https://script.google.com/macros/s/AKfycbz9C5qu1rcW9Ej3SHRgSjdPnkw2x1dlOxCOWAJfD0pHLB_fzcsIiiKdcA06F7g6jV5U/exec';

  const ADMIN_PASSWORD = 'admin';   // Пароль админ-панели
  const LOGO_TAPS      = 5;         // 5 быстрых нажатий по логотипу → админка

  const STORAGE_KEY    = 'egais_orders';        // локальная копия заявок
  const CURRENT_KEY    = 'egais_current_order'; // номер последней заявки
  const ADMIN_SESSION  = 'egais_admin_session'; // вход в админку на время вкладки
  const AI_CHAT_KEY    = 'egais_ai_chat';       // история чата ИИ-консультанта
  const AI_CHAT_MAX    = 20;                    // максимум сообщений в истории

  const NET_TIMEOUT = 12000;  // мс: ответ Apps Script (холодный старт 2–4 с)
  const AI_TIMEOUT  = 45000;  // мс: ответ ИИ через Apps Script
  const SYNC_EVERY  = 30000;  // мс: как часто подтягиваем изменения

  /* Настройки ИИ по умолчанию — только для показа в полях админки.
     Ключ API здесь не хранится: он уходит в Apps Script и лежит в ScriptProperties. */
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

  /* Флаги «настроено ли» из ответа Apps Script — ключи не приходят. */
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
  }

  /* GET — читаем общий список заявок из Web App.
     Параметр t — чтобы ни браузер, ни Apps Script не отдавали старый кеш. */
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
      applyFlags(data);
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
      applyFlags(data);
      return true;
    } finally {
      clearTimeout(timer);
    }
  }

  /* =========================================================
     4. СОСТОЯНИЕ
     ========================================================= */
  let orders = loadLocal();        // кэш заявок для отрисовки
  let offline = false;             // связь с общим хранилищем потеряна
  let telegramConfigured = null;   // null — ещё не спрашивали сервер
  let aiConfigured = null;         // null — ещё не спрашивали сервер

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
    updateAiStatus();
    refreshAll();
    return orders;
  }

  /* =========================================================
     6.1 ОБЩИЕ ДЕЙСТВИЯ В APPS SCRIPT
     ========================================================= */
  async function postAction(payload, timeoutMs) {
    if (!DB_URL) return { ok: false, error: 'Общее хранилище не настроено' };
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, timeoutMs || NET_TIMEOUT);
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
      applyFlags(data);
      return data;
    } catch (e) {
      var msg = (e && e.name === 'AbortError') ? 'Сервер не ответил (таймаут)' : 'Нет связи с сервером';
      return { ok: false, error: msg };
    } finally {
      clearTimeout(timer);
    }
  }

  /* =========================================================
     6.2 БЛОКИ АДМИН-ПАНЕЛИ (Telegram + ИИ)
     ---------------------------------------------------------
     Строятся из JS перед кнопкой «Очистить всё». Токены в браузере
     не сохраняются: уходят POST-запросом в Apps Script.
     ========================================================= */
  let tgUi = null;
  let aiUi = null;

  function buildTelegramBlock() {
    if (tgUi || !btnClearAll || !adminPanel) return tgUi;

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

  function buildAiBlock() {
    if (aiUi || !btnClearAll || !adminPanel) return aiUi;

    var card = document.createElement('div');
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
      '<p class="field-hint">Ключ хранится только в Google Apps Script (ScriptProperties) и в браузере не сохраняется. Пустое поле ключа не затирает уже сохранённый.</p>' +
      '<button type="button" class="btn btn-primary btn-block btn-sm" id="aiSave">Сохранить</button>' +
      '<button type="button" class="btn btn-ghost btn-block btn-sm" id="aiTest">Проверить ИИ</button>' +
      '<p class="refresh-note" id="aiNote" aria-live="polite"></p>';

    btnClearAll.parentNode.insertBefore(card, btnClearAll);

    aiUi = {
      card:   card,
      status: card.querySelector('#aiStatus'),
      url:    card.querySelector('#aiUrl'),
      key:    card.querySelector('#aiKey'),
      model:  card.querySelector('#aiModel'),
      prompt: card.querySelector('#aiPrompt'),
      save:   card.querySelector('#aiSave'),
      test:   card.querySelector('#aiTest'),
      note:   card.querySelector('#aiNote')
    };

    /* Значения по умолчанию в полях — не секреты, их можно показать */
    aiUi.url.value = AI_URL_DEFAULT;
    aiUi.model.value = AI_MODEL_DEFAULT;
    aiUi.prompt.value = AI_PROMPT_DEFAULT;

    aiUi.save.addEventListener('click', onAiSave);
    aiUi.test.addEventListener('click', onAiTest);

    updateAiStatus();
    return aiUi;
  }

  function setNote(el, text, kind) {
    if (!el) return;
    el.textContent = text || '';
    el.style.color = kind === 'ok' ? '#1a8f45' : (kind === 'err' ? '#c62828' : '');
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
    var token = tgUi.token.value.trim();
    var chatId = tgUi.chat.value.trim();

    if (!token && !chatId) {
      setNote(tgUi.note, 'Введите токен бота и Chat ID.', 'err');
      return;
    }

    var label = tgUi.save.textContent;
    tgUi.save.disabled = true;
    tgUi.save.textContent = 'Сохраняем…';
    setNote(tgUi.note, '');

    var res = await postAction({ action: 'saveTelegramSettings', token: token, chatId: chatId });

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
    var label = tgUi.test.textContent;
    tgUi.test.disabled = true;
    tgUi.test.textContent = 'Отправляем…';
    setNote(tgUi.note, '');

    var res = await postAction({ action: 'testTelegram' });

    tgUi.test.disabled = false;
    tgUi.test.textContent = label;

    if (res && res.ok) setNote(tgUi.note, 'Тест отправлен — проверьте Telegram.', 'ok');
    else setNote(tgUi.note, 'Не отправлено: ' + ((res && res.error) || 'неизвестная ошибка'), 'err');
  }

  async function onAiSave() {
    if (!aiUi) return;
    var promptText = aiUi.prompt.value.trim();

    var payload = {
      action: 'saveAiSettings',
      aiUrl: aiUi.url.value.trim(),
      aiKey: aiUi.key.value.trim(),
      aiModel: aiUi.model.value.trim(),
      /* Пустое поле → Apps Script сотрёт сохранённый промпт,
         и ИИ будет работать с актуальным промптом по умолчанию. */
      aiSystemPrompt: promptText
    };

    var label = aiUi.save.textContent;
    aiUi.save.disabled = true;
    aiUi.save.textContent = 'Сохраняем…';
    setNote(aiUi.note, '');

    var res = await postAction(payload);

    aiUi.save.disabled = false;
    aiUi.save.textContent = label;

    if (res && res.ok) {
      updateAiStatus();
      aiUi.key.value = '';
      if (!promptText) {
        aiUi.prompt.value = AI_PROMPT_DEFAULT;
      }
      setNote(aiUi.note, aiConfigured ? 'Сохранено — ИИ подключён.' : 'Сохранено. Укажите API-ключ.', 'ok');
    } else {
      setNote(aiUi.note, 'Не сохранено: ' + ((res && res.error) || 'неизвестная ошибка'), 'err');
    }
  }

  async function onAiTest() {
    if (!aiUi) return;
    var label = aiUi.test.textContent;
    aiUi.test.disabled = true;
    aiUi.test.textContent = 'Проверяем…';
    setNote(aiUi.note, '');

    var res = await postAction({ action: 'testAi' }, AI_TIMEOUT);

    aiUi.test.disabled = false;
    aiUi.test.textContent = label;

    if (res && res.ok) setNote(aiUi.note, 'Ответ ИИ: ' + (res.reply || 'ок'), 'ok');
    else setNote(aiUi.note, 'Ошибка: ' + ((res && res.error) || 'неизвестная ошибка'), 'err');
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
  const btnAiChat      = $('btnAiChat');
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
     13. МОДАЛЬНЫЕ ОКНА: ПОДДЕРЖКА И ИИ-КОНСУЛЬТАНТ
     ========================================================= */
  function openModal(id) {
    var m = $(id);
    if (!m) return;
    m.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    if (id === 'aiModal') {
      renderChat();
      setTimeout(function () { var inp = $('aiInput'); if (inp) inp.focus(); }, 200);
    }
  }

  function closeModal(id) {
    var m = $(id);
    if (!m) return;
    m.classList.add('hidden');
    document.body.style.overflow = '';
  }

  if (btnSupport) btnSupport.addEventListener('click', function () { openModal('supportModal'); });
  if (btnSupportBack) btnSupportBack.addEventListener('click', function () { showScreen('home'); });
  if (btnAiChat) btnAiChat.addEventListener('click', function () { openModal('aiModal'); });

  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-close]');
    if (el) closeModal(el.getAttribute('data-close'));
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { closeModal('aiModal'); closeModal('supportModal'); }
  });

  /* --- чат ИИ-консультанта: история в localStorage, максимум 20 сообщений --- */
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
    var t = box.querySelector('.typing');
    if (on && !t) {
      var el = document.createElement('div');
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
    var err = document.createElement('div');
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
    var q = String(text || '').trim();
    if (!q || chatBusy) return;

    chatBusy = true;
    var sendBtn = $('aiSend');
    if (sendBtn) sendBtn.disabled = true;

    chatHistory.push({ role: 'user', content: q });
    saveChat();
    renderChat();

    var inp = $('aiInput');
    if (inp) { inp.value = ''; autoGrow(inp); }

    showTyping(true);

    var res = await postAction({ action: 'aiChat', messages: chatHistory }, AI_TIMEOUT);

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

  var quickBox = $('aiQuick');
  if (quickBox) {
    quickBox.addEventListener('click', function (e) {
      var chip = e.target.closest('[data-q]');
      if (chip) sendChat(chip.getAttribute('data-q'));
    });
  }

  var aiClear = $('aiClear');
  if (aiClear) {
    aiClear.addEventListener('click', function () {
      chatHistory = [];
      saveChat();
      renderChat();
    });
  }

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
      buildAiBlock();
      renderAdmin();
      updateTelegramStatus();
      updateAiStatus();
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
    loadChat();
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
