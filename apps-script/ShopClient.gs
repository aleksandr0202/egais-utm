/**
 * ЕГАИС Cloud — личные кабинеты клиентов и заказ от имени клиента.
 * Дополняет Shop.gs: лист clients (имя + телефон), заказ createShopOrderClient
 * (без зарегистрированного кабинета заказ не создаётся) и список заказов
 * для админки с именем клиента (listShopOrdersClient).
 *
 * ВАЖНО: телефон вида «+7 (900) 053-32-32» Google Таблица при записи
 * принимает за формулу и показывает #ERROR!. Поэтому телефон пишется
 * как текст (префикс-апостроф + текстовый формат столбца), а при чтении
 * значения-ошибки (#ERROR!, #NAME?, #VALUE!) вычищаются.
 */

/* Личные кабинеты клиентов */
var SHEET_CLIENTS = 'clients';
var CLIENT_HEADERS = ['id', 'clientId', 'name', 'phone', 'createdAt'];

/* Колонка name в листе shopOrders (10-я, дописывается к SHOP_ORDER_HEADERS) */
var SHOP_ORDER_NAME_COL = 10;

/* ---------------------------------------------------------
   Помощники для «опасных» значений
   --------------------------------------------------------- */

/** Префикс-апостроф: таблица сохранит строку как текст, а не как формулу. */
function textCell_(s) {
  return "'" + String(s == null ? '' : s);
}

/** Значение из ячейки — текст; ошибки таблицы (#ERROR! и др.) превращаем в пусто. */
function cleanCell_(v) {
  var s = String(v == null ? '' : v).trim();
  if (/^#[A-ZА-Я!]+[!?]?$/i.test(s)) return '';
  if (s.indexOf('#ERROR') === 0 || s.indexOf('#NAME') === 0 || s.indexOf('#VALUE') === 0 || s.indexOf('#REF') === 0) return '';
  if (s.charAt(0) === "'") s = s.slice(1);
  return s;
}

/* ---------------------------------------------------------
   Личные кабинеты (лист clients)
   --------------------------------------------------------- */

function getClientsSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_CLIENTS);
  if (!sh) {
    sh = ss.insertSheet(SHEET_CLIENTS);
    sh.getRange(1, 1, 1, CLIENT_HEADERS.length).setValues([CLIENT_HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  /* Формат «текст» ставим при каждом обращении — и для старого листа тоже */
  sh.getRange('A:A').setNumberFormat('@');
  sh.getRange('D:D').setNumberFormat('@');
  return sh;
}

function phoneDigits_(s) {
  return String(s == null ? '' : s).replace(/\D+/g, '');
}

function normPhone_(s) {
  var d = phoneDigits_(s);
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

function readClients_() {
  var sh = getClientsSheet_();
  var values = sh.getDataRange().getValues();
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    if (!r[0] && !r[1]) continue;
    out.push({
      row: i + 1,
      id: String(r[0]),
      clientId: String(r[1] == null ? '' : r[1]),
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
  for (var i = 0; i < list.length; i++) {
    if (list[i].clientId === cid) return list[i];
  }
  return null;
}

/** Публичное действие: регистрация или обновление личного кабинета (имя + телефон). */
function registerClient_(data) {
  var name = String(data.name == null ? '' : data.name).trim().slice(0, 100);
  if (name.length < 2) return jsonOut({ ok: false, error: 'Укажите имя (не короче 2 символов)' });

  var phoneDigits = normPhone_(data.phone);
  if (phoneDigits.length < 11) return jsonOut({ ok: false, error: 'Укажите телефон: 11 цифр' });

  var clientId = String(data.clientId == null ? '' : data.clientId).trim().slice(0, 80);
  if (!clientId) return jsonOut({ ok: false, error: 'Не указан клиент' });

  var pretty = formatPhoneRu_(phoneDigits);
  var sh = getClientsSheet_();
  var list = readClients_();
  var found = null;
  for (var i = 0; i < list.length; i++) {
    if (list[i].clientId === clientId) { found = list[i]; break; }
  }

  if (found) {
    sh.getRange(found.row, 3).setValue(name);
    /* Телефон — как текст: апостроф-префикс, чтобы не стал формулой */
    sh.getRange(found.row, 4).setValue(textCell_(pretty));
    return jsonOut({
      ok: true,
      client: { id: found.id, name: name, phone: pretty, createdAt: found.createdAt }
    });
  }

  var max = 0;
  for (var j = 0; j < list.length; j++) {
    var n = parseInt(list[j].id, 10);
    if (!isNaN(n) && n > max) max = n;
  }
  var id = ('000' + (max + 1)).slice(-4);
  var createdAt = new Date().toISOString();
  sh.appendRow([id, clientId, name, textCell_(pretty), createdAt]);

  return jsonOut({
    ok: true,
    client: { id: id, name: name, phone: pretty, createdAt: createdAt }
  });
}

/** Публичное действие: личный кабинет по clientId. */
function getClient_(data) {
  var c = findClient_(data.clientId);
  if (!c) return jsonOut({ ok: true, client: null });
  return jsonOut({
    ok: true,
    client: { id: c.id, name: c.name, phone: c.phone, createdAt: c.createdAt }
  });
}

/* ---------------------------------------------------------
   Заказы магазина: колонка name и чтение с именем
   --------------------------------------------------------- */

/** Лист shopOrders с гарантированной колонкой name (10-я) и текстовым форматом телефона. */
function getShopOrdersSheetNamed_() {
  var sh = getShopOrdersSheet_();
  /* Телефон и карта — строго текст: иначе «+7…» превращается в #ERROR! */
  sh.getRange('C:D').setNumberFormat('@');
  var head = sh.getRange(1, 1, 1, SHOP_ORDER_NAME_COL).getValues()[0];
  if (String(head[SHOP_ORDER_NAME_COL - 1] || '').trim() !== 'name') {
    sh.getRange(1, SHOP_ORDER_NAME_COL).setValue('name').setFontWeight('bold');
  }
  return sh;
}

function readShopOrdersNamed_() {
  var sh = getShopOrdersSheetNamed_();
  var values = sh.getDataRange().getValues();
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    if (!r[0] && !r[2] && !r[6]) continue;
    out.push({
      id: String(r[0]),
      createdAt: toIso(r[1]),
      phone: cleanCell_(r[2]),
      card: cleanCell_(r[3]),
      total: Number(r[4]) || 0,
      items: String(r[5] == null ? '' : r[5]),
      status: String(r[6] || 'wait'),
      paidAt: toIso(r[7]),
      clientId: String(r[8] == null ? '' : r[8]),
      name: cleanCell_(r[9])
    });
  }
  return out;
}

/**
 * Публичное действие: заказ из корзины от зарегистрированного клиента.
 * Без личного кабинета заказ не создаётся: { ok:false, error:'NEED_REGISTER' }.
 */
function createShopOrderClient_(data) {
  var client = findClient_(data.clientId);
  if (!client) {
    return jsonOut({ ok: false, error: 'NEED_REGISTER', message: 'Необходима регистрация для заказа' });
  }

  /* Телефон: из кабинета; если в таблице он испорчен (#ERROR!) —
     берём присланный с устройства и чиним запись в листе clients */
  var phone = client.phone;
  var fromDevice = normPhone_(data.phone);
  if (fromDevice.length === 11 && (!phone || phoneDigits_(phone).length < 11)) {
    phone = formatPhoneRu_(fromDevice);
    try {
      getClientsSheet_().getRange(client.row, 4).setValue(textCell_(phone));
    } catch (eFix) {}
  }

  var incoming = Array.isArray(data.items) ? data.items : [];
  if (!incoming.length) return jsonOut({ ok: false, error: 'Корзина пуста' });

  /* Цены пересчитываем по листу товаров */
  var products = readProducts_();
  var byId = {};
  for (var i = 0; i < products.length; i++) byId[String(products[i].id)] = products[i];

  var items = [];
  var total = 0;
  var lines = [];
  for (var j = 0; j < incoming.length && j < 50; j++) {
    var it = incoming[j] || {};
    var id = String(it.id == null ? '' : it.id);
    var qty = Math.max(1, Math.min(999, parseInt(it.qty, 10) || 1));
    var src = byId[id];
    var name = src ? src.name : String(it.name == null ? '' : it.name).slice(0, 200);
    var price = src ? (Number(src.price) || 0) : (Number(it.price) || 0);
    if (!name || price <= 0) continue;
    total += price * qty;
    items.push({ id: id, name: name, price: price, qty: qty });
    lines.push(name + (qty > 1 ? ' × ' + qty : '') + ' — ' + (price * qty) + ' ₽');
  }
  if (!items.length) return jsonOut({ ok: false, error: 'В корзине нет товаров с ценой' });

  var list = readShopOrdersNamed_();
  var max = 0;
  for (var k = 0; k < list.length; k++) {
    var n = parseInt(list[k].id, 10);
    if (!isNaN(n) && n > max) max = n;
  }
  var id = ('000' + (max + 1)).slice(-4);
  var createdAt = new Date().toISOString();
  var itemsText = lines.join('; ').slice(0, 1000);
  var clientId = String(data.clientId == null ? '' : data.clientId).trim().slice(0, 80);

  getShopOrdersSheetNamed_().appendRow([
    id,
    createdAt,
    textCell_(phone),
    '',
    total,
    itemsText,
    'wait',
    '',
    clientId,
    client.name
  ]);

  var payUrl = buildPayUrl_(id, total);

  try { notifyShopOrderClient_(id, client.name, phone, total, itemsText); } catch (err) {}

  return jsonOut({
    ok: true,
    order: { id: id, status: 'wait', total: total, createdAt: createdAt },
    payUrl: payUrl
  });
}

/** Уведомление в Telegram: в заказе видны имя и телефон клиента. */
function notifyShopOrderClient_(id, clientName, phone, total, itemsText) {
  var cfg = getTelegramConfig_();
  if (!cfg.token || !cfg.chatId) return;

  var text = '🛒 <b>Новый заказ магазина №' + escapeHtml_(id) + '</b>\n' +
             'Клиент: ' + escapeHtml_(clientName) + '\n' +
             'Телефон: ' + escapeHtml_(phone || 'не указан') + '\n' +
             'Сумма: ' + escapeHtml_(String(total)) + ' ₽\n' +
             escapeHtml_(itemsText);

  var markup = { inline_keyboard: [[ { text: 'Открыть админ-панель', url: ADMIN_URL } ]] };
  try { sendTelegram_(cfg.token, cfg.chatId, text, markup); } catch (err) {}
}

/** Админское действие: все заказы магазина с именем клиента. */
function listShopOrdersClient_() {
  var list = readShopOrdersNamed_();
  list.sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
  return jsonOut({ ok: true, orders: list, count: list.length });
}

/** Публичное действие: заказы этого устройства (для окна «Мои заказы»). */
function shopOrdersByClient_(data) {
  var clientId = String(data.clientId == null ? '' : data.clientId).trim().slice(0, 80);
  if (!clientId) return jsonOut({ ok: false, error: 'Не указан клиент' });

  var list = readShopOrdersNamed_();
  var out = [];

  for (var i = 0; i < list.length; i++) {
    if (list[i].clientId && list[i].clientId === clientId) {
      out.push({
        id: list[i].id,
        status: list[i].status,
        total: list[i].total,
        createdAt: list[i].createdAt,
        paidAt: list[i].paidAt
      });
    }
  }

  out.sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
  return jsonOut({ ok: true, orders: out, count: out.length });
}
