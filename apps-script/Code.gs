/**
 * ЕГАИС УТМ — мини-API поверх Google Таблицы (Google Apps Script).
 *
 * Установка:
 *   1. Google Таблица → Расширения → Apps Script.
 *   2. Вставить этот файл целиком, сохранить.
 *   3. Deploy → Manage deployments → ✎ → Version: New version → Deploy
 *      (Execute as: Me, Who has access: Anyone).
 *   4. Адрес Web App указан в script.js (DB_URL).
 *
 * API:
 *   GET  /exec → { ok, orders: [...], telegramConfigured: true|false }
 *   POST /exec  { orders: [...] }                 — сохранить список заявок
 *   POST /exec  { action: 'saveTelegramSettings', token, chatId } — сохранить настройки Telegram
 *   POST /exec  { action: 'testTelegram' }        — тестовое сообщение
 *
 * Токен бота и Chat ID хранятся в свойствах скрипта (PropertiesService),
 * в коде и в браузере их нет. Наружу (в doGet) они не возвращаются.
 */

var SHEET_NAME = 'orders';
var HEADERS = ['id', 'address', 'createdAt', 'status', 'acceptedAt'];

var PROP_TOKEN = 'BOT_TOKEN';
var PROP_CHAT  = 'CHAT_ID';

var ADMIN_URL = 'https://aleksandr0202.github.io/egais-utm/#admin';
var TEST_TEXT = '✅ Тест связи ЕГАИС УТМ работает';

/* ---------------------------------------------------------
   doGet / doPost
   --------------------------------------------------------- */

function doGet() {
  return jsonOut({
    ok: true,
    orders: readOrders(),
    telegramConfigured: isTelegramConfigured_()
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
      telegramConfigured: isTelegramConfigured_()
    });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}

/* ---------------------------------------------------------
   Настройки Telegram (PropertiesService)
   --------------------------------------------------------- */

function props_() {
  return PropertiesService.getScriptProperties();
}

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
 * Возвращает { ok: true } или { ok: false, error: '…' }.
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
