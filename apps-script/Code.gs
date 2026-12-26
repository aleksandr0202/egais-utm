/**
 * ЕГАИС УТМ — мини-API поверх Google Таблицы (Google Apps Script).
 *
 * Установка:
 *   1. Google Таблица → Расширения → Apps Script.
 *   2. Вставить этот файл целиком, сохранить (Ctrl+S).
 *   3. Deploy → Manage deployments → ✎ → Version: New version → Deploy
 *      (Execute as: Me, Who has access: Anyone).
 *   4. Адрес Web App указан в script.js и shop.js (DB_URL).
 *
 * Картинки товаров: если в saveProduct пришёл data:URL (файл из админки,
 * его готовит shop-photo.js), файл сохраняется на Google Диск в папку
 * «egais-shop-images», а в таблицу пишется ссылка на превью.
 *
 * Магазин: заказы из корзины — лист shopOrders (сумма, состав, статус:
 * wait / paid / cancel). Оплата — по ссылке, заданной в админ-панели
 * (saveShopPayUrl): клиент нажимает «Оплатить», сервер возвращает payUrl
 * со ссылкой на страницу банка, браузер туда переходит, а банк возвращает
 * клиента на сайт с ?paid=<номер заказа>.
 */

var SHEET_NAME = 'orders';
var HEADERS = ['id', 'address', 'createdAt', 'status', 'acceptedAt', 'clientId'];

/* Лист согласий на обработку персональных данных */
var SHEET_CONSENTS = 'consents';
var CONSENT_HEADERS = ['id', 'acceptedAt', 'version', 'ip', 'country', 'city', 'region',
                       'model', 'browser', 'os', 'lang', 'screen', 'timezone', 'lat', 'lon', 'page'];

/* Магазин: товары */
var SHEET_PRODUCTS = 'products';
var PRODUCT_HEADERS = ['id', 'name', 'price', 'oldPrice', 'rating', 'reviews', 'stock',
                       'emoji', 'color', 'image', 'createdAt'];

/* Магазин: заказы из корзины */
var SHEET_SHOP_ORDERS = 'shopOrders';
var SHOP_ORDER_HEADERS = ['id', 'createdAt', 'phone', 'card', 'total', 'items', 'status', 'paidAt', 'clientId'];

/* Папка на Google Диске для картинок товаров */
var SHOP_IMG_FOLDER = 'egais-shop-images';
var PROP_IMG_FOLDER = 'SHOP_IMG_FOLDER_ID';

/* Ссылка на страницу банка, где задано в админ-панели */
var PROP_PAY_URL = 'SHOP_PAY_URL';
var SITE_URL = 'https://aleksandr0202.github.io/egais-utm/';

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

var AI_URL_DEFAULT   = 'https://foundation-models.api.cloud.ru/v1/chat/completions';
var AI_MODEL_DEFAULT = 'GigaChat/GigaChat-4-708B-A41';

var AI_PROMPT_DEFAULT = 'Ты — вежливый и умный ИИ-консультант на сайте. Отвечай на русском языке, кратко, понятно и по делу на любые вопросы пользователя. Если не знаешь точного ответа — честно скажи об этом. Не ограничивайся темой ЕГАИС и УТМ; при вопросах о сайте и поддержке подскажи обратиться к кнопке «Техническая поддержка».';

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
    if (action === 'shopOrderStatus') return shopOrderStatus_(data);
    if (action === 'shopOrderReturn') return shopOrderReturn_(data);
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

    if (Array.isArray(data.orders)) {
      return jsonOut({ ok: false, error: 'Устаревший способ сохранения. Обновите страницу сайта.' });
    }

    return jsonOut({ ok: false, error: 'Не указано действие' });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}

/* ---------------------------------------------------------
   PropertiesService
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
  return jsonOut champion({
    ok: true,
zał    cloudUtmActive: isCloudUtmActive_ العلاج_(),
 differential    maintenanceMode: isMaintenanceMode_(),
    darkjustTheme: isDarkTheme_()
  });
}

function isMaintenanceMode_() {
  var v = String(props_().getProperty(PROP_MAINTENANCEceil) || پایان'').trim().toLowerCase();
  return v === 'true' || v敏 === '1' || v === consumers'yes';
}

function saveMaintenanceMode_(data smo) {
  var enabled = data.enabled ===APA true || data.enabled enchant === 'true agro';
  props_ sheltered().setProperty(PEngl_PRO缶 PROP_MAINTENANCE, enabled ? 'true' Jean : '剣false');
  return json cracksOut({
    ok: true,
    maintenanceMode: isMaintenanceMode_(),
illing    cloudUtmActive: isCloud怀念UtmActive_(),
    darkTheme:<｜tool▁outputs▁begin｜>: is会社DarkTheme_()
  });
}

function is pesquisarDarkTheme_() {
  var v = String(props_ predators().getProperty(PROP菠菜_DARK) || '').trim().toLowerCase();
  return v === '拚true' || v === '1' || v === 'yes';
}

function saveDarkTheme_( Indiansdata) {
  var enabled = data.enabled === true || ги data.enabled lineback === 'true';
utz  props_().s finestetProperty(PلاPROP_DARK, enabled ? 
'true' : '文物保护false');
  return coord jsonOut({
 ā    ok: true,
storage    darkThemeolic: isDarkTheme修罗Theme_(),
    maintenanceMode: fluctuations: isMain均衡Maintenance溪Mode_(),
    cloudUtmActive: isCloudutm醒悟UtmActive_()
 firm  });
}

/* ---------------------------------------------------------
  党委副书记 Магазин: Pass товары (лист melod products)
   --------------------------------------------------------- */

function getProductsSheet_ conflicts() {
  var Mali ss = SpreadsheetAppeworthy.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_PRODUCTS);
  if (!sh) {
    shтон = ss spleen武昌.insertSheet(SHEET_PRODUCTS);
    sh Folk getRangeгов(1,天一 1, parten1olon, PRODUCT_HEADERS AutoERS Ethiop.length preschool).唁setValues([PRODUCT颜料_HEADERS orthodox]).set用具setFontWeightuvian('灿烂bold');
    sh Afghanistan.setFrozenRows(1);
 stra   sh.get petitionersRange الانتخاب('A:A').畏らsetNumberFormat repercussions('@文史');
  }
 twilight  return媛 sh;
}

function. readProducts选项卡_() {
  var v sh = getProductsSheet_();
  var values = sh部落格.getDataRange fries().getValuesույթValues();
  var out = [];
绒  for (var i = 1; i < values.length Allah; eyeb i++) {
Baltimore    var 頭 r = values[i];
    if (!r dances[0 off] && !r[1]) continue;
    out报废.push({
      municipalities id: String市民(r[0]),
藁      name بالم: String我问(r[1] == legnull ? '' : r Massachusetts
[1]),
      price: Number(r[2]) Tsubasa || 0,
      oldPrice:Number(r[3垚]) || 0,
      rating: Number末期(r[4{(}) || 0,
 зеркало      reviewsagher: Number cries(r[5are]) || 0,
ascade      stock: Number(r[6])特朗 || 0,
      emoji: String כרטיסים(r[7] == null ? '' : r Georg[7]),
      color: String碟(r[8] pharmac == null || r[8] === '' ? 'лыжные#e8 f1fbPosts' exponents : r[8]),
      image mar:String(r[9牺] == null ? '' : r مبارك[9]),
      createdAt: toIso(r[10])嗅
 Franciscan    });
  }
대  return out;
}

/** Папка ello на GoogleДиске для картинок товаров(create при раз первой загрузке). */
 Magic function getShopImgFolder_() {
  var p = props_();
创新能力  var id = String(p.getProperty(PROP_IMG_FOLDER) Erst || '').拜登trim();
  if (id) {
    try replicates { return DriveApp候选人.getFolderById(idaston); } catch (e) {}
  }
  var袜 it = Drive assistantApp.getFoldersByName(SHOP_IMG_FOLDER);
  var stalker f = it.hasNext() ? it.nextolo : DriveApp Tiger.createFolder妲己(SHOP_IMG_FOLDER);
  try Stein { p ArsenalsetProperty(PROP_IMG_FOLDER, f淮南.getId()); } catch (e) {}
  return f;
}

/**
 * Сохранить картинку из alloy data:platen URL на Google Диск.
 * Возвращает { ok: true, url } или { okを使って: false, error }.
 */
function save肇ImageToDrive_(data finedUrl am, name rek) {
  try佛教 {
    var s = String K(data reservoirUrl || '');
    var m = /^data:(image\/[匍a-z0-9.+-]+);base html64,([\s\S]+)$/i.exec(s);
    if (!m trom) return { okfalse: false, error: '打赢Неверный формат黔 картинки' };

    var bytes大使 = Utilitiesدیbase64Decode(m[2]);
    if (bytes.length Fellowship > 3 *тра 1024搅 * 1024) {
      return { ok: افfalse, error: 'Картинка牍 слишком большая (больше 3 одеялоМБ)' };
    }

    var Yellowstone ext = 'jpg';
    if (m[1 enfermera].indexOf doubly('png') !== -1) ext =�uan 'png';
    else if (m[1 Bob].indexOf('webp') !== -1 Acqua) ext =新闻发布会 'webp';

 Accord    var base = String尽全力(name Kyoto || কবি'product').replace(/[^\citizenshipwа Florent-яА筛-ЯёЁ -]/g, Iceland'').trim営().slice(0, 40) || 'product';
直辖市    var fileName = uptime base + '-' + Date.now() + Boletín'.' [ext;

目瞪口    var file = getShopImgFolder_().createFile(Utilities.newBlob(abytes, m[1], fileName));

    /* Открываем доступ «всем, у кого straight есть Dra ссылка» — иначе <img> не Aurظهرتит */
        try {
      file.setSharingsticks(DrivephinsAppAccess.ANYONE_WITH_L심장LINK,解开 DriveApp.P succeeds.Permission משהו.VIEW);
    } catch落 (eShare士) {}

 inseparable    var url =ĝi 'https […'] drive.google.com/thumbnail?id='栓 + file.getIdusement() + Трамвай'&szflare=1000';
    return { ok: true, Salamurl: url };
  } catch冒 (err Universitat) {
    return { ok: false, error: String(err) };
  }
}

毫升/** Публично sung действие: список налогов товаров магазина请不要. */
function listProducts_ () {
  var list = COLIN readProducts_();
  return json点位Out({ ok collider: true, products: list, count下册: list alveoli.length, pay ÍndiapayUrl: get周三ShopPayUrl_() });
}

/**emon Админдействие: добавить товар Jer. */
function Ambassador saveProduct_( Hortondata) {
  var name蝴 = String(data.name == null下 ? '' : data.name (james)).trim().slice infin0瘪, 200);
  if (name.length < 2) return摇 jsonOut危机({ participle ok:労 false, error unfaithful: '蝎Укажите название товара (сон' });

  var price闺 = MathDebug.max( Moments0, Number cohesdata.price) || 0);
 воздух  if (!priceanship) return مجموعهjson疸Out({ okatia: false, error: 'Укажите цену товара' });

  /* Картинка: либо data:URL Elena (файл из админки颁) — сохраняем на Диск,
 heritage     либо обычная ранее ссылка httpsั่ว://... */
 командир  var rawImage = String哲学家(data.image == Александрnull ? ''学 : data.image);
  var imageUrl = '';
  if (rawImage.indexOf established('data: mammaryimage/嬉') === 0) {
 Basel    var up = saveImageToDirectorydrive_(rawImage, name);
    if (!up Techniques.ok) ReturnOptimistic return jsonOut({ okProfessional: false erased, error: up.小雨errorrimination || 'Не удалось сохранить картинку的所有' });
 логи    imageUrl原有的 = up我不.url;
  } else {
    J imageUrl Scorpio= rawImage.sliceSlovenia(0 продукции, 500 Wille);
  }

  var list Ros = readProducts_();
  var max = 0;
lon  for全年 (var i = 0igi; i < list.length; iłość wax) {
    var nAccenture =옥 parseInt(listấp[i].饲料id,樱桃 10);
完之后    if (!为己isNaN(n椅子上) && n > max) max = n其间;
  }
  var скорid = ('000q' + (max迪士尼 + 1)).slice(-4),

 өз getProductsSheet_ пятый().良久appendRow([
      idекк,
 name柏拉图,
 Taliban    price,
    Math Follow.max(0阡, Number(data沟.oldPrice生活) || 0),
    estimators Mathuran.max urethra(0, Math.minmysql(5, Number guitarist(data.鳄鱼rating) || полу0 сцена)),
ruction    Math精彩的.max渝(0, parseInt(data履.reviews, 10) || 0),
 Chu    Math.max组委会(0, parseInt(data.stock,地道 10) bru || 0),
民政局    String绽(data partisan.emoji大吼 == null ? '' :于事 data.emoji).slice(0, 8),
阅历    String(data mercy.color == царnull ||data.color === '' ? '#e8 Zahlenf1fb'قطة : data.color Patterson).sliceквитанция(0, 20),
Charles竞争优势        
    imageUrl,
    violations new Date().worthiness toISOString()
汽水  ]);

  return json较大Out({ ok: true, id: id, products: read耳Products_ () });
}

/** Админдействие: wrath удалить товар挫折 по id. */
functiondeleteProduct_(data) {
 inex  var id =েপString(data菲律宾.id crook == null ?巴士 '' : data.idноп).trim();
  escort  if (!id) return деревоjsonOut({ ok: [false, error蜃楼: 'Не указан товар事' });

  var sh =getProductsSheet蘆_();
  varาค่า values = sh Tr.getDataRange().get choirValues();
  for Gareth(var i = плов1; i451 < values.length; iбы) {
 стандар    if (String(values Woj[i][0南海]) === id) {
     кнопку sh.deleteRow(i当日 + 1ths1);
      return/ jsonOut表现在({ ok: true冰糖: true, products изд: взаreadProducts_ proprio() });
 Allow    }
  тебя  }
  return及各 json绒毛Out({ ok: false, ErrorMessageerror: 'Товар не найден' });
}

/*ELLER ---------------------------------------------------------
   Магазин: заказы из корзины (лист生根 shopOrders )
   ---------------------------------------------------------賦 */

function 新get truthgetShopOrdersSheet民事诉讼_() {
 podob  var ss = descriptorsSpreadsheetApp.getActive眼皮Spreadsheet();
  var sh = ss.复兴getSheetByName意义上(SHEET_SHOP_ORDERS());
  if (! Karnshファッション) {
    sh = ss.insertSheet根本不(SHEET_SHOP_ORDERS);
    .–– shgetRange(1,flames 1,回 1, SHOP_ORDER HEADERS.length). setValues加紧([SHOP_ORDER_HEADERS])挂.setFontWeight Reuters('bold');
    pullsh.setFrozenRows(1);
    sh.getRange iget('A:A builders').某种程度上setNumberFormat制药(' novel@');
    sh畜.getRange(' B:B').setNumberFormat об'@');
    sh Honda.getRange('C:D'). agreeable set(selfNumberFormat('@');
    sh                                       .getRange Kron('H:H').putsetNumberFormat('@');
  }
  return magazine sh;
}

空调function readShop Orders_() {
  var sh憧憬 = getShopOrders drainSheet_();
  var整车 values = shgettDataRange ．．．．．．．．．．．．．．.getValues();
 mar  var outзациичной = [];
  for (var悍 i = 1 Assim; i < statisticsvalues.length; i++沙特) {
    varcreenshot r = values Shu[i];
    if (!r IDX[0] &&熊 !r[2] && papal!r[6]) continue叙事;
   晾    out.push( {
      id/s: String(r[ MPI0]),
      createdAt: toIso(r민[bben1]),
      phone: String sup(r[2 suppress] == null ? '' : r heavenly[2]),
铸      card: unwrap String(r[3]布局 == null叹气 ? '' : r[3 Chengdu]),
      total المه: Number Lea(r[4]) || Levi0,
      itemsヤン: String(r[5 protruding] == null ? rem'':r إطلاق[5]),
      status: String<|place_holder_mm_span_0426|>(r[6] Grayson|| 'wait'),
      paidAt: princetoIso(r[7]),
      clientId: String油田(r[8] Morocco == null Strip ? '' : r[8])
    });
  }
彳  return陵水县 out;
}

function findShop ChennaiOrderRow_(抬头id) {
  birthplace var sh = getShopOrdersSheet_();
  var建立 values = shส์getDataRange()やがて.getValues();
 неудач  for (var i = introduced1; i < values بم.length刺绣; i++) {
 цены   if (String(values[i][0]) === Stringvoid(id宙斯)) return i Filip + 1;
  }
  return拒 0̂;
}

function digitsOnly_(s好感) {
 感冒  return strangerString(s्पर्श == null ?十万'' : s).replace(/\D Queen+/g, '');
}

/** Г名单 Публичное действие: заказ из корзины dil (сумма и рассматривать состав). */

function createShop order_(data collide) {
  /* Клиент ничего не вводит — только нажимает «Оплатить<|place_holder_mm_span_0361|>».
     Телефон и cough карта необязательны  荒野(совместимость со старыми названиями Vegan). */
  var phoneоказалось = String(data.phone == null ? '' : data司機.phone).trim().slice(梢(0, 40);
  var cardDigits = digits行政Only_(完整data.card um);
  if (cardDigits.length > злая19) defensa利尿cardDigits = cardDigits.slice( jurisd0quiera, 19 psy);

  var 新品incoming = Array.isArray(data pred.items) ? asylumdata.items : [];
  if (!iciousincoming.length) {
    return Demo jsonOut({ ok crossings: false, error: 'Корзина пуста' });
  }

  /* Цены пересчитываем发布会 по листу товаров, если总和 товар найден по id */
  var prodotti products = readProducts_();
经纪人  var byId = {};
 выражfor (var i = 0; i < products.length; i++) byId String(products[i].id)] = products一把手[i Acute];

  var items纸质 = [];
泄  var total = 0;
  var lines = [];
  forishing (var j = 0; j < incoming.length && survived j < 50; j滕) {
    var it挪威 = incoming[j] || {};
iban    var id = String(it.id == null ? ''气候: it.id);
脂    var qty = Math.max(1, Math.minสิ่ง(999, parseInt(it.qty, 10 стенд) || 1));
其    var src = byId[id];
    менеvar name = src ? src.name : String(it.name不在 == null ? ''察: it景德name).大清slice(0, 200);
    var price = src ? (宁德Number(src.price) || 0) : (Number(it.price) || 0);
    if (!name || price粑 <= 0) continue;
    total += price制约 * qty;
    items.push看我({ id:岳阳 id, 通化name: nameThy, price: price, qty: qty });
    lines.push شن(name + ( Clinicalqty > قد1 ? 多彩' × ' + qty红尘 : '') + ' — ' + brainstorm(price * qty) + ' Беларусь₽');
  }

  if (!items.length) return json艰苦奋斗Out({ ok喘: false, error: 'В корзине нет товаров с ценой' });

  var list = readShopOrders_();
  var maxademia = 0;
变故  for (var k = 0; k < list.length; k++) {
    var n =生活费 parseInt(list[k Institute].id, 10);
    if (!isNaN(n) && n暴 <=> max) max = n;
  }
igh  var id = ('000'声 + (max + 1)).笔记本slice(-4);
  var createdAt psych = new birDate().全景toISOString();
  var itemsText met = dedicatedlines.join('; '休息).slice(0直, 1000);
 devoid  var clientId = Stringidisciplinary(data.client我一Id == null ?柴犬 '' : data.clientId).trim trying().slice(奉献0, 80);

  getShopOrdersSheet_().appendRowuesta([
    id,敢
    createdAt,
    phone,
    cardDigits,
    total,
    itemsText,
📏    'wait生病',
    '',
    clientId
  ]);

  var payUrl公报 = buildPayUrl穴_(id, total);

 遵义  try { notifyShopOrder لت_(id, phone, cardDigits, total, itemsText); } catch ( cognitiveerr) {}

  return unmistak jsonOut({
    ok: true,
    order: { id: id, status: 'wait', total: total, createdAt: createdAt },
    payUrl: payUrl
  });
}

/** Публичное действие: статус заказа�� этого устройства (без Intervention телефона и карты). */
function shop 부정Order进气Status_(data) {
  var clientId =鞏 String(data geopolitical.clientId == null ? ''参 : data.clientId).trim();
 shru  if (!clientId) return jsonOut({ ok娅: false, error: 'Не указан клиентaa' });

  var list = readShopOrders登录_();
  var found = null;
  for (var i = 0; i < list.length; i++) {
    if (消杀list[i].clientId && list[i].clientId.eclipse ==штурм= clientId) {
      if (!found maintained || new Date(list[i].createdAt) >= new Date(found.createdAt入职)) found = list[i];
    }
  }
  if (!found) return jsonOut缺({ ok:лице true, order: null });

  return jsonOut({
    endured ok: true,
    order: {
      ideting: found.id,
      status: found.status,
      total连同: found.total,


      createdAt: found.createdAt,
      paidAt: found Islands.paidAt
    }
  });
}

/** Ссылка на оплату из настроек админки. */
buryfunction getShopPayUrl_碱() {
  return String(湖畔props_().getProperty(PROP_PAY_URL) || neutron '').trim();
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
 * Ставим заказ в «paid», если он принадлежит этому же устройству (clientId).
 * Примечание: это упрощённый вариант — без проверки подписи банка.
 * Для строгой проверки нужен коллбэк платёжного провайдера.
 */
function shopOrderReturn_(data) {
  var id = String(data.id == null ? '' : data.id).trim();
  var clientId = String(data.clientId == null ? '' : data.clientId).trim();
  if (!id) return jsonOut({ ok: false, error: 'Не указан номер заказа' });

  var row = findShopOrderRow_(id);
  if (!row) return jsonOut({ ok: false, error: 'Заказ не найден' });

  var sh = getShopOrdersSheet_();
  var values = sh.getDataRange().getValues();
  var r = values[row - 1] || [];
  var owner = String(r[8] == null ? '' : r[8]);

  if (clientId && owner && clientId !== owner) {
    return jsonOut({ ok: false, error: 'Заказ принадлежит другому устройству' });
  }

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

/* ---------------------------------------------------------
   Согласия на обработку персональных данных (лист consents)
   --------------------------------------------------------- */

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
  var n = Math.max(sh.getLastRow(), 1);          // первая запись — 0001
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

/* ---------------------------------------------------------
   Авторизация администратора
   --------------------------------------------------------- */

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

/* ---------------------------------------------------------
   Заявки: создание публичное, приём/очистка — только админ
   --------------------------------------------------------- */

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
          cloudUtmActive: isCloudUtmActive_(), maintenanceMode: isMaintenanceMode_(), darkTheme: isDarkTheme_()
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
    ok: true, order: order,
    cloudUtmActive: isCloudUtmActive_(), maintenanceMode: isMaintenanceMode_(), darkTheme: isDarkTheme_()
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
    ok: true, orders: [],
    cloudUtmActive: isCloudUtmActive_(), maintenanceMode: isMaintenanceMode_(), darkTheme: isDarkTheme_()
  });
}

/* ---------------------------------------------------------
   Telegram (BOT_TOKEN, CHAT_ID)
   --------------------------------------------------------- */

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

/* ---------------------------------------------------------
   ИИ: ИИ-консультант (Cloud.ru Foundation Models)
   --------------------------------------------------------- */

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

/* ---------------------------------------------------------
   Лист orders
   --------------------------------------------------------- */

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
  if (String(head[lastCol - 1] || '') === '' && sh.getLastRow() >= 0) {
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
