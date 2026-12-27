/**
 * ЕГАИС Cloud — очистка истории магазина (заказы из корзины, лист shopOrders).
 * Дополняет Shop.gs / Code.gs. Действие админ-панели: clearShopOrders.
 * Товары (products), личные кабинеты (clients), согласия (consents) и
 * заявки ЕГАИС (orders) НЕ трогаются — для них своё действие clearOrders.
 */

/**
 * Админское действие: очистить историю заказов магазина.
 * Лист shopOrders очищается полностью (шапка остаётся), счётчик заказов
 * начинается заново с 0001.
 */
function clearShopOrders_(data) {
  var sh = getShopOrdersSheet_();
  var last = sh.getLastRow();

  if (last > 1) {
    sh.getRange(2, 1, last - 1, Math.max(sh.getLastColumn(), SHOP_ORDER_HEADERS.length)).clearContent();
  }

  return jsonOut({
    ok: true,
    orders: [],
    count: 0,
    shopClosed: isShopClosed_()
  });
}
