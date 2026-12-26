/**
 * ЕГАИС Cloud — Apps Script: ИИ-консультант (Cloud.ru Foundation Models).
 */

var AI_URL_DEFAULT    = 'https://foundation-models.api.cloud.ru/v1/chat/completions';
var AI_MODEL_DEFAULT  = 'GigaChat/GigaChat-4-708B-A41';
var AI_PROMPT_DEFAULT = 'Ты — вежливый и умный ИИ-консультант на сайте. Отвечай на русском языке, кратко, понятно и по делу на любые вопросы пользователя. Если не знаешь точного ответа — честно скажи об этом. Не ограничивайся темой ЕГАИС и УТМ; при вопросах о сайте и поддержке подскажи обратиться к кнопке «Техническая поддержка».';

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

  if (data.clear === true) {
    p.deleteProperty(PROP_AI_KEY);
    return jsonOut({ ok: true, aiConfigured: false, cleared: true });
  }

  var url    = data.aiUrl == null ? '' : String(data.aiUrl).trim();
  var key    = data.aiKey == null ? '' : String(data.aiKey).trim();
  var model  = data.aiModel == null ? '' : String(data.aiModel).trim();
  var prompt = data.aiSystemPrompt == null ? '' : String(data.aiSystemPrompt);

  p.setProperty(PROP_AI_URL, url || AI_URL_DEFAULT);
  p.setProperty(PROP_AI_MODEL, model || AI_MODEL_DEFAULT);

  if (prompt.trim()) p.setProperty(PROP_AI_PROMPT, prompt.trim());
  else p.deleteProperty(PROP_AI_PROMPT);

  if (key) p.setProperty(PROP_AI_KEY, key);

  return jsonOut({ ok: true, aiConfigured: isAiConfigured_() });
}

function callAi_(messages) {
  var cfg = getAiConfig_();
  if (!cfg.key) return { ok: false, error: 'API-ключ не сохранён' };

  var body = {
    model: cfg.model,
    messages: messages,
    max_tokens: 2500,
    temperature: 0.5,
    presence_penalty: 0,
    top_p: 0.95
  };

  try {
    var resp = UrlFetchApp.fetch(cfg.url, {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + cfg.key },
      payload: JSON.stringify(body),
      muteHttpExceptions: true
    });

    var code = resp.getResponseCode();
    var text = resp.getContentText();

    if (code < 200 || code >= 300) {
      return { ok: false, error: 'HTTP ' + code + ': ' + String(text).slice(0, 500) };
    }

    var json = null;
    try { json = JSON.parse(text); } catch (err) { json = null; }

    var reply = '';
    if (json && json.choices && json.choices.length) {
      var c0 = json.choices[0];
      if (c0 && c0.message && typeof c0.message.content === 'string') reply = c0.message.content;
      else if (c0 && typeof c0.text === 'string') reply = c0.text;
    }

    if (!reply) {
      return { ok: false, error: 'Пустой ответ модели: ' + String(text).slice(0, 300) };
    }

    return { ok: true, reply: String(reply).trim() };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

function testAi_() {
  var cfg = getAiConfig_();
  if (!cfg.key) {
    return jsonOut({ ok: false, error: 'API-ключ не сохранён: введите его и нажмите «Сохранить».' });
  }

  var res = callAi_([
    { role: 'system', content: cfg.prompt },
    { role: 'user', content: 'Ответь одним коротким предложением: проверка связи, назови себя.' }
  ]);

  if (res.ok) return jsonOut({ ok: true, reply: res.reply });
  return jsonOut({ ok: false, error: res.error });
}

function aiChat_(data) {
  var cfg = getAiConfig_();
  if (!cfg.key) {
    return jsonOut({ ok: false, error: 'ИИ не настроен: в админ-панели укажите API-ключ.' });
  }

  var incoming = Array.isArray(data.messages) ? data.messages : [];
  var clean = [];
  for (var i = 0; i < incoming.length; i++) {
    var m = incoming[i] || {};
    var role = String(m.role || '');
    if (role !== 'user' && role !== 'assistant') continue;
    var content = String(m.content == null ? '' : m.content).slice(0, 4000);
    if (!content) continue;
    clean.push({ role: role, content: content });
  }

  if (!clean.length) return jsonOut({ ok: false, error: 'Пустое сообщение' });

  var messages = [{ role: 'system', content: cfg.prompt }].concat(clean.slice(-20));
  var res = callAi_(messages);

  if (res.ok) return jsonOut({ ok: true, reply: res.reply });
  return jsonOut({ ok: false, error: res.error });
}
