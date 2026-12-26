/**
 * ЕГАИС Cloud — Apps Script: заявки на приём накладных (лист orders).
 */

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

  var lastCol = HEADERS.length;
  var head = sh.getRange(1, 1, 1, lastCol).getValues()[0];
  if (String(head[lastCol - 1] || '') === '') {
    sh.getRange(1, lastCol).setValue(HEADERS[lastCol - 1]).setFontWeight('bold');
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
  if (address.length < 5) {
    return jsonOut({ ok: false, error: 'Укажите адрес организации (не короче 5 символов)' });
  }

  var clientId = String(data.clientId == null ? '' : data.clientId).trim().slice(0, 80);
  var orders = readOrders();

  if (clientId) {
    for (var i = 0; i < orders.length; i++) {
      if (orders[i].clientId && orders[i].clientId === clientId) {
        return jsonOut({
          ok: true, order: orders[i], duplicate: true,
          cloudUtmActive: isCloudUtmActive_(),
          maintenanceMode: isMaintenanceMode_(),
          darkTheme: isDarkTheme_()
        });
      }
    }
  }

  var createdAt = '';
  if (data.createdAt) {
    var d = new Date(data.createdAt);
    if (!isNaN(d.getTime())) createdAt = d.toISOString();
  }
  if (!createdAt) createdAt = new Date().toISOString();

  var order = {
    id: nextOrderId_(orders),
    address: address,
    createdAt: createdAt,
    status: 'pending',
    clientId: clientId
  };

  orders.push(order);
  writeOrders(orders);

  try { notifyNewOrders_([order]); } catch (errTg) {}

  return jsonOut({
    ok: true,
    order: order,
    cloudUtmActive: isCloudUtmActive_(),
    maintenanceMode: isMaintenanceMode_(),
    darkTheme: isDarkTheme_()
  });
}

function acceptOrder_(data) {
  var id = String(data.id == null ? '' : data.id).trim();
  if (!id) return jsonOut({ ok: false, error: 'Не указан номер заявки' });

  var orders = readOrders();
  var found = null;

  for (var i = 0; i < orders.length; i++) {
    if (orders[i].id === id) {
      if (orders[i].status !== 'accepted') {
        orders[i].status = 'accepted';
        orders[i].acceptedAt = new Date().toISOString();
      }
      found = orders[i];
      break;
    }
  }

  if (!found) return jsonOut({ ok: false, error: 'Заявка №' + id + ' не найдена' });

  writeOrders(orders);
  return jsonOut({
    ok: true,
    order: found,
    orders: readOrders(),
    cloudUtmActive: isCloudUtmActive_(),
    maintenanceMode: isMaintenanceMode_(),
    darkTheme: isDarkTheme_()
  });
}

function clearOrders_() {
  writeOrders([]);
  return jsonOut({
    ok: true,
    orders: [],
    cloudUtmActive: isCloudUtmActive_(),
    maintenanceMode: isMaintenanceMode_(),
    darkTheme: isDarkTheme_()
  });
}
