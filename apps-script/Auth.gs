/**
 * ЕГАИС Cloud — Apps Script: авторизация администратора.
 * Пароль хранится только как SHA-256 хеш в ScriptProperties.
 */

function sha256Hex_(text) {
  var bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(text),
    Utilities.Charset.UTF_8
  );
  var out = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
    out += (b < 16 ? '0' : '') + b.toString(16);
  }
  return out;
}

function adminHash_() {
  return String(props_().getProperty(PROP_PWD_HASH) || '').trim() || DEFAULT_PWD_HASH;
}

function isPasswordOk_(pwd) {
  if (!pwd) return false;
  return sha256Hex_(PWD_SALT + String(pwd)) === adminHash_();
}

function loginFails_() {
  var v = CacheService.getScriptCache().get('login_fails');
  var n = parseInt(v || '0', 10);
  return isNaN(n) ? 0 : n;
}

function loginFailRegister_() {
  CacheService.getScriptCache().put('login_fails', String(loginFails_() + 1), LOGIN_WINDOW_SEC);
}

function loginFailsReset_() {
  CacheService.getScriptCache().remove('login_fails');
}

function createSession_() {
  var p = props_();
  var token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  var expires = Date.now() + SESSION_TTL_MS;
  p.setProperty(SESSION_PREFIX + token, String(expires));

  try {
    var all = p.getProperties();
    var now = Date.now();
    for (var k in all) {
      if (k.indexOf(SESSION_PREFIX) === 0 && Number(all[k]) < now) p.deleteProperty(k);
    }
  } catch (e) {}

  return token;
}

function isSessionValid_(session) {
  var token = String(session == null ? '' : session).trim();
  if (!token) return false;
  var v = props_().getProperty(SESSION_PREFIX + token);
  if (!v) return false;
  return Number(v) > Date.now();
}

function dropSession_(session) {
  var token = String(session == null ? '' : session).trim();
  if (token) props_().deleteProperty(SESSION_PREFIX + token);
}

function dropAllSessions_() {
  var p = props_();
  var all = p.getProperties();
  for (var k in all) {
    if (k.indexOf(SESSION_PREFIX) === 0) p.deleteProperty(k);
  }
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
  var token = createSession_();
  return jsonOut({
    ok: true,
    token: token,
    expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
    cloudUtmActive: isCloudUtmActive_(),
    maintenanceMode: isMaintenanceMode_(),
    darkTheme: isDarkTheme_()
  });
}

function changePassword_(data) {
  var oldPwd = data.oldPassword == null ? '' : String(data.oldPassword);
  var newPwd = data.newPassword == null ? '' : String(data.newPassword);

  if (!isPasswordOk_(oldPwd)) {
    return jsonOut({ ok: false, error: 'Текущий пароль указан неверно' });
  }
  if (newPwd.length < 6) {
    return jsonOut({ ok: false, error: 'Новый пароль должен быть не короче 6 символов' });
  }

  props_().setProperty(PROP_PWD_HASH, sha256Hex_(PWD_SALT + newPwd));
  dropAllSessions_();

  return jsonOut({ ok: true, relogin: true });
}
