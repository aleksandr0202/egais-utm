/**
 * ЕГАИС Cloud — магазин: товары, заказы из корзины и оплата по ссылке банка.
 * Дополняет Code.gs (тот же проект Apps Script, отдельный файл Shop.gs).
 *
 * Товар: id, name, price, oldPrice, rating, reviews, stock, emoji, color,
 *        image (главная картинка), createdAt, description (описание),
 *        images (JSON-массив ссылок на фото товара — галерея).
 */

/* Магазин: товары */
var SHEET_PRODUCTS = 'products';
var PRODUCT_HEADERS = ['id', 'name', 'price', 'oldPrice', 'rating', 'reviews', 'stock',
                       'emoji', 'color', 'image', 'createdAt', 'description', 'images'];

/* Сколько фото может быть у одного товара */
var PRODUCT_MAX_IMAGES = 8;
var PRODUCT_DESC_MAX = 2000;

/* Магазин: заказы из корзины */
var SHEET_SHOP_ORDERS = 'shopOrders';
var SHOP_ORDER_HEADERS = ['id', 'createdAt', 'phone', 'card', 'total', 'items', 'status', 'paidAt', 'clientId'];

/* Папка на Google Диске для картинок товаров */
var SHOP_IMG_FOLDER = 'egais-shop-images';
var PROP_IMG_FOLDER = 'SHOP_IMG_FOLDER_ID';

/* Ссылка на страницу банка (задаётся в админ-панели) */
var PROP_PAY_URL = 'SHOP_PAY_URL';
var SITE_URL = 'https://aleksandr0202.github.io/egais-utm/';

/* Магазин приостановлен админом («Идут технические работы») */
var PROP_SHOP_CLOSED = 'SHOP_CLOSED';

/* ---------------------------------------------------------
   Магазин: товары (лист products)
   --------------------------------------------------------- */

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

  /* Миграция: дописываем пустые заголовки (description, images) в старый лист */
  var need = PRODUCT_HEADERS.length;
  var lastCol = Math.max(sh.getLastColumn(), need);
  var head = sh.getRange(1, 1, 1, lastCol).getValues()[0];
  var fix = false;
  for (var i = 0; i < need; i++) {
    if (!String(head[i] || '').trim()) { head[i] = PRODUCT_HEADERS[i]; fix = true; }
  }
  if (fix) sh.getRange(1, 1, 1, need).setValues([head.slice(0, need)]).setFontWeight('bold');

  return sh;
}

function parseImages_(v, main) {
  var out = [];
  var s = String(v == null ? '' : v).trim();
  if (s) {
    try {
      var arr = JSON.parse(s);
      if (Array.isArray(arr)) {
        for (var i = 0; i < arr.length; i++) {
          var u = String(arr[i] == null ? '' : arr[i]).trim();
          if (u) out.push(u);
        }
      }
    } catch (e) {}
  }
  var m = String(main == null ? '' : main).trim();
  if (m && out.indexOf(m) === -1) out.unshift(m);
  return out.slice(0, PRODUCT_MAX_IMAGES);
}

function readProducts_() {
  var sh = getProductsSheet_();
  var values = sh.getDataRange().getValues();
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    if (!r[0] && !r[1]) continue;
    out.push({
      id: String(r[0]),
      name: String(r[1] == null ? '' : r[1]),
      price: Number(r[2]) || 0,
      oldPrice: Number(r[3]) || 0,
      rating: Number(r[4]) || 0,
      reviews: Number(r[5]) || 0,
      stock: Number(r[6]) || 0,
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

/** Папка на Google Диске для картинок товаров (создаётся при первой загрузке). */
function getShopImgFolder_() {
  var p = props_();
  var id = String(p.getProperty(PROP_IMG_FOLDER) || '').trim();
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (e) {}
  }
  var it = DriveApp.getFoldersByName(SHOP_IMG_FOLDER);
  var f = it.hasNext() ? it.next() : DriveApp.createFolder(SHOP_IMG_FOLDER);
  try { p.setProperty(PROP_IMG_FOLDER, f.getId()); } catch (e) {}
  return f;
}

/**
 * Сохранить картинку из data:URL на Google Диск.
 * Возвращает { ok: true, url } или { ok: false, error }.
 */
function saveImageToDrive_(dataUrl, name) {
  try {
    var s = String(dataUrl || '');
    var m = /^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i.exec(s);
    if (!m) return { ok: false, error: 'Неверный формат картинки' };

    var bytes = Utilities.base64Decode(m[2]);
    if (bytes.length > 3 * 1024 * 1024) {
      return { ok: false, error: 'Картинка слишком большая (больше 3 МБ)' };
    }

    var ext = 'jpg';
    if (m[1].indexOf('png') !== -1) ext = 'png';
    else if (m[1].indexOf('webp') !== -1) ext = 'webp';

    var base = String(name || 'product').replace(/[^\wа-яА-ЯёЁ -]/g, '').trim().slice(0, 40) || 'product';
    var fileName = base + '-' + Date.now() + '.' + ext;

    var file = getShopImgFolder_().createFile(Utilities.newBlob(bytes, m[1], fileName));

    /* Открываем доступ «всем, у кого есть ссылка» — иначе <img> не покажет */
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (eShare) {}

    var url = 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=1000';
    return { ok: true, url: url };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

/**
 * Сохранить список фото товара (до PRODUCT_MAX_IMAGES).
 * Каждый элемент — data:URL (сохраняем на Диск) или готовая ссылка https://.
 */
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
    } else if (/^https?:\/\//i.test(s)) {
      out.push(s.slice(0, 500));
    }
  }
  return { ok: true, images: out };
}

/** Доступен ли магазин клиентам (админ может приостановить показ). */
function isShopClosed_() {
  var v = String(props_().getProperty(PROP_SHOP_CLOSED) || '').trim().toLowerCase();
  return v === 'true' || v === '1' || v === 'yes';
}

/** Админское действие: выключить/включить магазин (технические работы). */
function saveShopClosed_(data) {
  var closed = data.closed === true || data.closed === 'true';
  props_().setProperty(PROP_SHOP_CLOSED, closed ? 'true' : 'false');
  return jsonOut({ ok: true, shopClosed: isShopClosed_() });
}

/** Публичное действие: список товаров магазина. */
function listProducts_() {
  var list = readProducts_();
  return jsonOut({
    ok: true,
    products: list,
    count: list.length,
    payUrl: getShopPayUrl_(),
    shopClosed: isShopClosed_()
  });
}

/** Админское действие: добавить товар. */
function saveProduct_(data) {
  var name = String(data.name == null ? '' : data.name).trim().slice(0, 200);
  if (name.length < 2) return jsonOut({ ok: false, error: 'Укажите название товара' });

  var price = Math.max(0, Number(data.price) || 0);
  if (!price) return jsonOut({ ok: false, error: 'Укажите цену товара' });

  /* Картинка: либо data:URL (файл из админки) — сохраняем на Диск,
     либо обычная ссылка https://... */
  var rawImage = String(data.image == null ? '' : data.image);
  var imageUrl = '';
  if (rawImage.indexOf('data:image/') === 0) {
    var up = saveImageToDrive_(rawImage, name);
    if (!up.ok) return jsonOut({ ok: false, error: up.error || 'Не удалось сохранить картинку' });
    imageUrl = up.url;
  } else {
    imageUrl = rawImage.slice(0, 500);
  }

  /* Галерея товара — несколько фото */
  var gal = saveImagesToDrive_(data.images, name);
  if (!gal.ok) return jsonOut({ ok: false, error: gal.error || 'Не удалось сохранить фото' });
  if (!imageUrl && gal.images.length) imageUrl = gal.images[0];

  var description = String(data.description == null ? '' : data.description).trim().slice(0, PRODUCT_DESC_MAX);

  var list = readProducts_();
  var max = 0;
  for (var i = 0; i < list.length; i++) {
    var n = parseInt(list[i].id, 10);
    if (!isNaN(n) && n > max) max = n;
  }
  var id = ('000' + (max + 1)).slice(-4);

  getProductsSheet_().appendRow([
    id,
    name,
    price,
    Math.max(0, Number(data.oldPrice) || 0),
    Math.max(0, Math.min(5, Number(data.rating) || 0)),
    Math.max(0, parseInt(data.reviews, 10) || 0),
    Math.max(0, parseInt(data.stock, 10) || 0),
    String(data.emoji == null ? '' : data.emoji).slice(0, 8),
    String(data.color == null || data.color === '' ? '#e8f1fb' : data.color).slice(0, 20),
    imageUrl,
    new Date().toISOString(),
    description,
    JSON.stringify(gal.images)
  ]);

  return jsonOut({ ok: true, id: id, products: readProducts_() });
}

/** Админское действие: удалить товар по id. */
function deleteProduct_(data) {
  var id = String(data.id == null ? '' : data.id).trim();
  if (!id) return jsonOut({ ok: false, error: 'Не указан товар' });

  var sh = getProductsSheet_();
  var values = sh.getDataRange().getValues();
  for (var i = 1; i < values.length; i++) {
    if (String(values[i][0]) === id) {
      sh.deleteRow(i + 1);
      return jsonOut({ ok: true, products: readProducts_() });
    }
  }
  return jsonOut({ ok: false, error: 'Товар не найден' });
}

/* ---------------------------------------------------------
   Магазин: заказы из корзины (лист shopOrders)
   --------------------------------------------------------- */

function getShopOrdersSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_SHOP_ORDERS);
  if (!sh) {
    sh = ss.insertSheet(SHEET_SHOP_ORDERS);
    sh.getRange(1, 1, 1, SHOP_ORDER_HEADERS.length).setValues([SHOP_ORDER_HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.getRange('A:A').setNumberFormat('@');
    sh.getRange('B:B').setNumberFormat('@');
    sh.getRange('C:D').setNumberFormat('@');
    sh.getRange('H:H').setNumberFormat('@');
  }
  return sh;
}

function readShopOrders_() {
  var sh = getShopOrdersSheet_();
  var values = sh.getDataRange().getValues();
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    if (!r[0] && !r[2] && !r[6]) continue;
    out.push({
      id: String(r[0]),
      createdAt: toIso(r[1]),
      phone: String(r[2] == null ? '' : r[2]),
      card: String(r[3] == null ? '' : r[3]),
      total: Number(r[4]) || 0,
      items: String(r[5] == null ? '' : r[5]),
      status: String(r[6] || 'wait'),
      paidAt: toIso(r[7]),
      clientId: String(r[8] == null ? '' : r[8])
    });
  }
  return out;
}

function findShopOrderRow_(id) {
  var sh = getShopOrdersSheet_();
  var values = sh.getDataRange().getValues();
  for (var i = 1; i < values.length; i++) {
    if (String(values[i][0]) === String(id)) return i + 1;
  }
  return 0;
}

function digitsOnly_(s) {
  return String(s == null ? '' : s).replace(/\D+/g, '');
}

/** Публичное действие: заказ из корзины (сумма и состав). */
function createShopOrder_(data) {
  /* Клиент ничего не вводит — только нажимает «Оплатить».
     Телефон и карта необязательны (совместимость со старыми версиями). */
  var phone = String(data.phone == null ? '' : data.phone).trim().slice(0, 40);
  var cardDigits = digitsOnly_(data.card);
  if (cardDigits.length > 19) cardDigits = cardDigits.slice(0, 19);

  var incoming = Array.isArray(data.items) ? data.items : [];
  if (!incoming.length) {
    return jsonOut({ ok: false, error: 'Корзина пуста' });
  }

  /* Цены пересчитываем по листу товаров, если товар найден по id */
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

  var list = readShopOrders_();
  var max = 0;
  for (var k = 0; k < list.length; k++) {
    var n = parseInt(list[k].id, 10);
    if (!isNaN(n) && n > max) max = n;
  }
  var id = ('000' + (max + 1)).slice(-4);
  var createdAt = new Date().toISOString();
  var itemsText = lines.join('; ').slice(0, 1000);
  var clientId = String(data.clientId == null ? '' : data.clientId).trim().slice(0, 80);

  getShopOrdersSheet_().appendRow([
    id,
    createdAt,
    phone,
    cardDigits,
    total,
    itemsText,
    'wait',
    '',
    clientId
  ]);

  var payUrl = buildPayUrl_(id, total);

  try { notifyShopOrder_(id, phone, cardDigits, total, itemsText); } catch (err) {}

  return jsonOut({
    ok: true,
    order: { id: id, status: 'wait', total: total, createdAt: createdAt },
    payUrl: payUrl
  });
}

/** Публичное действие: статус заказа этого устройства (без телефона и карты). */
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

  return jsonOut({
    ok: true,
    order: {
      id: found.id,
      status: found.status,
      total: found.total,
      createdAt: found.createdAt,
      paidAt: found.paidAt
    }
  });
}

/**
 * Публичное действие: статус заказа ПО НОМЕРУ (без телефона, имени и карты).
 * Нужно, чтобы статус «Оплачено» доходил до клиента, даже если устройство
 * сменилось (другой браузер / приложение / clientId) — «Ожидает оплаты»
 * больше не залипает.
 */
function shopOrderById_(data) {
  var id = String(data.id == null ? '' : data.id).trim();
  if (!id) return jsonOut({ ok: false, error: 'Не указан номер заказа' });

  var row = findShopOrderRow_(id);
  if (!row) return jsonOut({ ok: false, error: 'Заказ не найден' });

  var sh = getShopOrdersSheet_();
  var r = sh.getRange(row, 1, 1, 9).getValues()[0] || [];

  return jsonOut({
    ok: true,
    order: {
      id: String(r[0]),
      status: String(r[6] || 'wait'),
      total: Number(r[4]) || 0,
      createdAt: toIso(r[1]),
      paidAt: toIso(r[7])
    }
  });
}

/** Ссылка на оплату из настроек админки. */
function getShopPayUrl_() {
  return String(props_().getProperty(PROP_PAY_URL) || '').trim();
}

/**
 * Собрать ссылку на банк: подставляем {id}, {sum}, {return}.
 * {return} — адрес возврата на сайт: SITE_URL?paid=<номер заказа>.
 */
function buildPayUrl_(id, total) {
  var tpl = getShopPayUrl_();
  if (!tpl) return '';
  var ret = SITE_URL + '?paid=' + encodeURIComponent(String(id));
  return tpl
    .replace(/\{id\}/g, encodeURIComponent(String(id)))
    .replace(/\{sum\}/g, encodeURIComponent(String(total)))
    .replace(/\{return\}/g, encodeURIComponent(ret));
}

/** Админское действие: сохранить ссылку на страницу банка (пусто — удалить). */
function saveShopPayUrl_(data) {
  var url = String(data.url == null ? '' : data.url).trim().slice(0, 1000);
  if (url && !/^https?:\/\//i.test(url)) {
    return jsonOut({ ok: false, error: 'Ссылка должна начинаться с https://' });
  }
  if (url) props_().setProperty(PROP_PAY_URL, url);
  else props_().deleteProperty(PROP_PAY_URL);
  return jsonOut({ ok: true, payUrl: getShopPayUrl_() });
}

/**
 * Возврат со страницы банка: браузер пришёл на сайт с ?paid=<id>.
 * Ставим заказ в «paid». Проверка clientId снята: возврат из банка может
 * прийти в другом браузере, где clientId уже другой — статус всё равно
 * должен стать «Оплачено».
 */
function shopOrderReturn_(data) {
  var id = String(data.id == null ? '' : data.id).trim();
  if (!id) return jsonOut({ ok: false, error: 'Не указан номер заказа' });

  var row = findShopOrderRow_(id);
  if (!row) return jsonOut({ ok: false, error: 'Заказ не найден' });

  var sh = getShopOrdersSheet_();
  var values = sh.getDataRange().getValues();
  var r = values[row - 1] || [];

  var status = String(r[6] || 'wait');
  if (status === 'paid') {
    return jsonOut({
      ok: true,
      order: {
        id: String(r[0]),
        status: 'paid',
        total: Number(r[4]) || 0,
        createdAt: toIso(r[1]),
        paidAt: toIso(r[7])
      }
    });
  }
  if (status === 'cancel') {
    return jsonOut({ ok: false, error: 'Заказ отменён' });
  }

  var paidAt = new Date().toISOString();
  sh.getRange(row, 7).setValue('paid');
  sh.getRange(row, 8).setValue(paidAt);

  return jsonOut({
    ok: true,
    order: {
      id: String(r[0]),
      status: 'paid',
      total: Number(r[4]) || 0,
      createdAt: toIso(r[1]),
      paidAt: paidAt
    }
  });
}

/** Админское действие: все заказы магазина. */
function listShopOrders_() {
  var list = readShopOrders_();
  list.sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
  return jsonOut({ ok: true, orders: list, count: list.length });
}

/** Админское действие: сменить статус заказа (wait / paid / cancel). */
function setShopOrderStatus_(data) {
  var id = String(data.id == null ? '' : data.id).trim();
  var status = String(data.status == null ? '' : data.status).trim();

  if (!id) return jsonOut({ ok: false, error: 'Не указан номер заказа' });
  if (status !== 'wait' && status !== 'paid' && status !== 'cancel') {
    return jsonOut({ ok: false, error: 'Неизвестный статус' });
  }

  var row = findShopOrderRow_(id);
  if (!row) return jsonOut({ ok: false, error: 'Заказ №' + id + ' не найден' });

  var sh = getShopOrdersSheet_();
  sh.getRange(row, 7).setValue(status);
  sh.getRange(row, 8).setValue(status === 'paid' ? new Date().toISOString() : '');

  var list = readShopOrders_();
  list.sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
  return jsonOut({ ok: true, orders: list, count: list.length });
}

function notifyShopOrder_(id, phone, card, total, itemsText) {
  var cfg = getTelegramConfig_();
  if (!cfg.token || !cfg.chatId) return;

  var text = '🛒 <b>Новый заказ магазина №' + escapeHtml_(id) + '</b>\n' +
             (phone ? 'Телефон: ' + escapeHtml_(phone) + '\n' : '') +
             (card ? 'Карта: ' + escapeHtml_(card) + '\n' : '') +
             'Сумма: ' + escapeHtml_(String(total)) + ' ₽\n' +
             escapeHtml_(itemsText);

  var markup = { inline_keyboard: [[ { text: 'Открыть админ-панель', url: ADMIN_URL } ]] };
  try { sendTelegram_(cfg.token, cfg.chatId, text, markup); } catch (err) {}
}
