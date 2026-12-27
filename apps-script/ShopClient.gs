/**
 * ЕГАИС Cloud — заказы магазина для клиента (публичное действие).
 * Дополняет Shop.gs: отдаёт все заказы этого устройства по clientId,
 * чтобы окно «Мои заказы» в магазине видело актуальный статус с сервера
 * (админка уже видит «Оплачено», а на телефоне оставалось «Ожидает оплаты»).
 *
 * Файл отдельный, в Apps Script создать «Файл → + → Скрипт» с именем ShopClient
 * и вставить этот текст. Маршрут добавлен в Code.gs (action === 'shopOrdersByClient').
 */

function shopOrdersByClient_(data) {
  var clientId = String(data.clientId == null ? '' : data.clientId).trim().slice(0, 80);
  if (!clientId) return jsonOut({ ok: false, error: 'Не указан клиент' });

  var list = readShopOrders_();
  var out = [];

  for (var i = 0; i < list.length; i++) {
    if (list[i].clientId && list[i].clientId === clientId) {
      out.push({
        id: list[i].id,
        status: list[i].status,
        total: list[i].total,
        createdAt: list[i].createdAt,
        paidAt: list[i].paidAt
      });
    }
  }

  out.sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
  return jsonOut({ ok: true, orders: out, count: out.length });
}
