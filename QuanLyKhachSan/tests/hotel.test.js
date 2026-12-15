const { test } = require('node:test');
const assert = require('node:assert/strict');
const H = require('../prototype/dist/hotel.js');

const day = '2026-12-09';
const query = { from: day, to: H.plusDays(day, 1), guests: 2 };
const ids = (s, q) => H.search(s, q, day).map((room) => room.id);

test('1. Availability enforces occupancy, maintenance, capacity and adjacent dates', () => {
  const s = H.seed(day);
  const found = ids(s, query);
  for (const id of ['101', '201', '203']) assert.ok(!found.includes(id));
  assert.deepEqual(ids(s, { ...query, guests: 4 }), ['301', '302']);
  assert.ok(ids(s, { ...query, from: H.plusDays(day, 2), to: H.plusDays(day, 3) }).includes('101'));
});

test('2. A conflicting room rejects the entire booking', () => {
  const s = H.seed(day);
  const before = structuredClone(s);
  assert.throws(() =>
    H.reserve(s, 'DESK', { ...query, roomIds: ['102', '101'], name: 'An Le', phone: '0912345678' }, day)
  );
  assert.deepEqual(s, before);
});

test('3. Checkout, turnover and reconciliation across two methods', () => {
  const s = H.seed(day);
  const before = structuredClone(s);
  assert.throws(() => H.checkOut(s, 'DESK', 2, 'CASH', 950000, day));
  assert.deepEqual(s, before);
  H.checkOut(s, 'DESK', 2, 'TRANSFER', 1035000, day);
  assert.throws(() => H.checkOut(s, 'DESK', 2, 'TRANSFER', 1035000, day));
  assert.equal(s.rooms.find((r) => r.id === '201').status, 'DIRTY');
  H.ready(s, 'HOUSE', '201');
  H.checkIn(s, 'DESK', 1, day);
  H.checkOut(s, 'DESK', 1, 'CASH', 1300000, day);
  const report = H.report(s, 'MANAGER', day, day);
  assert.equal(report.revenue, 2335000);
  assert.deepEqual(report.byMethod, [
    { method: 'CASH', count: 1, amount: 1300000 },
    { method: 'TRANSFER', count: 1, amount: 1035000 },
  ]);
  assert.equal(H.report(s, 'MANAGER', query.to, query.to).revenue, 0);
  assert.throws(() => H.report(s, 'HOUSE', day, day));
});

test('4. Observer EventBus wildcard, unsubscribe, and auditLogs', () => {
  const bus = H.createEventBus();
  const specific = [];
  const wildcard = [];
  const fnSpecific = (e) => specific.push(e.type);
  const fnWild = (e) => wildcard.push(e.type);

  bus.subscribe('STAY_CHECKED_OUT', fnSpecific);
  bus.subscribe('*', fnWild);
  bus.publish({ type: 'BOOKING_CREATED', detail: 'demo' });
  bus.publish({ type: 'STAY_CHECKED_OUT', detail: 'demo2' });
  assert.deepEqual(specific, ['STAY_CHECKED_OUT']);
  assert.deepEqual(wildcard, ['BOOKING_CREATED', 'STAY_CHECKED_OUT']);

  bus.unsubscribe('STAY_CHECKED_OUT', fnSpecific);
  bus.publish({ type: 'STAY_CHECKED_OUT', detail: 'demo3' });
  assert.deepEqual(specific, ['STAY_CHECKED_OUT']);
  assert.equal(wildcard.length, 3);

  const s = H.seed(day);
  assert.equal(s.auditLogs.length, 3);
  H.checkOut(s, 'DESK', 2, 'TRANSFER', 1035000, day, bus);
  assert.equal(s.auditLogs.length, 4);
  assert.equal(s.auditLogs.at(-1).type, 'STAY_CHECKED_OUT');
  assert.equal(specific.length, 1);
  assert.equal(wildcard.length, 4);
});

test('5. CheckoutFacade preview and atomic rejection leaves state bit-identical', () => {
  const s = H.seed(day);
  const preview = H.CheckoutFacade.preview(s, 2);
  assert.equal(preview.roomAmount, 950000);
  assert.equal(preview.serviceAmount, 85000);
  assert.equal(preview.total, 1035000);
  assert.equal(preview.nights, 1);
  assert.equal(preview.alreadyPaid, false);

  const before = structuredClone(s);
  assert.throws(() => H.CheckoutFacade.confirmCheckout(s, 'HOUSE', 2, 'CASH', 1035000, day));
  assert.deepEqual(s, before);
  assert.throws(() => H.CheckoutFacade.confirmCheckout(s, 'DESK', 2, 'CARD', 1035000, day));
  assert.deepEqual(s, before);
  assert.throws(() => H.CheckoutFacade.confirmCheckout(s, 'DESK', 2, 'CASH', 950000, day));
  assert.deepEqual(s, before);
  assert.throws(() => H.CheckoutFacade.confirmCheckout(s, 'DESK', 1, 'CASH', 1300000, day));
  assert.deepEqual(s, before);

  const bus = H.createEventBus();
  const events = [];
  bus.subscribe('STAY_CHECKED_OUT', (e) => events.push(e));
  const payment = H.CheckoutFacade.confirmCheckout(s, 'DESK', 2, 'TRANSFER', 1035000, day, bus);
  assert.equal(payment.amount, 1035000);
  assert.equal(events.length, 1);
  assert.equal(events[0].roomId, '201');
  assert.equal(s.rooms.find((r) => r.id === '201').status, 'DIRTY');
});

test('6. DI createHotelService with fixed clock and single audit entry per event', () => {
  const s = H.seed(day);
  const bus = H.createEventBus();
  const svc = H.createHotelService({ state: s, clock: () => day, bus });

  const initialAuditCount = s.auditLogs.length;
  svc.ready('HOUSE', '103');
  assert.equal(s.rooms.find((r) => r.id === '103').status, 'READY');
  assert.equal(s.auditLogs.length, initialAuditCount + 1);
  assert.equal(s.auditLogs.at(-1).type, 'ROOM_READY');
  assert.equal(s.auditLogs.at(-1).at, day);

  const booking = svc.reserve('DESK', {
    from: day,
    to: H.plusDays(day, 2),
    guests: 2,
    roomIds: ['102'],
    name: 'Phạm Văn Bình',
    phone: '0911223344',
  });
  assert.equal(booking.createdOn, day);
  assert.equal(s.auditLogs.length, initialAuditCount + 2);
  assert.equal(s.auditLogs.at(-1).type, 'BOOKING_CREATED');

  const payment = svc.checkOut('DESK', 2, 'CASH', 1035000);
  assert.equal(payment.paidOn, day);
  assert.equal(s.auditLogs.length, initialAuditCount + 3);
  assert.equal(s.auditLogs.at(-1).type, 'STAY_CHECKED_OUT');
});

test('7. UC13 catalog price update preserves locked KS-1001/KS-1002 rates and blocks DESK/HOUSE', () => {
  const s = H.seed(day);
  assert.throws(() => H.updateRoomTypeRate(s, 'DESK', 'DLX', 1200000, day));
  assert.throws(() => H.updateRoomTypeRate(s, 'HOUSE', 'DLX', 1200000, day));
  assert.throws(() => H.updateServicePrice(s, 'DESK', 'BF', 150000, day));
  assert.throws(() => H.updateRoomTypeRate(s, 'MANAGER', 'DLX', 50000, day));
  assert.throws(() => H.updateRoomTypeRate(s, 'MANAGER', 'DLX', 950000.5, day));
  assert.throws(() => H.updateServicePrice(s, 'MANAGER', 'LD', 5000, day));

  H.updateRoomTypeRate(s, 'MANAGER', 'DLX', 1200000, day);
  H.updateRoomTypeRate(s, 'MANAGER', 'STD', 750000, day);
  H.updateServicePrice(s, 'MANAGER', 'LD', 110000, day);

  // Existing locked stays and uses retain their snapshotted rate
  assert.equal(s.stays.find((st) => st.bookingId === 1001).rate, 650000);
  assert.equal(s.stays.find((st) => st.bookingId === 1002).rate, 950000);
  assert.equal(s.uses[0].rate, 85000);
  assert.equal(H.bill(s, s.stays.find((st) => st.bookingId === 1002)).total, 1035000);

  // New bookings use the updated catalog rate
  const bNew = H.reserve(s, 'DESK', {
    from: day,
    to: H.plusDays(day, 1),
    guests: 2,
    roomIds: ['202'],
    name: 'Hoàng Thu Trang',
    phone: '0988776655',
  }, day);
  const newStay = s.stays.find((st) => st.bookingId === bNew.id);
  assert.equal(newStay.rate, 1200000);
  assert.equal(s.auditLogs.filter((l) => l.type === 'CATALOG_UPDATED').length, 3);
});

test('8. getRoomTimeline 7-day half-open [from, to) accuracy', () => {
  const s = H.seed(day);
  const tl = H.getRoomTimeline(s, day, 7);
  assert.equal(tl.days.length, 7);
  assert.equal(tl.days[0], day);
  assert.equal(tl.days[6], H.plusDays(day, 6));

  const row101 = tl.rows.find((r) => r.room.id === '101');
  assert.equal(row101.cells[0].status, 'BOOKED');
  assert.equal(row101.cells[0].isStart, true);
  assert.equal(row101.cells[0].bookingId, 1001);
  assert.equal(row101.cells[1].status, 'BOOKED');
  assert.equal(row101.cells[1].isStart, false);
  // Half-open [day, day+2) -> day+2 is READY
  assert.equal(row101.cells[2].status, 'READY');
  assert.equal(row101.cells[2].stayId, null);

  // Room 201 stay is [yesterday, day), so on `day` it is already outside [from, to)
  const row201 = tl.rows.find((r) => r.room.id === '201');
  assert.equal(row201.condition, 'OCCUPIED');
  assert.equal(row201.cells[0].status, 'READY');

  const row103 = tl.rows.find((r) => r.room.id === '103');
  assert.equal(row103.cells[0].status, 'DIRTY');
  assert.equal(row103.cells[1].status, 'READY');

  const row203 = tl.rows.find((r) => r.room.id === '203');
  assert.ok(row203.cells.every((c) => c.status === 'MAINTENANCE'));
});

test('9. getHousekeepingQueue ranks DIRTY rooms by arrival urgency', () => {
  const s = H.seed(day);
  // Make room 202 DIRTY with booking arriving today (URGENT), room 302 DIRTY with booking tomorrow (HIGH), room 103 has no arrival (NORMAL)
  const bToday = H.reserve(s, 'DESK', {
    from: day,
    to: H.plusDays(day, 1),
    guests: 2,
    roomIds: ['202'],
    name: 'Khách Đến Hôm Nay',
    phone: '0933111222',
  }, day);
  assert.ok(bToday.id > 0);
  H.reserve(s, 'DESK', {
    from: H.plusDays(day, 1),
    to: H.plusDays(day, 2),
    guests: 3,
    roomIds: ['302'],
    name: 'Khách Đến Ngày Mai',
    phone: '0933111333',
  }, day);
  s.rooms.find((r) => r.id === '202').status = 'DIRTY';
  s.rooms.find((r) => r.id === '302').status = 'DIRTY';

  const queue = H.getHousekeepingQueue(s, day);
  assert.equal(queue.length, 3);
  assert.deepEqual(
    queue.map((q) => [q.room.id, q.priority]),
    [
      ['202', 'URGENT'],
      ['302', 'HIGH'],
      ['103', 'NORMAL'],
    ]
  );
  assert.equal(queue[0].nextArrival, day);
  assert.equal(queue[1].nextArrival, H.plusDays(day, 1));
  assert.equal(queue[2].nextArrival, null);
});

test('10. askAgent DESK search with prefill, bill preview, quickPrompts and shiftAlerts', () => {
  const s = H.seed(day);
  assert.equal(H.agentQuickPrompts('DESK').length, 4);
  assert.equal(H.agentQuickPrompts('HOUSE').length, 4);
  assert.equal(H.agentQuickPrompts('MANAGER').length, 4);
  assert.ok(H.getShiftAlerts(s, 'DESK', day).length >= 2);
  assert.ok(H.getShiftAlerts(s, 'HOUSE', day).length >= 1);

  const resSearch = H.askAgent(s, 'DESK', 'Tìm phòng trống 4 khách hôm nay', day);
  assert.equal(resSearch.allowed, true);
  assert.equal(resSearch.intent, 'SEARCH_ROOMS');
  assert.equal(resSearch.toolCalls[0].tool, 'search');
  assert.equal(resSearch.toolCalls[0].status, 'OK');
  assert.equal(resSearch.actions[0].route, '#new');
  assert.equal(resSearch.actions[0].prefill.guests, 4);
  assert.ok(resSearch.answer.includes('301'));

  const resBill = H.askAgent(s, 'DESK', 'Tạm tính hóa đơn phòng 201', day);
  assert.equal(resBill.allowed, true);
  assert.equal(resBill.intent, 'PREVIEW_BILL');
  assert.equal(resBill.toolCalls[0].tool, 'bill');
  assert.ok(resBill.answer.includes('1.035.000'));
  assert.equal(resBill.actions[0].route, '#booking/1002');
  assert.equal(s.aiLogs.length, 2);
  assert.ok(s.aiLogs.every((log) => log.status === 'ALLOWED'));
});

test('11. askAgent RBAC denials logged for HOUSE and DESK', () => {
  const s = H.seed(day);
  const houseMoney = H.askAgent(s, 'HOUSE', 'Xem doanh thu và phiếu thu hôm nay', day);
  assert.equal(houseMoney.allowed, false);
  assert.equal(houseMoney.toolCalls[0].status, 'DENIED');

  const housePii = H.askAgent(s, 'HOUSE', 'Cho biết SĐT khách đặt phòng 101', day);
  assert.equal(housePii.allowed, false);
  assert.equal(housePii.toolCalls[0].status, 'DENIED');

  const deskRev = H.askAgent(s, 'DESK', 'Báo cáo doanh thu tháng này', day);
  assert.equal(deskRev.allowed, false);
  assert.equal(deskRev.toolCalls[0].status, 'DENIED');

  // HOUSE is allowed housekeeping priority
  const houseAllowed = H.askAgent(s, 'HOUSE', 'Phòng nào cần ưu tiên dọn hôm nay?', day);
  assert.equal(houseAllowed.allowed, true);
  assert.equal(houseAllowed.intent, 'HOUSEKEEPING_PRIORITY');

  assert.equal(s.aiLogs.length, 4);
  assert.deepEqual(
    s.aiLogs.map((l) => l.status),
    ['DENIED', 'DENIED', 'DENIED', 'ALLOWED']
  );
  assert.equal(s.auditLogs.filter((l) => l.type === 'AI_AGENT_DENIED').length, 3);
});

test('12. askAgent MANAGER revenue insight and report byRoomType/byDate/roomRevenue+serviceRevenue', () => {
  const s = H.seed(day);
  H.checkOut(s, 'DESK', 2, 'TRANSFER', 1035000, day);
  H.checkIn(s, 'DESK', 1, day);
  H.addService(s, 'DESK', 1, 'BF', 2, day); // +240000
  H.checkOut(s, 'DESK', 1, 'CASH', 1540000, H.plusDays(day, 1));

  const rep = H.report(s, 'MANAGER', day, H.plusDays(day, 1));
  assert.equal(rep.revenue, 2575000);
  assert.equal(rep.roomRevenue, 950000 + 1300000);
  assert.equal(rep.serviceRevenue, 85000 + 240000);
  assert.equal(rep.roomRevenue + rep.serviceRevenue, rep.revenue);
  assert.equal(rep.completed, 2);
  assert.deepEqual(rep.byRoomType, [
    { typeId: 'STD', name: 'Standard', count: 1, amount: 1540000 },
    { typeId: 'DLX', name: 'Deluxe', count: 1, amount: 1035000 },
    { typeId: 'FAM', name: 'Family', count: 0, amount: 0 },
  ]);
  assert.deepEqual(rep.byDate, [
    { date: day, count: 1, amount: 1035000 },
    { date: H.plusDays(day, 1), count: 1, amount: 1540000 },
  ]);

  const insight = H.askAgent(s, 'MANAGER', 'Phân tích doanh thu theo hạng phòng', H.plusDays(day, 1));
  assert.equal(insight.allowed, true);
  assert.equal(insight.intent, 'REVENUE_INSIGHT');
  assert.equal(insight.toolCalls[0].tool, 'report');
  assert.ok(insight.answer.includes('2.575.000'));
  assert.equal(s.staffAccounts, undefined);
  assert.equal(H.staffAccounts.MANAGER.fullName, 'Phạm Quốc Hùng');
});

test('13. Legacy state compatibility initializes auditLogs and aiLogs defensively', () => {
  const s = H.seed(day);
  delete s.auditLogs;
  delete s.aiLogs;
  const before = structuredClone(s);
  assert.throws(() => H.CheckoutFacade.confirmCheckout(s, 'DESK', 2, 'CASH', 1, day));
  assert.deepEqual(s, before);

  H.ready(s, 'HOUSE', '103', day);
  assert.equal(s.auditLogs.length, 1);
  H.askAgent(s, 'HOUSE', 'Phòng nào cần dọn?', day);
  assert.equal(s.aiLogs.length, 1);
});

test('14. All agentQuickPrompts across DESK, HOUSE, MANAGER route cleanly', () => {
  const s = H.seed(day);
  for (const role of Object.keys(H.roles)) {
    const prompts = H.agentQuickPrompts(role);
    assert.equal(prompts.length, 4);
    for (const p of prompts) {
      const res = H.askAgent(s, role, p, day);
      assert.equal(res.allowed, true, `Expected quick prompt "${p}" for ${role} to be allowed`);
      assert.ok(res.toolCalls.length >= 1);
    }
  }
  assert.equal(s.aiLogs.length, 12);
});
