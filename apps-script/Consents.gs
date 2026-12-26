/**
 * ЕГАИС Cloud — Apps Script: согласия на обработку персональных данных.
 * Лист consents.
 */

function getConsentSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_CONSENTS);
  if (!sh) {
    sh = ss.insertSheet(SHEET_CONSENTS);
    sh.getRange(1, 1, 1, CONSENT_HEADERS.length).setValues([CONSENT_HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.getRange('A:A').setNumberFormat('@');
    sh.getRange('B:B').setNumberFormat('@');
  }
  return sh;
}

/** Публичное действие: записать факт согласия посетителя. */
function saveConsent_(data) {
  var sh = getConsentSheet_();
  var n = Math.max(sh.getLastRow(), 1);
  var id = ('000' + n).slice(-4);

  sh.appendRow([
    id,
    new Date().toISOString(),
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

/** Админское действие: список согласий. */
function listConsents_() {
  var sh = getConsentSheet_();
  var values = sh.getDataRange().getValues();
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    if (!r[0] && !r[1]) continue;
    out.push({
      id: String(r[0]),
      acceptedAt: toIso(r[1]),
      version: String(r[2]),
      ip: String(r[3]),
      country: String(r[4]),
      city: String(r[5]),
      region: String(r[6]),
      model: String(r[7]),
      browser: String(r[8]),
      os: String(r[9]),
      lang: String(r[10]),
      screen: String(r[11]),
      timezone: String(r[12]),
      lat: String(r[13]),
      lon: String(r[14]),
      page: String(r[15])
    });
  }
  return jsonOut({ ok: true, consents: out, count: out.length });
}
