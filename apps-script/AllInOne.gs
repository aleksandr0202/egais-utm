/**
 * ЕГАИС Cloud — Apps Script: ВСЁ В ОДНОМ ФАЙЛЕ.
 * Ядро (маршруты, флаги) · авторизация админа · заявки · Telegram ·
 * ИИ-консультант · согласия ПДн · магазин (товары, фото на Диск, заказы,
 * оплата) · личные кабинеты клиентов · заказы устройства.
 *
 * Установка: в Apps Script удали ВСЕ файлы, кроме Code.gs, и вставь этот
 * текст в Code.gs целиком. Затем Ctrl+S → Deploy → Manage deployments →
 * ✎ → Version: New version → Deploy.
 */

/* =========================================================
   1. КОНСТАНТЫ
   ========================================================= */

var SHEET_NAME = 'orders';
var HEADERS = ['id', 'address', 'createdAt', 'status', 'acceptedAt', 'clientId'];

var SHEET_CONSENTS = 'consents';
var CONSENT_HEADERS = ['id', 'acceptedAt', 'version', 'ip', 'country', 'city', 'region',
  'model', 'browser', 'os', 'lang', 'screen', 'timezone', 'lat', 'lon', 'page'];

var SHEET_PRODUCTS = 'products';
var PRODUCT_HEADERS = ['id', 'name', 'price', 'oldPrice', 'rating', 'reviews', 'stock',
  'emoji', 'color', 'image', 'createdAt', 'description', 'images'];
var PRODUCT_MAX_IMAGES = 8;
var PRODUCT_DESC_MAX = 2000;

var SHEET_SHOP_ORDERS = 'shopOrders';
var SHOP_ORDER_HEADERS = ['id', 'createdAt', 'phone', 'card', 'total', 'items', 'status', 'paidAt', 'clientId'];
var SHOP_ORDER_NAME_COL = 10;

var SHEET_CLIENTS = 'clients';
var CLIENT_HEADERS = ['id', 'clientId', 'name', 'phone', 'createdAt'];

var SHOP_IMG_FOLDER = 'egais-shop-images';
var PROP_IMG_FOLDER = 'SHOP_IMG_FOLDER_ID';
var PROP_PAY_URL = 'SHOP_PAY_URL';
var SITE_URL = 'https://aleksandr0202.github.io/egais-utm/';

var PROP_TOKEN = 'BOT_TOKEN';
var PROP_CHAT = 'CHAT_ID';
var PROP_AI_URL = 'AI_URL';
var PROP_AI_KEY = 'AI_KEY';
var PROP_AI_MODEL = 'AI_MODEL';
var PROP_AI_PROMPT = 'AI_PROMPT';
var PROP_CLOUD_UTM = 'CLOUD_UTM_ACTIVE';
var PROP_MAINTENANCE = 'MAINTENANCE_MODE';
var PROP_DARK = 'DARK_THEME';
var PROP_PWD_HASH = 'ADMIN_PASSWORD_HASH';
var PWD_SALT = 'egais-utm-2026';

/* SHA-256 от (PWD_SALT + пароль по умолчанию). Пароль в файле не хранится. */
var DEFAULT_PWD_HASH = 'a63eaf534fcc300e9b90ef5505ebe43b8991af29d0856011f90fbc5a43f6a662';

var SESSION_PREFIX = 'SESSION_';
var SESSION_TTL_MS = 12 * 60 * 60 * 1000;
var LOGIN_MAX_FAILS = 5;
var LOGIN_WINDOW_SEC = 60;

var ADMIN_URL = 'https://aleksandr0202.github.io/egais-utm/#admin';
var TEST_TEXT = '✅ Тест связи ЕГАИС УТМ работает';
var AI_URL_DEFAULT = 'https://foundation-models.api.cloud.ru/v1/chat/completions';
var AI_MODEL_DEFAULT = 'GigaChat/GigaChat-4-708B-A41';
var AI_PROMPT_DEFAULT = 'Ты — вежливый и умный ИИ-консультант на сайте. Отвечай на русском языке, кратко, понятно и по делу на любые вопросы пользователя. Если не знаешь точного ответа — честно скажи об этом. Не ограничивайся темой ЕГАИС и УТМ; при вопросах о сайте и поддержке подскажи обратиться к кнопке «Техническая поддержка».';

/* =========================================================
   2. ЯДРО: doGet / doPost
   ========================================================= */

function doGet() {
  return jsonOut({
    ok: true,
    orders: readOrders(),
    telegramConfigured: isTelegramConfigured_(),
    aiConfigured: isAiConfigured_(),
    cloudUtmActive: isCloudUtmActive_(),
    maintenanceMode: isMaintenanceMode_(),
    darkTheme: isDarkTheme_()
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
    var action = String(data.action || '');

    /* Публичные действия */
    if (action === 'adminLogin') return adminLogin_(data);
    if (action === 'adminCheck') return jsonOut(isSessionValid_(data.session) ? { ok: true } : { ok: false, error: 'NO_ACCESS' });
    if (action === 'adminLogout') { dropSession_(data.session); return jsonOut({ ok: true }); }
    if (action === 'createOrder') return createOrder_(data);
    if (action === 'saveConsent') return saveConsent_(data);
    if (action === 'listProducts') return listProducts_();
    if (action === 'createShopOrder') return createShopOrder_(data);
    if (action === 'createShopOrderClient') return createShopOrderClient_(data);
    if (action === 'shopOrderStatus') return shopOrderStatus_(data);
    if (action === 'shopOrderReturn') return shopOrderReturn_(data);
    if (action === 'registerClient') return registerClient_(data);
    if (action === 'getClient') return getClient_(data);
    if (action === 'shopOrdersByClient') return shopOrdersByClient_(data);
    if (action === 'aiChat') return aiChat_(data);

    /* Действия админ-панели — только с токеном сессии */
    if (action) {
      if (!isSessionValid_(data.session)) return jsonOut({ ok: false, error: 'NO_ACCESS' });
      if (action === 'listConsents') return listConsents_();
      if (action === 'saveProduct') return saveProduct_(data);
      if (action === 'deleteProduct') return deleteProduct_(data);
      if (action === 'listShopOrders') return listShopOrders_();
      if (action === 'listShopOrdersClient') return listShopOrdersClient_();
      if (action === 'setShopOrderStatus') return setShopOrderStatus_(data);
      if (action === 'saveShopPayUrl') return saveShopPayUrl_(data);
      if (action === 'acceptOrder') return acceptOrder_(data);
      if (action === 'clearOrders') return clearOrders_(data);
      if (action === 'saveTelegramSettings') return saveTelegramSettings_(data);
      if (action === 'testTelegram') return testTelegram_(data);
      if (action === 'saveAiSettings') return saveAiSettings_(data);
      if (action === 'testAi') return testAi_(data);
      if (action === 'saveCloudUtmStatus') return saveCloudUtmStatus_(data);
      if (action === 'saveMaintenanceMode') return saveMaintenanceMode_(data);
      if (action === 'saveDarkTheme') return saveDarkTheme_(data);
      if (action === 'changePassword') return changePassword_(data);
      return jsonOut({ ok: false, error: 'Неизвестное действие: ' + action });
    }
    return jsonOut({ ok: false, error: 'Не указано действие' });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}

function props_() { return PropertiesService.getScriptProperties(); }

function isCloudUtmActive_() {
  var v = String(props_().getProperty(PROP_CLOUD_UTM) || '').trim().toLowerCase();
  return !(v === 'false' || v === '0' || v === 'no');
}

function saveCloudUtmStatus_(data) {
  var active = data.active === true || data.active === 'true';
  props_().setProperty(PROP_CLOUD_UTM, active ? 'true' : 'false');
  return jsonOut({ ok: true, cloudUtmActive: isCloudUtmActive_(), maintenanceMode: isMaintenanceMode_(), darkTheme: isDarkTheme_() });
}

function isMaintenanceMode_() {
  var v = String(props_().getProperty(PROP_MAINTENANCE) || '').trim().toLowerCase();
  return v === 'true' || v === '1' || v === 'yes';
}

function saveMaintenanceMode_(data) {
  var enabled = data.enabled === true || data.enabled === 'true';
  props_().setProperty(PROP_MAINTENANCE, enabled ? 'true' : 'false');
  return jsonOut({ ok: true, maintenanceMode: isMaintenanceMode_(), cloudUtmActive: isCloudUtmActive_(), darkTheme: isDarkTheme_() });
}

function isDarkTheme_() {
  var v = String(props_().getProperty(PROP_DARK) || '').trim().toLowerCase();
  return v === 'true' || v === '1' || v === 'yes';
}

function saveDarkTheme_(data) {
  var enabled = data.enabled === true || data.enabled === 'true';
  props_().setProperty(PROP_DARK, enabled ? 'true' : 'false');
  return jsonOut({ ok: true, darkTheme: isDarkTheme_(), maintenanceMode: isMaintenanceMode_(), cloudUtmActive: isCloudUtmActive_() });
}

function toIso(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : v.toISOString();
  if (v == null || v === '') return '';
  var s = String(v);
  var d = new Date(s);
  return isNaN(d.getTime()) ? s : d.toISOString();
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* =========================================================
   3. АВТОРИЗАЦИЯ АДМИНИСТРАТОРА
   ========================================================= */

function sha256Hex_(text) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text), Utilities.Charset.UTF_8);
  var out = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
    out += (b < 16 ? '0' : '') + b.toString(16);
  }
  return out;
}

function adminHash_() { return String(props_().getProperty(PROP_PWD_HASH) || '').trim() || DEFAULT_PWD_HASH; }

function isPasswordOk_(pwd) {
  if (!pwd) return false;
  return sha256Hex_(PWD_SALT + String(pwd)) === adminHash_();
}

function loginFails_() {
  var n = parseInt(CacheService.getScriptCache().get('login_fails') || '0', 10);
  return isNaN(n) ? 0 : n;
}

function loginFailRegister_() { CacheService.getScriptCache().put('login_fails', String(loginFails_() + 1), LOGIN_WINDOW_SEC); }
function loginFailsReset_() { CacheService.getScriptCache().remove('login_fails'); }

function createSession_() {
  var p = props_();
  var token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  p.setProperty(SESSION_PREFIX + token, String(Date.now() + SESSION_TTL_MS));
  try {
    var all = p.getProperties();
    var now = Date.now();
    for (var k in all) if (k.indexOf(SESSION_PREFIX) === 0 && Number(all[k]) < now) p.deleteProperty(k);
  } catch (e) {}
  return token;
}

function isSessionValid_(session) {
  var token = String(session == null ? '' : session).trim();
  if (!token) return false;
  var v = props_().getProperty(SESSION_PREFIX + token);
  return !!v && Number(v) > Date.now();
}

function dropSession_(session) {
  var token = String(session == null ? '' : session).trim();
  if (token) props_().deleteProperty(SESSION_PREFIX + token);
}

function dropAllSessions_() {
  var p = props_();
  var all = p.getProperties();
  for (var k in all) if (k.indexOf(SESSION_PREFIX) === 0) p.deleteProperty(k);
}

function adminLogin_(data) {
  if (loginFails_() >= LOGIN_MAX_FAILS) {
    return jsonOut({ ok: false, error: 'Слишком много попыток входа. Повторите через минуту.' });
  }
  var pwd = data.password == null ? '' : String(data.password);
  if (!isPasswordOk_(pwd)) {
    loginFailRegister_();
    return jsonOut({ ok: false, error: 'Неверный пароль' });
  }
  loginFailsReset_();
  return jsonOut({
    ok: true,
    token: createSession_(),
    expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
    cloudUtmActive: isCloudUtmActive_(),
    maintenanceMode: isMaintenanceMode_(),
    darkTheme: isDarkTheme_()
  });
}

function changePassword_(data) {
  var oldPwd = data.oldPassword == null ? '' : String(data.oldPassword);
  var newPwd = data.newPassword == null ? '' : String(data.newPassword);
  if (!isPasswordOk_(oldPwd)) return jsonOut({ ok: false, error: 'Текущий пароль указан неверно' });
  if (newPwd.length < 6) return jsonOut({ ok: false, error: 'Новый пароль должен быть не короче 6 символов' });
  props_().setProperty(PROP_PWD_HASH, sha256Hex_(PWD_SALT + newPwd));
  dropAllSessions_();
  return jsonOut({ ok: true, relogin: true });
}

/* =========================================================
   4. ЗАЯВКИ (лист orders)
   ========================================================= */

function getSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.getRange('A:A').setNumberFormat('@');
    sh.getRange('C:C').setNumberFormat('@');
    sh.getRange('E:E').setNumberFormat('@');
    return sh;
  }
  var head = sh.getRange(1, 1, 1, HEADERS.length).getValues()[0];
  if (String(head[HEADERS.length - 1] || '') === '') {
    sh.getRange(1, HEADERS.length).setValue(HEADERS[HEADERS.length - 1]).setFontWeight('bold');
  }
  return sh;
}

function readOrders() {
  var values = getSheet().getDataRange().getValues();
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
      status: String(r[3] || 'pending') === 'accepted' ? 'accepted' : 'pending',
      clientId: r.length > 5 ? String(r[5] == null ? '' : r[5]) : ''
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
      o.status === 'accepted' ? toIso(o.acceptedAt) : '',
      String(o.clientId == null ? '' : o.clientId)
    ]);
  }
  var last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, HEADERS.length).clearContent();
  if (rows.length) sh.getRange(2, 1, rows.length, HEADERS.length).setValues(rows);
}

function nextOrderId_(list) {
  var max = 0;
  for (var i = 0; i < list.length; i++) {
    var n = parseInt(list[i] && list[i].id, 10);
    if (!isNaN(n) && n > max) max = n;
  }
  return ('0000' + (max + 1)).slice(-4);
}

function createOrder_(data) {
  var address = String(data.address == null ? '' : data.address).trim().slice(0, 300);
  if (address.length < 5) return jsonOut({ ok: false, error: 'Укажите адрес организации (не короче 5 символов)' });
  var clientId = String(data.clientId == null ? '' : data.clientId).trim().slice(0, 80);
  var orders = readOrders();

  if (clientId) {
    for (var i = 0; i < orders.length; i++) {
      if (orders[i].clientId && orders[i].clientId === clientId) {
        return jsonOut({ ok: true, order: orders[i], duplicate: true,
          cloudUtmActive: isCloudUtmActive_(), maintenanceMode: isMaintenanceMode_(), darkTheme: isDarkTheme_() });
      }
    }
  }

  var createdAt = '';
  if (data.createdAt) {
    var d = new Date(data.createdAt);
    if (!isNaN(d.getTime())) createdAt = d.toISOString();
  }
  if (!createdAt) createdAt = new Date().toISOString();

  var order = { id: nextOrderId_(orders), address: address, createdAt: createdAt, status: 'pending', clientId: clientId };
  orders.push(order);
  writeOrders(orders);

  try { notifyNewOrders_([order]); } catch (errTg) {}

  return jsonOut({ ok: true, order: order, cloudUtmActive: isCloudUtmActive_(), maintenanceMode: isMaintenanceMode_(), darkTheme: isDarkTheme_() });
}

function acceptOrder_(data) {
  var id = String(data.id == null ? '' : data.id).trim();
  if (!id) return jsonOut({ ok: false, error: 'Не указан номер заявки' });
  var orders = readOrders();
  var found = null;
  for (var i = 0; i < orders.length; i++) {
    if (orders[i].id === id) {
      if (orders[i].status !== 'accepted') { orders[i].status = 'accepted'; orders[i].acceptedAt = new Date().toISOString(); }
      found = orders[i];
      break;
    }
  }
  if (!found) return jsonOut({ ok: false, error: 'Заявка №' + id + ' не найдена' });
  writeOrders(orders);
  return jsonOut({ ok: true, order: found, orders: readOrders(),
    cloudUtmActive: isCloudUtmActive_(), maintenanceMode: isMaintenanceMode_(), darkTheme: isDarkTheme_() });
}

function clearOrders_() {
  writeOrders([]);
  return jsonOut({ ok: true, orders: [],
    cloudUtmActive: isCloudUtmActive_(), maintenanceMode: isMaintenanceMode_(), darkTheme: isDarkTheme_() });
}

/* =========================================================
   5. TELEGRAM
   ========================================================= */

function getTelegramConfig_() {
  var p = props_();
  return { token: (p.getProperty(PROP_TOKEN) || '').trim(), chatId: (p.getProperty(PROP_CHAT) || '').trim() };
}

function isTelegramConfigured_() {
  var c = getTelegramConfig_();
  return !!(c.token && c.chatId);
}

function saveTelegramSettings_(data) {
  var p = props_();
  if (data.clear === true) {
    p.deleteProperty(PROP_TOKEN);
    p.deleteProperty(PROP_CHAT);
    return jsonOut({ ok: true, telegramConfigured: false, cleared: true });
  }
  var botToken = data.botToken != null ? String(data.botToken).trim() : (data.token != null ? String(data.token).trim() : '');
  var chatId = data.chatId == null ? '' : String(data.chatId).trim();
  if (botToken) p.setProperty(PROP_TOKEN, botToken);
  if (chatId) p.setProperty(PROP_CHAT, chatId);
  return jsonOut({ ok: true, telegramConfigured: isTelegramConfigured_() });
}

function testTelegram_() {
  var cfg = getTelegramConfig_();
  if (!cfg.token || !cfg.chatId) return jsonOut({ ok: false, error: 'Telegram не настроен: сохраните токен и Chat ID.' });
  var res = sendTelegram_(cfg.token, cfg.chatId, TEST_TEXT, null);
  if (res.ok) return jsonOut({ ok: true });
  return jsonOut({ ok: false, error: res.error || 'Не удалось отправить сообщение' });
}

function sendTelegram_(token, chatId, html, replyMarkup) {
  try {
    var payload = { chat_id: chatId, text: html, parse_mode: 'HTML', disable_web_page_preview: true };
    if (replyMarkup) payload.reply_markup = replyMarkup;
    var resp = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
      method: 'post', contentType: 'application/json', payload: JSON.stringify(payload), muteHttpExceptions: true
    });
    var code = resp.getResponseCode();
    var json = null;
    try { json = JSON.parse(resp.getContentText()); } catch (err) { json = null; }
    if (code >= 200 && code < 300 && json && json.ok) return { ok: true };
    return { ok: false, error: (json && json.description) ? json.description : ('HTTP ' + code) };
  } catch (err) { return { ok: false, error: String(err) }; }
}

function notifyNewOrders_(list) {
  var cfg = getTelegramConfig_();
  if (!cfg.token || !cfg.chatId) return;
  for (var i = 0; i < list.length; i++) {
    var o = list[i] || {};
    var text = '🆕 <b>Новая заявка №' + escapeHtml_(o.id) + '</b>\n' +
               'Адрес: ' + escapeHtml_(o.address) + '\n' +
               'Время: ' + escapeHtml_(formatRu_(o.createdAt));
    var markup = { inline_keyboard: [[ { text: 'Открыть админ-панель', url: ADMIN_URL } ]] };
    try { sendTelegram_(cfg.token, cfg.chatId, text, markup); } catch (err) {}
  }
}

function escapeHtml_(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function formatRu_(iso) {
  var d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso == null ? '' : iso);
  try { return Utilities.formatDate(d, 'Europe/Moscow', 'dd.MM.yyyy HH:mm'); }
  catch (err) { return d.toISOString(); }
}

/* =========================================================
   6. ИИ-КОНСУЛЬТАНТ (Cloud.ru Foundation Models)
   ========================================================= */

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

function saveAiSettings_(data) {
  var p = props_();
  if (data.clear === true) { p.deleteProperty(PROP_AI_KEY); return jsonOut({ ok: true, aiConfigured: false, cleared: true }); }
  var url = data.aiUrl == null ? '' : String(data.aiUrl).trim();
  var key = data.aiKey == null ? '' : String(data.aiKey).trim();
  var model = data.aiModel == null ? '' : String(data.aiModel).trim();
  var prompt = data.aiSystemPrompt == null ? '' : String(data.aiSystemPrompt);
  p.setProperty(PROP_AI_URL, url || AI_URL_DEFAULT);
  p.setProperty(PROP_AI_MODEL, model || AI_MODEL_DEFAULT);
  if (prompt.trim()) p.setProperty(PROP_AI_PROMPT, prompt.trim()); else p.deleteProperty(PROP_AI_PROMPT);
  if (key) p.setProperty(PROP_AI_KEY, key);
  return jsonOut({ ok: true, aiConfigured: isAiConfigured_() });
}

function callAi_(messages) {
  var cfg = getAiConfig_();
  if (!cfg.key) return { ok: false, error: 'API-ключ не сохранён' };
  var body = { model: cfg.model, messages: messages, max_tokens: 2500, temperature: 0.5, presence_penalty: 0, top_p: 0.95 };
  try {
    var resp = UrlFetchApp.fetch(cfg.url, {
      method: 'post', contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + cfg.key },
      payload: JSON.stringify(body), muteHttpExceptions: true
    });
    var code = resp.getResponseCode();
    var text = resp.getContentText();
    if (code < 200 || code >= 300) return { ok: false, error: 'HTTP ' + code + ': ' + String(text).slice(0, 500) };
    var json = null;
    try { json = JSON.parse(text); } catch (err) { json = null; }
    var reply = '';
    if (json && json.choices && json.choices.length) {
      var c0 = json.choices[0];
      if (c0 && c0.message && typeof c0.message.content === 'string') reply = c0.message.content;
      else if (c0 && typeof c0.text === 'string') reply = c0.text;
    }
    if (!reply) return { ok: false, error: 'Пустой ответ модели: ' + String(text).slice(0, 300) };
    return { ok: true, reply: String(reply).trim() };
  } catch (err) { return { ok: false, error: String(err) }; }
}

function testAi_() {
  var cfg = getAiConfig_();
  if (!cfg.key) return jsonOut({ ok: false, error: 'API-ключ не сохранён: введите его и нажмите «Сохранить».' });
  var res = callAi_([
    { role: 'system', content: cfg.prompt },
    { role: 'user', content: 'Ответь одним коротким предложением: проверка связи, назови себя.' }
  ]);
  if (res.ok) return jsonOut({ ok: true, reply: res.reply });
  return jsonOut({ ok: false, error: res.error });
}

function aiChat_(data) {
  var cfg = getAiConfig_();
  if (!cfg.key) return jsonOut({ ok: false, error: 'ИИ не настроен: в админ-панели укажите API-ключ.' });
  var incoming = Array.isArray(data.messages) ? data.messages : [];
  var clean = [];
  for (var i = 0; i < incoming.length; i++) {
    var m = incoming[i] || {};
    var role = String(m.role || '');
    if (role !== 'user' && role !== 'assistant') continue;
    var content = String(m.content == null ? '' : m.content).slice(0, 4000);
    if (content) clean.push({ role: role, content: content });
  }
  if (!clean.length) return jsonOut({ ok: false, error: 'Пустое сообщение' });
  var res = callAi_([{ role: 'system', content: cfg.prompt }].concat(clean.slice(-20)));
  if (res.ok) return jsonOut({ ok: true, reply: res.reply });
  return jsonOut({ ok: false, error: res.error });
}

/* =========================================================
   7. СОГЛАСИЯ ПДн (лист consents)
   ========================================================= */

function getConsentSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_CONSENTS);
  if (!sh) {
    sh = ss.insertSheet(SHEET_CONSENTS);
    sh.getRange(1, 1, 1, CONSENT_HEADERS.length).setValues([CONSENT_HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  sh.getRange('A:A').setNumberFormat('@');
  sh.getRange('B:B').setNumberFormat('@');
  return sh;
}

function saveConsent_(data) {
  var sh = getConsentSheet_();
  var id = ('000' + Math.max(sh.getLastRow(), 1)).slice(-4);
  sh.appendRow([
    id, new Date().toISOString(),
    String(data.version == null ? '1' : data.version).slice(0, 20),
    String(data.ip == null ? '' : data.ip).slice(0, 60),
    String(data.country == null ? '' : data.country).slice(0, 80),
    String(data.city == null ? '' : data.city).slice(0, 120),
    String(data.region == null ? '' : data.region).slice(0, 120),
    String(data.model == null ? '' : data.model).slice(0, 120),
    String(data.browser == null ? '' : data.browser).slice(0, 160),
    String(data.os == null ? '' : data.os).slice(0, 120),
    String(data.lang == null ? '' : data.lang).slice(0, 40),
    String(data.screen == null ? '' : data.screen).slice(0, 40),
    String(data.timezone == null ? '' : data.timezone).slice(0, 60),
    data.lat == null ? '' : String(data.lat),
    data.lon == null ? '' : String(data.lon),
    String(data.page == null ? '' : data.page).slice(0, 200)
  ]);
  return jsonOut({ ok: true, id: id, count: sh.getLastRow() - 1 });
}

function listConsents_() {
  var values = getConsentSheet_().getDataRange().getValues();
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    if (!r[0] && !r[1]) continue;
    out.push({
      id: String(r[0]), acceptedAt: toIso(r[1]), version: String(r[2]), ip: String(r[3]),
      country: String(r[4]), city: String(r[5]), region: String(r[6]), model: String(r[7]),
      browser: String(r[8]), os: String(r[9]), lang: String(r[10]), screen: String(r[11]),
      timezone: String(r[12]), lat: String(r[13]), lon: String(r[14]), page: String(r[15])
    });
  }
  return jsonOut({ ok: true, consents: out, count: out.length });
}

/* =========================================================
   8. «ОПАСНЫЕ» ЗНАЧЕНИЯ В ЯЧЕЙКАХ (телефон и т. п.)
   ========================================================= */

/** Префикс-апостроф: таблица сохранит строку как текст, а не как формулу. */
function textCell_(s) {
  return "'" + String(s == null ? '' : s);
}

/** Значение ячейки — текст; ошибки таблицы (#ERROR! и др.) превращаем в пусто. */
function cleanCell_(v) {
  var s = String(v == null ? '' : v).trim();
  if (/^#[A-ZА-Я!]+[!?]?$/i.test(s)) return '';
  if (s.indexOf('#ERROR') === 0 || s.indexOf('#NAME') === 0 || s.indexOf('#VALUE') === 0 || s.indexOf('#REF') === 0) return '';
  if (s.charAt(0) === "'") s = s.slice(1);
  return s;
}

/* =========================================================
   9. МАГАЗИН: ТОВАРЫ И ФОТО НА ДИСК
   ========================================================= */

function getProductsSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_PRODUCTS);
  if (!sh) {
    sh = ss.insertSheet(SHEET_PRODUCTS);
    sh.getRange(1, 1, 1, PRODUCT_HEADERS.length).setValues([PRODUCT_HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.getRange('A:A').setNumberFormat('@');
    return sh;
  }
  var need = PRODUCT_HEADERS.length;
  var lastCol = Math.max(sh.getLastColumn(), need);
  var head = sh.getRange(1, 1, 1, lastCol).getValues()[0];
  var fix = false;
  for (var i = 0; i < need; i++) if (!String(head[i] || '').trim()) { head[i] = PRODUCT_HEADERS[i]; fix = true; }
  if (fix) sh.getRange(1, 1, 1, need).setValues([head.slice(0, need)]).setFontWeight('bold');
  return sh;
}

function parseImages_(v, main) {
  var out = [];
  var s = String(v == null ? '' : v).trim();
  if (s) {
    try {
      var arr = JSON.parse(s);
      if (Array.isArray(arr)) for (var i = 0; i < arr.length; i++) {
        var u = String(arr[i] == null ? '' : arr[i]).trim();
        if (u) out.push(u);
      }
    } catch (e) {}
  }
  var m = String(main == null ? '' : main).trim();
  if (m && out.indexOf(m) === -1) out.unshift(m);
  return out.slice(0, PRODUCT_MAX_IMAGES);
}

function readProducts_() {
  var values = getProductsSheet_().getDataRange().getValues();
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    if (!r[0] && !r[1]) continue;
    out.push({
      id: String(r[0]), name: String(r[1] == null ? '' : r[1]),
      price: Number(r[2]) || 0, oldPrice: Number(r[3]) || 0,
      rating: Number(r[4]) || 0, reviews: Number(r[5]) || 0, stock: Number(r[6]) || 0,
      emoji: String(r[7] == null ? '' : r[7]),
      color: String(r[8] == null || r[8] === '' ? '#e8f1fb' : r[8]),
      image: String(r[9] == null ? '' : r[9]),
      createdAt: toIso(r[10]),
      description: String(r[11] == null ? '' : r[11]),
      images: parseImages_(r[12], r[9])
    });
  }
  return out;
}

function getShopImgFolder_() {
  var p = props_();
  var id = String(p.getProperty(PROP_IMG_FOLDER) || '').trim();
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var it = DriveApp.getFoldersByName(SHOP_IMG_FOLDER);
  var f = it.hasNext() ? it.next() : DriveApp.createFolder(SHOP_IMG_FOLDER);
  try { p.setProperty(PROP_IMG_FOLDER, f.getId()); } catch (e) {}
  return f;
}

function saveImageToDrive_(dataUrl, name) {
  try {
    var m = /^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i.exec(String(dataUrl || ''));
    if (!m) return { ok: false, error: 'Неверный формат картинки' };
    var bytes = Utilities.base64Decode(m[2]);
    if (bytes.length > 3 * 1024 * 1024) return { ok: false, error: 'Картинка слишком большая (больше 3 МБ)' };
    var ext = m[1].indexOf('png') !== -1 ? 'png' : (m[1].indexOf('webp') !== -1 ? 'webp' : 'jpg');
    var base = String(name || 'product').replace(/[^\wа-яА-ЯёЁ -]/g, '').trim().slice(0, 40) || 'product';
    var file = getShopImgFolder_().createFile(Utilities.newBlob(bytes, m[1], base + '-' + Date.now() + '.' + ext));
    try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (eShare) {}
    return { ok: true, url: 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=1000' };
  } catch (err) { return { ok: false, error: String(err) }; }
}

function saveImagesToDrive_(arr, name) {
  var out = [];
  var list = Array.isArray(arr) ? arr : [];
  for (var i = 0; i < list.length && out.length < PRODUCT_MAX_IMAGES; i++) {
    var s = String(list[i] == null ? '' : list[i]).trim();
    if (!s) continue;
    if (s.indexOf('data:image/') === 0) {
      var up = saveImageToDrive_(s, name);
      if (!up.ok) return { ok: false, error: up.error || 'Не удалось сохранить картинку' };
      out.push(up.url);
    } else if (/^https?:\/\//i.test(s)) out.push(s.slice(0, 500));
  }
  return { ok: true, images: out };
}

function listProducts_() {
  var list = readProducts_();
  return jsonOut({ ok: true, products: list, count: list.length, payUrl: getShopPayUrl_() });
}

function saveProduct_(data) {
  var name = String(data.name == null ? '' : data.name).trim().slice(0, 200);
  if (name.length < 2) return jsonOut({ ok: false, error: 'Укажите название товара' });
  var price = Math.max(0, Number(data.price) || 0);
  if (!price) return jsonOut({ ok: false, error: 'Укажите цену товара' });

  var rawImage = String(data.image == null ? '' : data.image);
  var imageUrl = '';
  if (rawImage.indexOf('data:image/') === 0) {
    var up = saveImageToDrive_(rawImage, name);
    if (!up.ok) return jsonOut({ ok: false, error: up.error || 'Не удалось сохранить картинку' });
    imageUrl = up.url;
  } else imageUrl = rawImage.slice(0, 500);

  var gal = saveImagesToDrive_(data.images, name);
  if (!gal.ok) return jsonOut({ ok: false, error: gal.error || 'Не удалось сохранить фото' });
  if (!imageUrl && gal.images.length) imageUrl = gal.images[0];

  var list = readProducts_();
  var max = 0;
  for (var i = 0; i < list.length; i++) {
    var n = parseInt(list[i].id, 10);
    if (!isNaN(n) && n > max) max = n;
  }
  var id = ('000' + (max + 1)).slice(-4);

  getProductsSheet_().appendRow([
    id, name, price, Math.max(0, Number(data.oldPrice) || 0),
    Math.max(0, Math.min(5, Number(data.rating) || 0)),
    Math.max(0, parseInt(data.reviews, 10) || 0),
    Math.max(0, parseInt(data.stock, 10) || 0),
    String(data.emoji == null ? '' : data.emoji).slice(0, 8),
    String(data.color == null || data.color === '' ? '#e8f1fb' : data.color).slice(0, 20),
    imageUrl, new Date().toISOString(),
    String(data.description == null ? '' : data.description).trim().slice(0, PRODUCT_DESC_MAX),
    JSON.stringify(gal.images)
  ]);
  return jsonOut({ ok: true, id: id, products: readProducts_() });
}

function deleteProduct_(data) {
  var id = String(data.id == null ? '' : data.id).trim();
  if (!id) return jsonOut({ ok: false, error: 'Не указан товар' });
  var sh = getProductsSheet_();
  var values = sh.getDataRange().getValues();
  for (var i = 1; i < values.length; i++) {
    if (String(values[i][0]) === id) { sh.deleteRow(i + 1); return jsonOut({ ok: true, products: readProducts_() }); }
  }
  return jsonOut({ ok: false, error: 'Товар не найден' });
}

/* =========================================================
   10. МАГАЗИН: ЗАКАЗЫ И ОПЛАТА (лист shopOrders)
   ========================================================= */

function getShopOrdersSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_SHOP_ORDERS);
  if (!sh) {
    sh = ss.insertSheet(SHEET_SHOP_ORDERS);
    sh.getRange(1, 1, 1, SHOP_ORDER_HEADERS.length).setValues([SHOP_ORDER_HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  sh.getRange('A:A').setNumberFormat('@');
  sh.getRange('C:D').setNumberFormat('@');
  sh.getRange('H:H').setNumberFormat('@');
  return sh;
}

/** Лист shopOrders с гарантированной колонкой name (10-я). */
function getShopOrdersSheetNamed_() {
  var sh = getShopOrdersSheet_();
  var head = sh.getRange(1, 1, 1, SHOP_ORDER_NAME_COL).getValues()[0];
  if (String(head[SHOP_ORDER_NAME_COL - 1] || '').trim() !== 'name') {
    sh.getRange(1, SHOP_ORDER_NAME_COL).setValue('name').setFontWeight('bold');
  }
  return sh;
}

function readShopOrders_() {
  var values = getShopOrdersSheet_().getDataRange().getValues();
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    if (!r[0] && !r[2] && !r[6]) continue;
    out.push({
      id: String(r[0]), createdAt: toIso(r[1]),
      phone: cleanCell_(r[2]), card: cleanCell_(r[3]),
      total: Number(r[4]) || 0, items: String(r[5] == null ? '' : r[5]),
      status: String(r[6] || 'wait'), paidAt: toIso(r[7]),
      clientId: cleanCell_(r[8])
    });
  }
  return out;
}

function readShopOrdersNamed_() {
  var values = getShopOrdersSheetNamed_().getDataRange().getValues();
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    if (!r[0] && !r[2] && !r[6]) continue;
    out.push({
      id: String(r[0]), createdAt: toIso(r[1]),
      phone: cleanCell_(r[2]), card: cleanCell_(r[3]),
      total: Number(r[4]) || 0, items: String(r[5] == null ? '' : r[5]),
      status: String(r[6] || 'wait'), paidAt: toIso(r[7]),
      clientId: cleanCell_(r[8]), name: cleanCell_(r[9])
    });
  }
  return out;
}

function findShopOrderRow_(id) {
  var values = getShopOrdersSheet_().getDataRange().getValues();
  for (var i = 1; i < values.length; i++) if (String(values[i][0]) === String(id)) return i + 1;
  return 0;
}

function digitsOnly_(s) { return String(s == null ? '' : s).replace(/\D+/g, ''); }
function phoneDigits_(s) { return digitsOnly_(s); }

function normPhone_(s) {
  var d = digitsOnly_(s);
  if (d.length === 11 && d.charAt(0) === '8') d = '7' + d.slice(1);
  if (d.length === 10) d = '7' + d;
  return d;
}

function formatPhoneRu_(d) {
  d = String(d || '');
  if (d.length === 11 && d.charAt(0) === '7') {
    return '+7 (' + d.slice(1, 4) + ') ' + d.slice(4, 7) + '-' + d.slice(7, 9) + '-' + d.slice(9, 11);
  }
  return d;
}

function getShopPayUrl_() { return String(props_().getProperty(PROP_PAY_URL) || '').trim(); }

function buildPayUrl_(id, total) {
  var tpl = getShopPayUrl_();
  if (!tpl) return '';
  var ret = SITE_URL + '?paid=' + encodeURIComponent(String(id));
  return tpl
    .replace(/\{id\}/g, encodeURIComponent(String(id)))
    .replace(/\{sum\}/g, encodeURIComponent(String(total)))
    .replace(/\{return\}/g, encodeURIComponent(ret));
}

function saveShopPayUrl_(data) {
  var url = String(data.url == null ? '' : data.url).trim().slice(0, 1000);
  if (url && !/^https?:\/\//i.test(url)) return jsonOut({ ok: false, error: 'Ссылка должна начинаться с https://' });
  if (url) props_().setProperty(PROP_PAY_URL, url); else props_().deleteProperty(PROP_PAY_URL);
  return jsonOut({ ok: true, payUrl: getShopPayUrl_() });
}

/** Публичное действие: заказ из корзины (без кабинета). */
function createShopOrder_(data) {
  var phone = String(data.phone == null ? '' : data.phone).trim().slice(0, 40);
  var cardDigits = digitsOnly_(data.card).slice(0, 19);
  var clientId = String(data.clientId == null ? '' : data.clientId).trim().slice(0, 80);

  var incoming = Array.isArray(data.items) ? data.items : [];
  if (!incoming.length) return jsonOut({ ok: false, error: 'Корзина пуста' });

  var products = readProducts_();
  var byId = {};
  for (var i = 0; i < products.length; i++) byId[String(products[i].id)] = products[i];

  var items = [], total = 0, lines = [];
  for (var j = 0; j < incoming.length && j < 50; j++) {
    var it = incoming[j] || {};
    var id = String(it.id == null ? '' : it.id);
    var qty = Math.max(1, Math.min(999, parseInt(it.qty, 10) || 1));
    var src = byId[id];
    var pName = src ? src.name : String(it.name == null ? '' : it.name).slice(0, 200);
    var price = src ? (Number(src.price) || 0) : (Number(it.price) || 0);
    if (!pName || price <= 0) continue;
    total += price * qty;
    items.push({ id: id, name: pName, price: price, qty: qty });
    lines.push(pName + (qty > 1 ? ' × ' + qty : '') + ' — ' + (price * qty) + ' ₽');
  }
  if (!items.length) return jsonOut({ ok: false, error: 'В корзине нет товаров с ценой' });

  var list = readShopOrders_();
  var max = 0;
  for (var k = 0; k < list.length; k++) {
    var n = parseInt(list[k].id, 10);
    if (!isNaN(n) && n > max) max = n;
  }
  var id = ('000' + (max + 1)).slice(-4);
  var createdAt = new Date().toISOString();
  var itemsText = lines.join('; ').slice(0, 1000);

  getShopOrdersSheet_().appendRow([id, createdAt, textCell_(phone), textCell_(cardDigits), total, itemsText, 'wait', '', clientId]);

  try { notifyShopOrder_(id, phone, total, itemsText); } catch (err) {}

  return jsonOut({ ok: true, order: { id: id, status: 'wait', total: total, createdAt: createdAt }, payUrl: buildPayUrl_(id, total) });
}

/** Публичное действие: статус последнего заказа устройства. */
function shopOrderStatus_(data) {
  var clientId = String(data.clientId == null ? '' : data.clientId).trim();
  if (!clientId) return jsonOut({ ok: false, error: 'Не указан клиент' });
  var list = readShopOrders_();
  var found = null;
  for (var i = 0; i < list.length; i++) {
    if (list[i].clientId && list[i].clientId === clientId) {
      if (!found || new Date(list[i].createdAt) >= new Date(found.createdAt)) found = list[i];
    }
  }
  if (!found) return jsonOut({ ok: true, order: null });
  return jsonOut({ ok: true, order: { id: found.id, status: found.status, total: found.total, createdAt: found.createdAt, paidAt: found.paidAt } });
}

/** Публичное действие: возврат со страницы банка (?paid=<id>). */
function shopOrderReturn_(data) {
  var id = String(data.id == null ? '' : data.id).trim();
  var clientId = String(data.clientId == null ? '' : data.clientId).trim();
  if (!id) return jsonOut({ ok: false, error: 'Не указан номер заказа' });

  var row = findShopOrderRow_(id);
  if (!row) return jsonOut({ ok: false, error: 'Заказ не найден' });

  var sh = getShopOrdersSheet_();
  var r = sh.getRange(row, 1, 1, SHOP_ORDER_HEADERS.length).getValues()[0];
  var owner = cleanCell_(r[8]);
  if (clientId && owner && clientId !== owner) return jsonOut({ ok: false, error: 'Заказ принадлежит другому устройству' });

  var status = String(r[6] || 'wait');
  if (status === 'paid') {
    return jsonOut({ ok: true, order: { id: String(r[0]), status: 'paid', total: Number(r[4]) || 0, createdAt: toIso(r[1]), paidAt: toIso(r[7]) } });
  }
  if (status === 'cancel') return jsonOut({ ok: false, error: 'Заказ отменён' });

  var paidAt = new Date().toISOString();
  sh.getRange(row, 7).setValue('paid');
  sh.getRange(row, 8).setValue(paidAt);
  return jsonOut({ ok: true, order: { id: String(r[0]), status: 'paid', total: Number(r[4]) || 0, createdAt: toIso(r[1]), paidAt: paidAt } });
}

function sortOrdersDesc_(list) {
  list.sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
  return list;
}

/** Админское действие: все заказы (без имён). */
function listShopOrders_() {
  var list = sortOrdersDesc_(readShopOrders_());
  return jsonOut({ ok: true, orders: list, count: list.length });
}

/** Админское действие: все заказы с именем клиента. */
function listShopOrdersClient_() {
  var list = sortOrdersDesc_(readShopOrdersNamed_());
  return jsonOut({ ok: true, orders: list, count: list.length });
}

function setShopOrderStatus_(data) {
  var id = String(data.id == null ? '' : data.id).trim();
  var status = String(data.status == null ? '' : data.status).trim();
  if (!id) return jsonOut({ ok: false, error: 'Не указан номер заказа' });
  if (status !== 'wait' && status !== 'paid' && status !== 'cancel') return jsonOut({ ok: false, error: 'Неизвестный статус' });

  var row = findShopOrderRow_(id);
  if (!row) return jsonOut({ ok: false, error: 'Заказ №' + id + ' не найден' });

  var sh = getShopOrdersSheet_();
  sh.getRange(row, 7).setValue(status);
  sh.getRange(row, 8).setValue(status === 'paid' ? new Date().toISOString() : '');

  var list = sortOrdersDesc_(readShopOrdersNamed_());
  return jsonOut({ ok: true, orders: list, count: list.length });
}

function notifyShopOrder_(id, phone, total, itemsText) {
  var cfg = getTelegramConfig_();
  if (!cfg.token || !cfg.chatId) return;
  var text = '🛒 <b>Новый заказ магазина №' + escapeHtml_(id) + '</b>\n' +
             'Телефон: ' + escapeHtml_(phone || 'не указан') + '\n' +
             'Сумма: ' + escapeHtml_(String(total)) + ' ₽\n' + escapeHtml_(itemsText);
  var markup = { inline_keyboard: [[ { text: 'Открыть админ-панель', url: ADMIN_URL } ]] };
  try { sendTelegram_(cfg.token, cfg.chatId, text, markup); } catch (err) {}
}

/* =========================================================
   11. ЛИЧНЫЕ КАБИНЕТЫ КЛИЕНТОВ (лист clients)
   ========================================================= */

function getClientsSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_CLIENTS);
  if (!sh) {
    sh = ss.insertSheet(SHEET_CLIENTS);
    sh.getRange(1, 1, 1, CLIENT_HEADERS.length).setValues([CLIENT_HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  sh.getRange('A:A').setNumberFormat('@');
  sh.getRange('D:D').setNumberFormat('@');
  return sh;
}

function readClients_() {
  var values = getClientsSheet_().getDataRange().getValues();
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    if (!r[0] && !r[1]) continue;
    out.push({
      row: i + 1,
      id: String(r[0]),
      clientId: cleanCell_(r[1]),
      name: cleanCell_(r[2]),
      phone: cleanCell_(r[3]),
      createdAt: toIso(r[4])
    });
  }
  return out;
}

function findClient_(clientId) {
  var cid = String(clientId == null ? '' : clientId).trim();
  if (!cid) return null;
  var list = readClients_();
  for (var i = 0; i < list.length; i++) if (list[i].clientId === cid) return list[i];
  return null;
}

function findClientByPhone_(phone) {
  var tail = digitsOnly_(phone).slice(-10);
  if (tail.length < 10) return null;
  var list = readClients_();
  for (var i = 0; i < list.length; i++) {
    var d = digitsOnly_(list[i].phone);
    if (d.length >= 10 && d.slice(-10) === tail) return list[i];
  }
  return null;
}

/** Публичное действие: регистрация или обновление кабинета (имя + телефон). */
function registerClient_(data) {
  var name = String(data.name == null ? '' : data.name).trim().slice(0, 100);
  if (name.length < 2) return jsonOut({ ok: false, error: 'Укажите имя (не короче 2 символов)' });

  var phoneN = normPhone_(data.phone);
  if (phoneN.length < 11) return jsonOut({ ok: false, error: 'Укажите телефон: 11 цифр' });

  var clientId = String(data.clientId == null ? '' : data.clientId).trim().slice(0, 80);
  if (!clientId) return jsonOut({ ok: false, error: 'Не указан клиент' });

  var pretty = formatPhoneRu_(phoneN);
  var sh = getClientsSheet_();
  var list = readClients_();
  var found = null;
  for (var i = 0; i < list.length; i++) if (list[i].clientId === clientId) { found = list[i]; break; }

  if (!found) {
    var byPhone = findClientByPhone_(pretty);
    if (byPhone && byPhone.clientId) { clientId = byPhone.clientId; found = byPhone; }
  }

  if (found) {
    sh.getRange(found.row, 2).setValue(textCell_(clientId));
    sh.getRange(found.row, 3).setValue(name);
    sh.getRange(found.row, 4).setValue(textCell_(pretty));
    return jsonOut({ ok: true, client: { id: found.id, clientId: clientId, name: name, phone: pretty, createdAt: found.createdAt } });
  }

  var max = 0;
  for (var j = 0; j < list.length; j++) {
    var n = parseInt(list[j].id, 10);
    if (!isNaN(n) && n > max) max = n;
  }
  var id = ('000' + (max + 1)).slice(-4);
  var createdAt = new Date().toISOString();
  sh.appendRow([id, textCell_(clientId), name, textCell_(pretty), createdAt]);

  return jsonOut({ ok: true, client: { id: id, clientId: clientId, name: name, phone: pretty, createdAt: createdAt } });
}

/** Публичное действие: профиль по clientId (или по телефону). */
function getClient_(data) {
  var c = findClient_(data.clientId);
  if (!c && data.phone) c = findClientByPhone_(data.phone);
  if (!c) return jsonOut({ ok: true, client: null });
  return jsonOut({ ok: true, client: { id: c.id, clientId: c.clientId, name: c.name, phone: c.phone, createdAt: c.createdAt } });
}

/* =========================================================
   12. ЗАКАЗ ОТ КЛИЕНТА + ЗАКАЗЫ УСТРОЙСТВА
   ========================================================= */

/**
 * Публичное действие: заказ из корзины от зарегистрированного клиента.
 * Без кабинета: { ok:false, error:'NEED_REGISTER' }.
 */
function createShopOrderClient_(data) {
  var client = findClient_(data.clientId);
  if (!client) return jsonOut({ ok: false, error: 'NEED_REGISTER', message: 'Необходима регистрация для заказа' });

  /* Телефон — из кабинета; если в таблице он испорчен (#ERROR!),
     берём присланный с устройства и чиним запись в clients */
  var phone = client.phone;
  var fromDevice = normPhone_(data.phone);
  if (fromDevice.length === 11 && (!phone || phoneDigits_(phone).length < 11)) {
    phone = formatPhoneRu_(fromDevice);
    try { getClientsSheet_().getRange(client.row, 4).setValue(textCell_(phone)); } catch (eFix) {}
  }

  var incoming = Array.isArray(data.items) ? data.items : [];
  if (!incoming.length) return jsonOut({ ok: false, error: 'Корзина пуста' });

  var products = readProducts_();
  var byId = {};
  for (var i = 0; i < products.length; i++) byId[String(products[i].id)] = products[i];

  var items = [], total = 0, lines = [];
  for (var j = 0; j < incoming.length && j < 50; j++) {
    var it = incoming[j] || {};
    var id = String(it.id == null ? '' : it.id);
    var qty = Math.max(1, Math.min(999, parseInt(it.qty, 10) || 1));
    var src = byId[id];
    var pName = src ? src.name : String(it.name == null ? '' : it.name).slice(0, 200);
    var price = src ? (Number(src.price) || 0) : (Number(it.price) || 0);
    if (!pName || price <= 0) continue;
    total += price * qty;
    items.push({ id: id, name: pName, price: price, qty: qty });
    lines.push(pName + (qty > 1 ? ' × ' + qty : '') + ' — ' + (price * qty) + ' ₽');
  }
  if (!items.length) return jsonOut({ ok: false, error: 'В корзине нет товаров с ценой' });

  var list = readShopOrdersNamed_();
  var max = 0;
  for (var k = 0; k < list.length; k++) {
    var n = parseInt(list[k].id, 10);
    if (!isNaN(n) && n > max) max = n;
  }
  var shId = ('000' + (max + 1)).slice(-4);
  var createdAt = new Date().toISOString();
  var itemsText = lines.join('; ').slice(0, 1000);
  var clientId = String(data.clientId == null ? '' : data.clientId).trim().slice(0, 80);

  getShopOrdersSheetNamed_().appendRow([
    shId, createdAt, textCell_(phone), '', total, itemsText, 'wait', '', clientId, client.name
  ]);

  try { notifyShopOrderClient_(shId, client.name, phone, total, itemsText); } catch (err) {}

  return jsonOut({ ok: true, order: { id: shId, status: 'wait', total: total, createdAt: createdAt }, payUrl: buildPayUrl_(shId, total) });
}

function notifyShopOrderClient_(id, clientName, phone, total, itemsText) {
  var cfg = getTelegramConfig_();
  if (!cfg.token || !cfg.chatId) return;
  var text = '🛒 <b>Новый заказ магазина №' + escapeHtml_(id) + '</b>\n' +
             'Клиент: ' + escapeHtml_(clientName) + '\n' +
             'Телефон: ' + escapeHtml_(phone || 'не указан') + '\n' +
             'Сумма: ' + escapeHtml_(String(total)) + ' ₽\n' + escapeHtml_(itemsText);
  var markup = { inline_keyboard: [[ { text: 'Открыть админ-панель', url: ADMIN_URL } ]] };
  try { sendTelegram_(cfg.token, cfg.chatId, text, markup); } catch (err) {}
}

/** Публичное действие: заказы этого устройства (окно «Мои заказы»). */
function shopOrdersByClient_(data) {
  var clientId = String(data.clientId == null ? '' : data.clientId).trim().slice(0, 80);
  if (!clientId) return jsonOut({ ok: false, error: 'Не указан клиент' });

  var list = readShopOrdersNamed_();
  var out = [];
  for (var i = 0; i < list.length; i++) {
    if (list[i].clientId && list[i].clientId === clientId) {
      out.push({
        id: list[i].id, status: list[i].status, total: list[i].total,
        createdAt: list[i].createdAt, paidAt: list[i].paidAt
      });
    }
  }
  out.sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
  return jsonOut({ ok: true, orders: out, count: out.length });
}
