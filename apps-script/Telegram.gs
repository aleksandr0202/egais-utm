/**
 * ЕГАИС Cloud — Apps Script: уведомления в Telegram (BOT_TOKEN, CHAT_ID).
 */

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

function saveTelegramSettings_(data) {
  var p = props_();

  if (data.clear === true) {
    p.deleteProperty(PROP_TOKEN);
    p.deleteProperty(PROP_CHAT);
    return jsonOut({ ok: true, telegramConfigured: false, cleared: true });
  }

  var botToken = data.botToken != null ? String(data.botToken).trim()
               : (data.token != null ? String(data.token).trim() : '');
  var chatId = data.chatId == null ? '' : String(data.chatId).trim();

  if (botToken) p.setProperty(PROP_TOKEN, botToken);
  if (chatId) p.setProperty(PROP_CHAT, chatId);

  return jsonOut({ ok: true, telegramConfigured: isTelegramConfigured_() });
}

function testTelegram_() {
  var cfg = getTelegramConfig_();
  if (!cfg.token || !cfg.chatId) {
    return jsonOut({ ok: false, error: 'Telegram не настроен: сохраните токен и Chat ID.' });
  }
  var res = sendTelegram_(cfg.token, cfg.chatId, TEST_TEXT, null);
  if (res.ok) return jsonOut({ ok: true });
  return jsonOut({ ok: false, error: res.error || 'Не удалось отправить сообщение' });
}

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
    var json = null;
    try { json = JSON.parse(resp.getContentText()); } catch (err) { json = null; }

    if (code >= 200 && code < 300 && json && json.ok) return { ok: true };
    var desc = (json && json.description) ? json.description : ('HTTP ' + code);
    return { ok: false, error: desc };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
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
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatRu_(iso) {
  var d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso == null ? '' : iso);
  try {
    return Utilities.formatDate(d, 'Europe/Moscow', 'dd.MM.yyyy HH:mm');
  } catch (err) {
    return d.toISOString();
  }
}
