/**
 * ЕГАИС Cloud — Apps Script: ядро (маршруты, флаги, настройки).
 * Магазин — в Shop.gs; заказы клиента и личные кабинеты — в ShopClient.gs;
 * авторизация — в Auth.gs; согласия — в Consents.gs; заявки — в Orders.gs;
 * Telegram — в Telegram.gs; ИИ — в Ai.gs; очистка истории магазина — ShopClear.gs.
 */

var SHEET_NAME = 'orders';
var HEADERS = ['id', 'address', 'createdAt', 'status', 'acceptedAt', 'clientId'];

var SHEET_CONSENTS = 'consents';
var CONSENT_HEADERS = ['id', 'acceptedAt', 'version', 'ip', 'country', 'city', 'region',
                       'model', 'browser', 'os', 'lang', 'screen', 'timezone', 'lat', 'lon', 'page'];

var PROP_TOKEN = 'BOT_TOKEN';
var PROP_CHAT  = 'CHAT_ID';

var PROP_AI_URL    = 'AI_URL';
var PROP_AI_KEY    = 'AI_KEY';
var PROP_AI_MODEL  = 'AI_MODEL';
var PROP_AI_PROMPT = 'AI_PROMPT';

var PROP_CLOUD_UTM   = 'CLOUD_UTM_ACTIVE';
var PROP_MAINTENANCE = 'MAINTENANCE_MODE';
var PROP_DARK        = 'DARK_THEME';

var PROP_PWD_HASH = 'ADMIN_PASSWORD_HASH';
var PWD_SALT = 'egais-utm-2026';

/* SHA-256 от (PWD_SALT + пароль по умолчанию). Сам пароль в файле не хранится. */
var DEFAULT_PWD_HASH = 'a63eaf534fcc300e9b90ef5505ebe43b8991af29d0856011f90fbc5a43f6a662';

var SESSION_PREFIX = 'SESSION_';
var SESSION_TTL_MS = 12 * 60 * 60 * 1000;
var LOGIN_MAX_FAILS = 5;
var LOGIN_WINDOW_SEC = 60;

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
    aiConfigured: isAiConfigured_(),
    cloudUtmActive: isCloudUtmActive_(),
    maintenanceMode: isMaintenanceMode_(),
    darkTheme: isDarkTheme_(),
    shopClosed: isShopClosed_()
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

    /* ---------- Публичные действия (без входа) ---------- */
    if (action === 'adminLogin') return adminLogin_(data);
    if (action === 'adminCheck') {
      return jsonOut(isSessionValid_(data.session) ? { ok: true } : { ok: false, error: 'NO_ACCESS' });
    }
    if (action === 'adminLogout') {
      dropSession_(data.session);
      return jsonOut({ ok: true });
    }
    if (action === 'createOrder') return createOrder_(data);
    if (action === 'saveConsent') return saveConsent_(data);
    if (action === 'listProducts') return listProducts_();
    if (action === 'createShopOrder') return createShopOrder_(data);
    if (action === 'createShopOrderClient') return createShopOrderClient_(data);
    if (action === 'shopOrderStatus') return shopOrderStatus_(data);
    if (action === 'shopOrderById') return shopOrderById_(data);
    if (action === 'shopOrderReturn') return shopOrderReturn_(data);
    /* Личный кабинет клиента: регистрация (имя + телефон) и чтение профиля */
    if (action === 'registerClient') return registerClient_(data);
    if (action === 'getClient') return getClient_(data);
    /* Заказы этого устройства — для окна «Мои заказы» в магазине */
    if (action === 'shopOrdersByClient') return shopOrdersByClient_(data);
    if (action === 'aiChat') return aiChat_(data);

    /* ---------- Действия админ-панели: только с токеном сессии ---------- */
    if (action) {
      if (!isSessionValid_(data.session)) {
        return jsonOut({ ok: false, error: 'NO_ACCESS' });
      }
      if (action === 'listConsents') return listConsents_();
      if (action === 'saveProduct') return saveProduct_(data);
      if (action === 'deleteProduct') return deleteProduct_(data);
      if (action === 'listShopOrders') return listShopOrders_();
      if (action === 'listShopOrdersClient') return listShopOrdersClient_();
      if (action === 'setShopOrderStatus') return setShopOrderStatus_(data);
      if (action === 'clearShopOrders') return clearShopOrders_(data);
      if (action === 'saveShopPayUrl') return saveShopPayUrl_(data);
      if (action === 'saveShopClosed') return saveShopClosed_(data);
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

/* ---------------------------------------------------------
   Общие помощники
   --------------------------------------------------------- */

function props_() {
  return PropertiesService.getScriptProperties();
}

function isCloudUtmActive_() {
  var v = String(props_().getProperty(PROP_CLOUD_UTM) || '').trim().toLowerCase();
  if (v === 'false' || v === '0' || v === 'no') return false;
  return true;
}

function saveCloudUtmStatus_(data) {
  var active = data.active === true || data.active === 'true';
  props_().setProperty(PROP_CLOUD_UTM, active ? 'true' : 'false');
  return jsonOut({
    ok: true,
    cloudUtmActive: isCloudUtmActive_(),
    maintenanceMode: isMaintenanceMode_(),
    darkTheme: isDarkTheme_()
  });
}

function isMaintenanceMode_() {
  var v = String(props_().getProperty(PROP_MAINTENANCE) || '').trim().toLowerCase();
  return v === 'true' || v === '1' || v === 'yes';
}

function saveMaintenanceMode_(data) {
  var enabled = data.enabled === true || data.enabled === 'true';
  props_().setProperty(PROP_MAINTENANCE, enabled ? 'true' : 'false');
  return jsonOut({
    ok: true,
    maintenanceMode: isMaintenanceMode_(),
    cloudUtmActive: isCloudUtmActive_(),
    darkTheme: isDarkTheme_()
  });
}

function isDarkTheme_() {
  var v = String(props_().getProperty(PROP_DARK) || '').trim().toLowerCase();
  return v === 'true' || v === '1' || v === 'yes';
}

function saveDarkTheme_(data) {
  var enabled = data.enabled === true || data.enabled === 'true';
  props_().setProperty(PROP_DARK, enabled ? 'true' : 'false');
  return jsonOut({
    ok: true,
    darkTheme: isDarkTheme_(),
    maintenanceMode: isMaintenanceMode_(),
    cloudUtmActive: isCloudUtmActive_()
  });
}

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
