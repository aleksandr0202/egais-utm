/**
 * ЕГАИС УТМ — мини-API поверх Google Таблицы (Google Apps Script).
 *
 * Установка:
 *   1. Google Таблица → Расширения → Apps Script.
 *   2. Вставить этот файл целиком, сохранить (Ctrl+S).
 *   3. Deploy → Manage deployments → ✎ → Version: New version → Deploy
 *      (Execute as: Me, Who has access: Anyone).
 *   4. Адрес Web App указан в script.js (DB_URL).
 *
 * API:
 *   GET  /exec → { ok, orders, telegramConfigured, aiConfigured }
 *   POST /exec  { orders: [...] }                 — сохранить список заявок
 *   POST /exec  { action: 'saveTelegramSettings', token, chatId }
 *   POST /exec  { action: 'testTelegram' }
 *   POST /exec  { action: 'saveAiSettings', aiUrl, aiKey, aiModel, aiSystemPrompt }
 *   POST /exec  { action: 'testAi' }
 *   POST /exec  { action: 'aiChat', messages: [{role, content}, ...] }
 *
 * Секреты (BOT_TOKEN, CHAT_ID, AI_KEY) хранятся в PropertiesService
 * и наружу не возвращаются.
 */

var SHEET_NAME = 'orders';
var HEADERS = ['id', 'address', 'createdAt', 'status', 'acceptedAt'];

var PROP_TOKEN = 'BOT_TOKEN';
var PROP_CHAT  = 'CHAT_ID';

var PROP_AI_URL    = 'AI_URL';
var PROP_AI_KEY    = 'AI_KEY';
var PROP_AI_MODEL  = 'AI_MODEL';
var PROP_AI_PROMPT = 'AI_PROMPT';

var AI_URL_DEFAULT   = 'https://foundation-models.api.cloud.ru/v1/chat/completions';
var AI_MODEL_DEFAULT = 'GigaChat/GigaChat-4-708B-A41';

/* Универсальный системный промпт: ИИ-консультант отвечает на любые вопросы,
   а не только по ЕГАИС и УТМ. */
var AI_PROMPT_DEFAULT = 'Ты — вежливый и умный ИИ-консультант на сайте. Отвечай на русском языке, кратко, понятно и по делу на любые вопросы пользователя. Если не знаешь точного ответа — честно скажи об этом. Не ограничивайся темой ЕГАИС и УТМ; при вопросах о сайте и поддержке подскажи обратиться к кнопке «Техническая поддержка».';

var ADMIN_URL = 'https://aleksandr0202.github.io/egais-utm/#admin';
var TEST_TEXT = '✅ Тест связи ЕГАИС УТМ работает';

/* ---------------------------------------------------------
   doGet / doPost
   --------------------------------------------------------- */

function doGet() {
  return jsonOut({
    ok: true,
    orders: readOrders(),
    telegramConfigured: isTelegramConfigured_(),
    aiConfigured: isAiConfigured_()
  });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);

    var raw = (e && e.postData && e.postData.contents) || '';
    var data = {};
    try { data = JSON.parse(raw || '{}'); } catch (err) { data = {}; }
    data = data || {};

    // Настройки Telegram из админ-панели
    if (data.action === 'saveTelegramSettings') return saveTelegramSettings_(data);
    if (data.action === 'testTelegram') return testTelegram_();

    // Настройки ИИ и чат
    if (data.action === 'saveAiSettings') return saveAiSettings_(data);
    if (data.action === 'testAi') return testAi_();
    if (data.action === 'aiChat') return aiChat_(data);

    // Обычное сохранение списка заявок
    if (!Array.isArray(data.orders)) {
      return jsonOut({ ok: false, error: 'Ожидается JSON вида {"orders": [...]}' });
    }

    // 1) Запоминаем id заявок, которые уже были в таблице
    var before = readOrders();
    var oldIds = {};
    for (var i = 0; i < before.length; i++) oldIds[String(before[i].id)] = true;

    // 2) Записываем новый список
    writeOrders(data.orders);

    // 3) Ищем новые заявки со статусом pending
    var after = readOrders();
    var fresh = [];
    for (var j = 0; j < after.length; j++) {
      if (after[j].status === 'pending' && !oldIds[String(after[j].id)]) fresh.push(after[j]);
    }

    // 4) Уведомляем Telegram (ошибки не должны ломать сохранение)
    if (fresh.length) {
      try { notifyNewOrders_(fresh); } catch (errTg) { /* заявка уже сохранена */ }
    }

    return jsonOut({
      ok: true,
      count: data.orders.length,
      orders: after,
      telegramConfigured: isTelegramConfigured_(),
      aiConfigured: isAiConfigured_()
    });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}

/* ---------------------------------------------------------
   PropertiesService
   --------------------------------------------------------- */

function props_() {
  return PropertiesService.getScriptProperties();
}

/* ---------------------------------------------------------
   Telegram (BOT_TOKEN, CHAT_ID)
   --------------------------------------------------------- */

function getTelegramConfig_() {
  var p = props_();
  return {
    token: (p.getProperty(PROP_TOKEN) || '').trim(),
    chatId: (p.getProperty(PROP_CHAT) || '').trim()
  };
}

function isTelegramConfigured_() {
  var c = getTelegramConfig_();
  return !!(c.token && c.chatId);
}

/**
 * Сохранение токена и Chat ID из админ-панели.
 * Пустые значения не затирают уже сохранённые. clear:true — очистить оба.
 */
function saveTelegramSettings_(data) {
  var p = props_();

  if (data.clear === true) {
    p.deleteProperty(PROP_TOKEN);
    p.deleteProperty(PROP_CHAT);
    return jsonOut({ ok: true, telegramConfigured: false, cleared: true });
  }

  var token = data.token == null ? '' : String(data.token).trim();
  var chatId = data.chatId == null ? '' : String(data.chatId).trim();

  if (token) p.setProperty(PROP_TOKEN, token);
  if (chatId) p.setProperty(PROP_CHAT, chatId);

  return jsonOut({ ok: true, telegramConfigured: isTelegramConfigured_() });
}

/** Тестовое сообщение «✅ Тест связи ЕГАИС УТМ работает». */
function testTelegram_() {
  var cfg = getTelegramConfig_();
  if (!cfg.token || !cfg.chatId) {
    return jsonOut({ ok: false, error: 'Telegram не настроен: сохраните токен и Chat ID.' });
  }
  var res = sendTelegram_(cfg.token, cfg.chatId, TEST_TEXT, null);
  if (res.ok) return jsonOut({ ok: true });
  return jsonOut({ ok: false, error: res.error || 'Не удалось отправить сообщение' });
}

/**
 * Отправка сообщения в Telegram.
 * replyMarkup — объект reply_markup (например inline_keyboard) или null.
 */
function sendTelegram_(token, chatId, html, replyMarkup) {
  try {
    var payload = {
      chat_id: chatId,
      text: html,
      parse_mode: 'HTML',
      disable_web_page_preview: true
    };
    if (replyMarkup) payload.reply_markup = replyMarkup;

    var resp = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });

    var code = resp.getResponseCode();
    var body = resp.getContentText();
    var json = null;
    try { json = JSON.parse(body); } catch (err) { json = null; }

    if (code >= 200 && code < 300 && json && json.ok) return { ok: true };
    var desc = (json && json.description) ? json.description : ('HTTP ' + code);
    return { ok: false, error: desc };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

/** Уведомления по новым заявкам. */
function notifyNewOrders_(list) {
  var cfg = getTelegramConfig_();
  if (!cfg.token || !cfg.chatId) return;

  for (var i = 0; i < list.length; i++) {
    var o = list[i] || {};

    var text = '🆕 <b>Новая заявка №' + escapeHtml_(o.id) + '</b>\n' +
               'Адрес: ' + escapeHtml_(o.address) + '\n' +
               'Время: ' + escapeHtml_(formatRu_(o.createdAt));

    var markup = {
      inline_keyboard: [[
        { text: 'Открыть админ-панель', url: ADMIN_URL }
      ]]
    };

    try { sendTelegram_(cfg.token, cfg.chatId, text, markup); } catch (err) { /* не мешаем */ }
  }
}

/** Экранирование HTML для parse_mode: 'HTML' (&, <, >). */
function escapeHtml_(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Время заявки по Москве: дд.мм.гггг ЧЧ:ММ */
function formatRu_(iso) {
  var d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso == null ? '' : iso);
  try {
    return Utilities.formatDate(d, 'Europe/Moscow', 'dd.MM.yyyy HH:mm');
  } catch (err) {
    return d.toISOString();
  }
}

/* ---------------------------------------------------------
   ИИ: ИИ-консультант (Cloud.ru Foundation Models, OpenAI-совместимый API)
   Ключ хранится в ScriptProperties и НЕ возвращается в браузер.
   --------------------------------------------------------- */

function getAiConfig_() {
  var p = props_();
  return {
    url: (p.getProperty(PROP_AI_URL) || '').trim() || AI_URL_DEFAULT,
    key: (p.getProperty(PROP_AI_KEY) || '').trim(),
    model: (p.getProperty(PROP_AI_MODEL) || '').trim() || AI_MODEL_DEFAULT,
    prompt: (p.getProperty(PROP_AI_PROMPT) || '').trim() || AI_PROMPT_DEFAULT
  };
}

function isAiConfigured_() {
  var c = getAiConfig_();
  return !!(c.url && c.key && c.model);
}

/**
 * Сохранение настроек ИИ из админ-панели.
 * Пустой ключ не затирает сохранённый. clear:true — стереть ключ.
 * Пустой системный промпт стирает сохранённый: тогда getAiConfig_()
 * подставит AI_PROMPT_DEFAULT (актуальный универсальный промпт).
 */
function saveAiSettings_(data) {
  var p = props_();

  if (data.clear === true) {
    p.deleteProperty(PROP_AI_KEY);
    return jsonOut({ ok: true, aiConfigured: false, cleared: true });
  }

  var url    = data.aiUrl == null ? '' : String(data.aiUrl).trim();
  var key    = data.aiKey == null ? '' : String(data.aiKey).trim();
  var model  = data.aiModel == null ? '' : String(data.aiModel).trim();
  var prompt = data.aiSystemPrompt == null ? '' : String(data.aiSystemPrompt);

  p.setProperty(PROP_AI_URL, url || AI_URL_DEFAULT);
  p.setProperty(PROP_AI_MODEL, model || AI_MODEL_DEFAULT);

  // Очистка поля «Системный промпт» → сброс на AI_PROMPT_DEFAULT
  if (prompt.trim()) p.setProperty(PROP_AI_PROMPT, prompt.trim());
  else p.deleteProperty(PROP_AI_PROMPT);

  if (key) p.setProperty(PROP_AI_KEY, key);

  return jsonOut({ ok: true, aiConfigured: isAiConfigured_() });
}

/**
 * Вызов Cloud.ru Foundation Models (Chat Completions, OpenAI-совместимый).
 * Возвращает { ok: true, reply: '…' } или { ok: false, error: 'HTTP …: …' }.
 */
function callAi_(messages) {
  var cfg = getAiConfig_();
  if (!cfg.key) {
    return { ok: false, error: 'API-ключ не сохранён' };
  }

  var body = {
    model: cfg.model,
    messages: messages,
    max_tokens: 2500,
    temperature: 0.5,
    presence_penalty: 0,
    top_p: 0.95
  };

  try {
    var resp = UrlFetchApp.fetch(cfg.url, {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + cfg.key },
      payload: JSON.stringify(body),
      muteHttpExceptions: true
    });

    var code = resp.getResponseCode();
    var text = resp.getContentText();

    if (code < 200 || code >= 300) {
      return { ok: false, error: 'HTTP ' + code + ': ' + String(text).slice(0, 500) };
    }

    var json = null;
    try { json = JSON.parse(text); } catch (err) { json = null; }

    var reply = '';
    if (json && json.choices && json.choices.length) {
      var c0 = json.choices[0];
      if (c0 && c0.message && typeof c0.message.content === 'string') reply = c0.message.content;
      else if (c0 && typeof c0.text === 'string') reply = c0.text;
    }

    if (!reply) {
      return { ok: false, error: 'Пустой ответ модели: ' + String(text).slice(0, 300) };
    }

    return { ok: true, reply: String(reply).trim() };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

/** Короткий тестовый запрос к ИИ. */
function testAi_() {
  var cfg = getAiConfig_();
  if (!cfg.key) {
    return jsonOut({ ok: false, error: 'API-ключ не сохранён: введите его и нажмите «Сохранить».' });
  }

  var res = callAi_([
    { role: 'system', content: cfg.prompt },
    { role: 'user', content: 'Ответь одним коротким предложением: проверка связи, назови себя.' }
  ]);

  if (res.ok) return jsonOut({ ok: true, reply: res.reply });
  return jsonOut({ ok: false, error: res.error });
}

/** Чат: принимает историю сообщений от клиента, добавляет системный промпт. */
function aiChat_(data) {
  var cfg = getAiConfig_();
  if (!cfg.key) {
    return jsonOut({ ok: false, error: 'ИИ не настроен: в админ-панели укажите API-ключ.' });
  }

  var incoming = Array.isArray(data.messages) ? data.messages : [];
  var clean = [];
  for (var i = 0; i < incoming.length; i++) {
    var m = incoming[i] || {};
    var role = String(m.role || '');
    if (role !== 'user' && role !== 'assistant') continue;
    var content = String(m.content == null ? '' : m.content).slice(0, 4000);
    if (!content) continue;
    clean.push({ role: role, content: content });
  }

  if (!clean.length) return jsonOut({ ok: false, error: 'Пустое сообщение' });

  var messages = [{ role: 'system', content: cfg.prompt }].concat(clean.slice(-20));
  var res = callAi_(messages);

  if (res.ok) return jsonOut({ ok: true, reply: res.reply });
  return jsonOut({ ok: false, error: res.error });
}

/* ---------------------------------------------------------
   Лист orders
   --------------------------------------------------------- */

/** Лист 'orders' с шапкой; создаётся при первом обращении. */
function getSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
    // Текстовый формат для id, дат и статуса — чтобы "0001" не превращалось в 1
    sh.getRange('A:A').setNumberFormat('@');
    sh.getRange('C:C').setNumberFormat('@');
    sh.getRange('E:E').setNumberFormat('@');
  }
  return sh;
}

function readOrders() {
  var sh = getSheet();
  var values = sh.getDataRange().getValues();
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    if (!r[0] && !r[1]) continue;

    var id = String(r[0] == null ? '' : r[0]).replace(/^\s+|\s+$/g, '');
    if (id && id.length < 4 && /^\d+$/.test(id)) id = ('0000' + id).slice(-4);

    var o = {
      id: id,
      address: String(r[1] == null ? '' : r[1]),
      createdAt: toIso(r[2]),
      status: String(r[3] || 'pending') === 'accepted' ? 'accepted' : 'pending'
    };
    var acc = toIso(r[4]);
    if (acc && o.status === 'accepted') o.acceptedAt = acc;

    out.push(o);
  }
  return out;
}

function writeOrders(list) {
  var sh = getSheet();
  var rows = [];
  for (var i = 0; i < list.length; i++) {
    var o = list[i] || {};
    var id = String(o.id == null ? '' : o.id);
    if (id.length < 4 && /^\d+$/.test(id)) id = ('0000' + id).slice(-4);

    rows.push([
      id,
      String(o.address == null ? '' : o.address),
      toIso(o.createdAt),
      o.status === 'accepted' ? 'accepted' : 'pending',
      o.status === 'accepted' ? toIso(o.acceptedAt) : ''
    ]);
  }

  var last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, HEADERS.length).clearContent();
  if (rows.length) sh.getRange(2, 1, rows.length, HEADERS.length).setValues(rows);
}

/** Date → ISO-строка; строка → строка (если это дата — приводится к ISO). */
function toIso(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : v.toISOString();
  if (v == null || v === '') return '';
  var s = String(v);
  var d = new Date(s);
  return isNaN(d.getTime()) ? s : d.toISOString();
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
