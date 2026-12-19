/**
 * ЕГАИС УТМ — мини-API поверх Google Таблицы (Google Apps Script).
 *
 * Как установить — в README.md репозитория egais-utm. Коротко:
 *   1. Google Таблица → Расширения → Apps Script.
 *   2. Удалить заготовку и вставить этот файл целиком.
 *   3. Deploy → New deployment → Web app:
 *        Execute as: Me (ваш аккаунт)
 *        Who has access: Anyone
 *   4. Скопировать адрес, оканчивающийся на /exec, и вставить его
 *      в DB_URL в script.js сайта.
 *
 * API:
 *   GET  /exec                     → { "ok": true, "orders": [ … ] }
 *   POST /exec   тело: {"orders": [ … ]}   → заменяет все строки листа,
 *                                    → { "ok": true, "count": N, "orders": [ … ] }
 *
 * Тело POST приходит как text/plain (без CORS-preflight), поэтому
 * разбирается вручную через JSON.parse(e.postData.contents).
 */

var SHEET_NAME = 'orders';
var HEADERS = ['id', 'address', 'createdAt', 'status', 'acceptedAt'];

function doGet() {
  return jsonOut({ ok: true, orders: readOrders() });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);

    var raw = (e && e.postData && e.postData.contents) || '';
    var data = {};
    try { data = JSON.parse(raw || '{}'); } catch (err) { data = {}; }

    if (!data || !Array.isArray(data.orders)) {
      return jsonOut({ ok: false, error: 'Ожидается JSON вида {"orders": [...]}' });
    }

    writeOrders(data.orders);
    return jsonOut({ ok: true, count: data.orders.length, orders: readOrders() });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}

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
