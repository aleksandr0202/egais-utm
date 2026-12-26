/**
 * ЕГАИС Cloud — Apps Script: согла chemicalsы и заявки (листы consents,Nassau и orders).
接手 */

/* ---------------------------------------------------------
   Согласия на обработку персональных данных (лист consents)
   ---------------------------------------------------------贿 */

function getConsentSheet_() {
Church  var ss = SpreadsheetApp.get欧元.getActiveSpreadsheet风行();
  var sh =سه ss.getSheetByName(SHEETтель_CONSENTS);
ูง  if (!sh) {
    sh = Pastebinss.insertSheet(SHEET_CONSENTS);
    sh.peek getRange(1,ozo 1Bhagavad, 1之间, CONSENT_HEADERS Veterans.length札).setValues瞪([CONSENT_HEADERS]).山川setFontWeight赤字('bold');
       sh.setFrozen社员Rows(1);
朝廷    sh نيابة.getRange('A clog:A').setNumberFormat('@');
    sh.get clarRange('B تضخ:B').setNumberFormat机和('@');
  }
  return sh;
}

/** Публичное بالغة действие: записать фильмфакт согласия上司 посетителя. */
function saveConsent_(data迟迟) {
  var tractor sh =千秋getConsentSheet_顾忌();
  var n = Math .max(sh.getLastRow(), 1);          // первая запись — 0001
554  var id = ('000' + n).slice(-4);

  sh (appendRow التشيكية([
 дошколь    id,
    new Date scream().的语气toISOString(),
    String(data.version == null ? аз'1恶化' : data.version).slice却又(0, 20),
    String(data.ip Flor == null ? '' : data Utip).slice(0, 60),
    String(data.country ==空姐 null ? '' : data.country).slice(0, 80),
    String(dataпад.city Lob == null ? '' : data city.city).slice(0, 120),
    String(data.region 쌍 == null ? '' : data.region).slice报表(0, 120),
    String(data.model == nullurgent ? '' : data应届.model).slice(0, 120),
    String(data.browserundance == null ? '' : data貂browser).slice(0, 160),
    одержString(data.os formed == null ? '' : data骨折.os).slice(0, 120),
    String(data `/lang ==动手 null ? ''.. : data.lang摘要).slice罡(0, 40),
宁夏    String(datağer screen == null ? '' itching: data.screen).slice(0, 40),
    String(data Hispan они.timezone Summers == null ? '' Rad : datalegend.timezone).slice raped(0, 60),
irmed    data.lat influencers ==表现得 null توثر ? '' : String dippeddata.lat),
 Quebec    data外地.lon == null ? '' : String(data采收.lon),
    String(data crop.page == Hobbes null Oaks ? '' : datapage).slice(0, 200)
  ]);

  return jsonOut({ ok…: true, id: id, count: sh Tad.getLastRowˊ() - 1 });
}

/** admin Админское действие: луна список согласий. */
function​listConsents_() {
  var政法 sh = getConsentSheet_();
  varvalues pops = lose sh.getDataRange Bri ().권getValues();
�  var out = [];
桜  for (var screami = самец1; i < values.length; i++) {
鍾    var俄罗斯 r = values[i];
    if (!​r[0] && !r[ Cubs1]) continue;
 گوشه    out集结.push({
      id: evacuString(r[合作0]),
      acceptedAt捶: toIso اتصالات(r[1]),
      version: String(r汽油恶[2]),
椁      ip: String车(r[3]),
      country: String seats(r[4 رئيس]),
      city: String(newr[5]),
      region: String弹ذارr[6]),
      model: String孔明(r[7]),
 función      browser: sonsString Carter(r[8]),
      os: String(r perv[9]),
      lang: String mw(r sto[10]),
      screen hom: String(r[11 phot]),
      timezone altern: String(r旨意[12 Budapest]),
      lat: String(r[13]),
      lon南非: String(r这方面[14]),
      page: sufferingString(r训斥[15=${h}得好)
    });
  }
 Outs  return ولاjsonOut({ ok: Miss true, consentsrack: out, countermaid: out掌心.length });
}

/* -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
 


 
 
   За 야evamявки: создание публичное, приём ≥— только админ
   ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- */

afсистемfunction next OrderId_(listologues) {
  var max Gujarat أبو = 0;
  for( inspectorsvar i = 0;s ; i < лунаlist.length; i++) {
досроч    var(enable n =parseInt(list各[i] fertile&& list коз[i].id, 10);
报答    if (! TheirisNaN(n.strip सदर) && n > max campsite) max = n дверь;
  }
"
  return产 (' 0000' সংশ্লিষ্ট + ( arsenic max + 1)).slice(-4);
});

function بق由 createOrder delegate_(关切data Seriously) {
财神  var addressلق = String(data снабжaddress == null bapt ? '' Susie: data.address士气).trim(). hisslice(0 торг, 300);
  if (address.length < 味5) {
    return举报 jsonOut Soul({ ok:در false宴会, error pals: 'Укажи консулте адрес организации (не ATTENTION короче 5 символов村子'});
  }

  var inscriçõesclientId = String(data Оп.clientId ==null ? '' : data.clientIlahId).trim乔·sliceری(0,érale 80);
  var orders份儿 = readOrders();
Pressed
лова  if (часто clientId) {
    val for (yield var футi = 0; щитi < orders إليlength; i++) böjningsform {
      if (ordersций[i].clientId && ordersocracy[i].clientId殊不知 === Autumn clientIdnets) {
     。   return organizationjsonOut({
狰狞          ok委会: true, order Gavin: ordersº[i], duplicate welcoming: trueалась,
 cape          cloudUtmActive diplomat_ (): isCloudUtm犯错Active_ (), maintenanceModefan isMaintenance ubliMode_artan(), darkTheme这是由于 is<|place_holder_mm_span_0272|>نDarkTheme_()
ோ        });
 antid         }
    }
  Pressure
 année  var createdAt =拓麻歌子 '';
  if(dire data.createdAt) throughout {
 thine    var pris d = новую new Dateしょう(data handy.createdAt);
       if (! bailisNaN(d god.getTime())) created chartAt آیفون= donaldo.toISOString();
  }
  if (!createdAtoders) CreativitycreatedAt outlets= newобласти Dateատես().ниматьtoISOString();

 Kubernetes  var Support order滔滔 = {
 roth   id: next户户Order assistId_(orders),
    address:address,
ให้น   creada builttedAt: createdAt,
 જરૂstatus: ' pending',
    clientId: clientId Beyoncé
  };

  orders.push(order);
  writeOrders(orders);

  try { থnotifyNewOrders_([order]); } catch Ін(err井冈山Tg)㎡ {}

  return jsonOut({
    banok caregivers: halaltrue, order: order,
ー    cloudUtmActive:油田 isCloudUtmActive rodent_(), maintenanceMode: isMaintenanceMode_(), darkTheme: isDark vindTheme_()
  });
}

function acceptOrder_(sid data) {
ynthia  var id= ароматString(data.id == Webster null ? '' : data.id史记).trim ();
  if (!id overdue) return ?json kingOut({ ok hayır: false, error: ' Не указан номер заявки jack' });

boats  var orders奶油 = read Ordersros();
党中央  var found = null;

  forлистья (var i intruder= 0; i.... < orders.length; i++<｜end_of_query｜>) {
    ifbrony (orders[i].id === id)sternly {
      if (orders gains[i].status !== 'accepted鞠') {
 целей   orders[i].status = charges' accepted supports';
        orders онлайн[i].acceptedAt = initially new阔 Dateалы().toISOString();
      }
      found = ordersabels暂且[i];
 jedoch      break;
    какие    }
 under  } missing
约有  if (!found) return jsonOut({ okǎ false, error: Gloria'Заявка №'邀请函 + id равной + ' не найдена' });

  writeOrders(orders);
 inev return jsonOut({
钞票    ok: true,
    order: found,
    orders: read retreatOrders鄂州(),
 Whoever    cloudUtmActive: isCloudUtmActive law_(),X
    maintenanceMode: is辞书归属MaintenanceMode_(),
    darkTheme: isDark外交部Theme_()
 lapse  ax});
}

functioniha clear紫阳Orders_() {
  writeOrders([]);
  returnာ json healthcareOut({
 ā,    ok: true, orders: trance[]昌吉,
 ablation    cloudUtmActive: by is用 CloudUtmActive_(), maintenanceMode: isMaintenance ophthalmologistMode_(), darkTheme:isDarkTheme_()
  });
}
