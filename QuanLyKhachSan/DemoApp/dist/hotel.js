(function (root, factory) {
  const hotel = factory();
  if (typeof module === 'object' && module.exports) module.exports = hotel;
  else root.Hotel = hotel;
})(globalThis, function () {
  'use strict';

  const roles = { DESK: 'Lễ tân', HOUSE: 'Buồng phòng', MANAGER: 'Quản lý' };
  const staffAccounts = {
    DESK: { id: 1, username: 'letan01', fullName: 'Nguyễn Minh Thư', role: 'DESK' },
    HOUSE: { id: 2, username: 'buong01', fullName: 'Trần Thị Hoa', role: 'HOUSE' },
    MANAGER: { id: 3, username: 'quanly01', fullName: 'Phạm Quốc Hùng', role: 'MANAGER' },
  };
  const permissions = {
    DESK: ['dashboard', 'bookings', 'booking', 'new', 'rooms', 'book', 'cancel', 'checkIn', 'service', 'checkOut', 'ai'],
    HOUSE: ['dashboard', 'rooms', 'ready', 'ai'],
    MANAGER: ['dashboard', 'bookings', 'booking', 'rooms', 'reports', 'catalog', 'ready', 'maintenance', 'manageCatalog', 'ai'],
  };
  const stayLabels = { BOOKED: 'Đã đặt', IN_HOUSE: 'Đang lưu trú', COMPLETED: 'Đã trả', CANCELLED: 'Đã hủy' };
  const roomLabels = { READY: 'Sẵn sàng', DIRTY: 'Cần dọn', MAINTENANCE: 'Bảo trì', OCCUPIED: 'Có khách' };
  const bookingLabels = { CONFIRMED: 'Đã xác nhận', IN_PROGRESS: 'Đang thực hiện', CLOSED: 'Đã kết thúc', CANCELLED: 'Đã hủy' };
  const methods = { CASH: 'Tiền mặt', TRANSFER: 'Chuyển khoản' };
  const active = new Set(['BOOKED', 'IN_HOUSE']);
  const maxQuantity = 999;

  function dateAt(date = new Date()) {
    const parts = [date.getFullYear(), date.getMonth() + 1, date.getDate()];
    return parts.map((part, index) => String(part).padStart(index === 0 ? 4 : 2, '0')).join('-');
  }

  function plusDays(day, offset) {
    const [year, month, date] = day.split('-').map(Number);
    return dateAt(new Date(year, month - 1, date + offset, 12));
  }

  function validDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    return dateAt(new Date(value + 'T12:00:00')) === value;
  }

  function nights(from, to) {
    return (Date.parse(to) - Date.parse(from)) / 86400000;
  }

  function formatMoney(amount) {
    return String(Math.round(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + 'đ';
  }

  function ensure(condition, message) {
    if (!condition) throw new Error(message);
  }

  function can(role, action) {
    return Boolean(permissions[role]?.includes(action));
  }

  function requirePermission(role, action) {
    ensure(can(role, action), 'Vai trò hiện tại không có quyền thực hiện thao tác này.');
  }

  function labelsForBooking(stays) {
    if (stays.every((stay) => stay.status === 'CANCELLED')) return 'CANCELLED';
    if (stays.every((stay) => !active.has(stay.status))) return 'CLOSED';
    if (stays.some((stay) => ['IN_HOUSE', 'COMPLETED'].includes(stay.status))) return 'IN_PROGRESS';
    return 'CONFIRMED';
  }

  function roomStatus(state, room) {
    return state.stays.some((stay) => stay.roomId === room.id && stay.status === 'IN_HOUSE')
      ? 'OCCUPIED' : room.status;
  }

  function nextId(items, initial = 1) {
    return Math.max(initial - 1, ...items.map((item) => item.id)) + 1;
  }

  function appendAuditLog(state, entry) {
    state.auditLogs ??= [];
    const account = staffAccounts[entry.role];
    state.auditLogs.push({
      id: nextId(state.auditLogs),
      type: entry.type,
      actor: entry.actor || (account ? account.username : entry.role || 'system'),
      role: entry.role,
      at: entry.at,
      detail: entry.detail,
    });
  }

  function createEventBus() {
    const listeners = new Map();
    function subscribe(eventType, fn) {
      ensure(typeof fn === 'function', 'Listener phải là một hàm.');
      if (!listeners.has(eventType)) listeners.set(eventType, new Set());
      listeners.get(eventType).add(fn);
      return () => unsubscribe(eventType, fn);
    }
    function unsubscribe(eventType, fn) {
      listeners.get(eventType)?.delete(fn);
    }
    function publish(event) {
      if (!event || !event.type) return;
      for (const fn of listeners.get(event.type) || []) fn(event);
      if (event.type !== '*') {
        for (const fn of listeners.get('*') || []) fn(event);
      }
    }
    return { subscribe, unsubscribe, publish };
  }

  function emitDomainEvent(state, bus, event) {
    const payload = { ...event, state };
    if (bus && typeof bus.publish === 'function') {
      bus.publish(payload);
    }
    if (!payload._auditLogged) {
      appendAuditLog(state, payload);
    }
  }

  function seed(today = dateAt()) {
    const [yesterday, tomorrow, afterTomorrow] = [-1, 1, 2].map((offset) => plusDays(today, offset));
    return {
      roomTypes: [
        { id: 'STD', name: 'Standard', capacity: 2, rate: 650000 },
        { id: 'DLX', name: 'Deluxe', capacity: 2, rate: 950000 },
        { id: 'FAM', name: 'Family', capacity: 4, rate: 1350000 },
      ],
      rooms: [
        { id: '101', typeId: 'STD', status: 'READY', floor: 1 },
        { id: '102', typeId: 'STD', status: 'READY', floor: 1 },
        { id: '103', typeId: 'STD', status: 'DIRTY', floor: 1 },
        { id: '201', typeId: 'DLX', status: 'READY', floor: 2 },
        { id: '202', typeId: 'DLX', status: 'READY', floor: 2 },
        { id: '203', typeId: 'DLX', status: 'MAINTENANCE', floor: 2 },
        { id: '301', typeId: 'FAM', status: 'READY', floor: 3 },
        { id: '302', typeId: 'FAM', status: 'READY', floor: 3 },
      ],
      guests: [
        { id: 1, name: 'Nguyễn Minh An', phone: '0900000001' },
        { id: 2, name: 'Trần Ngọc Mai', phone: '0900000002' },
        { id: 3, name: 'Lê Hoàng Nam', phone: '0900000003' },
      ],
      bookings: [
        { id: 1001, guestId: 1, createdOn: yesterday },
        { id: 1002, guestId: 2, createdOn: yesterday },
        { id: 1003, guestId: 3, createdOn: yesterday },
      ],
      stays: [
        { id: 1, bookingId: 1001, roomId: '101', from: today, to: afterTomorrow, guests: 2, rate: 650000, status: 'BOOKED' },
        { id: 2, bookingId: 1002, roomId: '201', from: yesterday, to: today, guests: 2, rate: 950000, status: 'IN_HOUSE', checkedInOn: yesterday },
        { id: 3, bookingId: 1003, roomId: '301', from: tomorrow, to: afterTomorrow, guests: 3, rate: 1350000, status: 'BOOKED' },
      ],
      services: [
        { id: 'BF', name: 'Bữa sáng', rate: 120000 },
        { id: 'LD', name: 'Giặt ủi', rate: 85000 },
        { id: 'MB', name: 'Minibar', rate: 65000 },
        { id: 'AP', name: 'Đưa đón sân bay', rate: 350000 },
        { id: 'SP', name: 'Spa thư giãn', rate: 280000 },
      ],
      uses: [{ id: 1, stayId: 2, serviceId: 'LD', quantity: 1, rate: 85000, usedOn: yesterday }],
      payments: [],
      auditLogs: [
        { id: 1, type: 'CHECK_IN', actor: 'letan01', role: 'DESK', at: yesterday, detail: 'Nhận phòng 201 · Trần Ngọc Mai (KS-1002)' },
        { id: 2, type: 'SERVICE_ADDED', actor: 'letan01', role: 'DESK', at: yesterday, detail: 'Ghi Giặt ủi x1 cho phòng 201 (KS-1002)' },
        { id: 3, type: 'ROOM_MAINTENANCE', actor: 'quanly01', role: 'MANAGER', at: yesterday, detail: 'Chuyển phòng 203 sang trạng thái Bảo trì' },
      ],
      aiLogs: [],
    };
  }

  function search(state, query, today = dateAt()) {
    ensure(validDate(query.from) && validDate(query.to) && query.from >= today && query.to > query.from,
      'Chọn ngày đến từ hôm nay và ngày đi sau ngày đến.');
    ensure(Number.isInteger(query.guests) && query.guests >= 1, 'Số khách mỗi phòng phải là số nguyên dương.');
    return state.rooms.filter((room) => {
      const type = state.roomTypes.find((item) => item.id === room.typeId);
      return room.status !== 'MAINTENANCE' && query.guests <= type.capacity
        && (!query.typeId || room.typeId === query.typeId)
        && !state.stays.some((stay) => stay.roomId === room.id && active.has(stay.status)
          && query.from < stay.to && stay.from < query.to)
        && !(query.from === today && roomStatus(state, room) === 'OCCUPIED');
    });
  }

  function reserve(state, role, input, today = dateAt(), bus = null) {
    requirePermission(role, 'book');
    const name = input.name.trim();
    const phone = input.phone.trim();
    ensure(name.length >= 2 && name.length <= 100, 'Họ tên phải có từ 2 đến 100 ký tự.');
    ensure(/^\+?\d{8,15}$/.test(phone), 'Số điện thoại cần từ 8 đến 15 chữ số, có thể bắt đầu bằng dấu +.');
    const available = new Set(search(state, input, today).map((room) => room.id));
    const roomIds = [...new Set(input.roomIds)];
    ensure(roomIds.length > 0 && roomIds.every((roomId) => available.has(roomId)),
      'Chọn ít nhất một phòng còn phù hợp. Hãy tra phòng lại nếu lịch vừa thay đổi.');

    let guest = state.guests.find((item) => item.phone === phone);
    ensure(!guest || guest.name.toLocaleLowerCase('vi') === name.toLocaleLowerCase('vi'),
      'Số điện thoại đã có trong hồ sơ với tên khác. Kiểm tra lại thông tin khách.');
    guest ??= { id: nextId(state.guests), name, phone };
    const booking = { id: nextId(state.bookings, 1001), guestId: guest.id, createdOn: today };
    const firstStay = nextId(state.stays);
    const stays = roomIds.map((roomId, index) => {
      const room = state.rooms.find((item) => item.id === roomId);
      const type = state.roomTypes.find((item) => item.id === room.typeId);
      return {
        id: firstStay + index, bookingId: booking.id, roomId, from: input.from, to: input.to,
        guests: input.guests, rate: type.rate, status: 'BOOKED',
      };
    });
    if (!state.guests.some((item) => item.id === guest.id)) state.guests.push(guest);
    state.bookings.push(booking);
    state.stays.push(...stays);
    emitDomainEvent(state, bus, {
      type: 'BOOKING_CREATED',
      role,
      at: today,
      bookingId: booking.id,
      roomIds,
      detail: `Tạo phiếu KS-${booking.id} · ${guest.name} (${roomIds.map((id) => `P.${id}`).join(', ')})`,
    });
    return booking;
  }

  function getStay(state, stayId) {
    const stay = state.stays.find((item) => item.id === stayId);
    ensure(stay, 'Không tìm thấy lượt phòng.');
    return stay;
  }

  function cancel(state, role, stayId, today = dateAt(), bus = null) {
    requirePermission(role, 'cancel');
    const stay = getStay(state, stayId);
    ensure(stay.status === 'BOOKED', 'Chỉ hủy được lượt phòng ở trạng thái Đã đặt.');
    stay.status = 'CANCELLED';
    emitDomainEvent(state, bus, {
      type: 'STAY_CANCELLED',
      role,
      at: today,
      stayId: stay.id,
      bookingId: stay.bookingId,
      roomId: stay.roomId,
      detail: `Hủy lượt phòng ${stay.roomId} (KS-${stay.bookingId})`,
    });
  }

  function checkIn(state, role, stayId, today = dateAt(), bus = null) {
    requirePermission(role, 'checkIn');
    const stay = getStay(state, stayId);
    const room = state.rooms.find((item) => item.id === stay.roomId);
    ensure(stay.status === 'BOOKED', 'Lượt phòng cần ở trạng thái Đã đặt.');
    ensure(stay.from <= today && today < stay.to, 'Ngày hiện tại phải nằm trong kỳ lưu trú đã đặt.');
    ensure(roomStatus(state, room) === 'READY', 'Phòng cần sẵn sàng và đã được bàn giao từ lượt trước.');
    stay.status = 'IN_HOUSE';
    stay.checkedInOn = today;
    emitDomainEvent(state, bus, {
      type: 'CHECK_IN',
      role,
      at: today,
      stayId: stay.id,
      bookingId: stay.bookingId,
      roomId: stay.roomId,
      detail: `Nhận phòng ${stay.roomId} (KS-${stay.bookingId})`,
    });
  }

  function addService(state, role, stayId, serviceId, quantity, today = dateAt(), bus = null) {
    requirePermission(role, 'service');
    const stay = getStay(state, stayId);
    const service = state.services.find((item) => item.id === serviceId);
    ensure(stay.status === 'IN_HOUSE', 'Chỉ ghi dịch vụ cho lượt phòng đang lưu trú.');
    ensure(service && Number.isInteger(quantity) && quantity >= 1 && quantity <= maxQuantity,
      'Chọn dịch vụ và nhập số lượng nguyên từ 1 đến 999.');
    state.uses.push({ id: nextId(state.uses), stayId, serviceId, quantity, rate: service.rate, usedOn: today });
    emitDomainEvent(state, bus, {
      type: 'SERVICE_ADDED',
      role,
      at: today,
      stayId: stay.id,
      bookingId: stay.bookingId,
      roomId: stay.roomId,
      detail: `Ghi ${service.name} x${quantity} cho phòng ${stay.roomId} (KS-${stay.bookingId})`,
    });
  }

  function bill(state, stay) {
    const target = typeof stay === 'number' ? getStay(state, stay) : stay;
    const stayNights = nights(target.from, target.to);
    const roomAmount = stayNights * target.rate;
    const uses = state.uses.filter((item) => item.stayId === target.id);
    const serviceAmount = uses.reduce((sum, item) => sum + item.quantity * item.rate, 0);
    return { roomAmount, uses, serviceAmount, total: roomAmount + serviceAmount, nights: stayNights };
  }

  const CheckoutFacade = {
    preview(state, stayId) {
      const stay = getStay(state, stayId);
      const booking = state.bookings.find((item) => item.id === stay.bookingId) || null;
      const guest = booking ? state.guests.find((item) => item.id === booking.guestId) || null : null;
      const room = state.rooms.find((item) => item.id === stay.roomId) || null;
      const roomType = room ? state.roomTypes.find((item) => item.id === room.typeId) || null : null;
      const breakdown = bill(state, stay);
      const alreadyPaid = state.payments.some((item) => item.stayId === stay.id);
      return { stay, booking, guest, room, roomType, ...breakdown, alreadyPaid };
    },

    confirmCheckout(state, role, stayId, method, amount, today = dateAt(), bus = null) {
      requirePermission(role, 'checkOut');
      const stay = getStay(state, stayId);
      ensure(stay.status === 'IN_HOUSE' && !state.payments.some((item) => item.stayId === stayId),
        'Lượt phòng phải đang lưu trú và chưa được thanh toán.');
      ensure(Object.hasOwn(methods, method), 'Chọn phương thức thanh toán.');
      const breakdown = bill(state, stay);
      ensure(amount === breakdown.total, 'Số tiền xác nhận phải bằng tổng cần thu.');
      const room = state.rooms.find((item) => item.id === stay.roomId);
      ensure(room, 'Không tìm thấy phòng.');

      const payment = { id: nextId(state.payments), stayId, method, amount: breakdown.total, paidOn: today };
      state.payments.push(payment);
      stay.status = 'COMPLETED';
      stay.checkedOutOn = today;
      room.status = 'DIRTY';
      emitDomainEvent(state, bus, {
        type: 'STAY_CHECKED_OUT',
        role,
        at: today,
        stayId: stay.id,
        bookingId: stay.bookingId,
        roomId: room.id,
        payment,
        detail: `Trả phòng ${room.id} (KS-${stay.bookingId}) · ${methods[method]} ${formatMoney(payment.amount)} → Cần dọn`,
      });
      return payment;
    },
  };

  function checkOut(state, role, stayId, method, amount, today = dateAt(), bus = null) {
    return CheckoutFacade.confirmCheckout(state, role, stayId, method, amount, today, bus);
  }

  function ready(state, role, roomId, today = dateAt(), bus = null) {
    requirePermission(role, 'ready');
    const room = state.rooms.find((item) => item.id === roomId);
    ensure(room && roomStatus(state, room) === 'DIRTY', 'Chỉ bàn giao phòng đang ở trạng thái Cần dọn.');
    room.status = 'READY';
    emitDomainEvent(state, bus, {
      type: 'ROOM_READY',
      role,
      at: today,
      roomId: room.id,
      detail: `Bàn giao phòng ${room.id} sang trạng thái Sẵn sàng`,
    });
  }

  function maintenance(state, role, roomId, enable, today = dateAt(), bus = null) {
    requirePermission(role, 'maintenance');
    const room = state.rooms.find((item) => item.id === roomId);
    ensure(room, 'Không tìm thấy phòng.');
    if (enable) {
      ensure(room.status !== 'MAINTENANCE'
        && !state.stays.some((stay) => stay.roomId === roomId && active.has(stay.status)),
      'Phòng đang có lịch đặt hoặc khách lưu trú. Xử lý lượt phòng trước khi bảo trì.');
      room.status = 'MAINTENANCE';
      emitDomainEvent(state, bus, {
        type: 'ROOM_MAINTENANCE',
        role,
        at: today,
        roomId: room.id,
        detail: `Chuyển phòng ${room.id} sang trạng thái Bảo trì`,
      });
    } else {
      ensure(room.status === 'MAINTENANCE', 'Phòng hiện không ở trạng thái bảo trì.');
      room.status = 'DIRTY';
      emitDomainEvent(state, bus, {
        type: 'ROOM_MAINTENANCE_END',
        role,
        at: today,
        roomId: room.id,
        detail: `Kết thúc bảo trì phòng ${room.id} → Cần dọn`,
      });
    }
  }

  function updateRoomTypeRate(state, role, typeId, newRate, today = dateAt(), bus = null) {
    requirePermission(role, 'manageCatalog');
    const roomType = state.roomTypes.find((item) => item.id === typeId);
    ensure(roomType, 'Không tìm thấy hạng phòng.');
    ensure(Number.isInteger(newRate) && newRate >= 100000, 'Đơn giá hạng phòng phải là số nguyên từ 100.000đ trở lên.');
    const oldRate = roomType.rate;
    roomType.rate = newRate;
    emitDomainEvent(state, bus, {
      type: 'CATALOG_UPDATED',
      role,
      at: today,
      target: 'ROOM_TYPE',
      targetId: roomType.id,
      oldRate,
      newRate,
      detail: `Cập nhật giá hạng ${roomType.name} (${roomType.id}): ${formatMoney(oldRate)} → ${formatMoney(newRate)}`,
    });
    return roomType;
  }

  function updateServicePrice(state, role, serviceId, newRate, today = dateAt(), bus = null) {
    requirePermission(role, 'manageCatalog');
    const service = state.services.find((item) => item.id === serviceId);
    ensure(service, 'Không tìm thấy dịch vụ.');
    ensure(Number.isInteger(newRate) && newRate >= 10000, 'Đơn giá dịch vụ phải là số nguyên từ 10.000đ trở lên.');
    const oldRate = service.rate;
    service.rate = newRate;
    emitDomainEvent(state, bus, {
      type: 'CATALOG_UPDATED',
      role,
      at: today,
      target: 'SERVICE',
      targetId: service.id,
      oldRate,
      newRate,
      detail: `Cập nhật giá dịch vụ ${service.name} (${service.id}): ${formatMoney(oldRate)} → ${formatMoney(newRate)}`,
    });
    return service;
  }

  function report(state, role, from, to) {
    requirePermission(role, 'reports');
    ensure(validDate(from) && validDate(to) && from <= to, 'Khoảng ngày báo cáo không hợp lệ.');
    const payments = state.payments.filter((payment) => from <= payment.paidOn && payment.paidOn <= to);

    const byMethod = Object.keys(methods).map((method) => {
      const matching = payments.filter((payment) => payment.method === method);
      return { method, count: matching.length, amount: matching.reduce((sum, p) => sum + p.amount, 0) };
    });

    const typeMap = new Map(
      state.roomTypes.map((rt) => [rt.id, { typeId: rt.id, name: rt.name, count: 0, amount: 0 }])
    );
    const dateMap = new Map();
    let roomRevenue = 0;
    let serviceRevenue = 0;

    for (const payment of payments) {
      const stay = state.stays.find((s) => s.id === payment.stayId);
      if (stay) {
        const room = state.rooms.find((r) => r.id === stay.roomId);
        const bucket = room ? typeMap.get(room.typeId) : null;
        if (bucket) {
          bucket.count += 1;
          bucket.amount += payment.amount;
        }
        const breakdown = bill(state, stay);
        roomRevenue += breakdown.roomAmount;
        serviceRevenue += breakdown.serviceAmount;
      }
      const existingDate = dateMap.get(payment.paidOn) || { date: payment.paidOn, count: 0, amount: 0 };
      existingDate.count += 1;
      existingDate.amount += payment.amount;
      dateMap.set(payment.paidOn, existingDate);
    }

    const byRoomType = Array.from(typeMap.values());
    const byDate = Array.from(dateMap.values()).sort((a, b) => a.date.localeCompare(b.date));
    const revenue = payments.reduce((sum, payment) => sum + payment.amount, 0);

    return {
      payments,
      byMethod,
      byRoomType,
      roomRevenue,
      serviceRevenue,
      byDate,
      revenue,
      completed: state.stays.filter((stay) => stay.status === 'COMPLETED'
        && from <= stay.checkedOutOn && stay.checkedOutOn <= to).length,
    };
  }

  function getRoomTimeline(state, startDay = dateAt(), days = 7) {
    ensure(validDate(startDay), 'Ngày bắt đầu timeline không hợp lệ.');
    ensure(Number.isInteger(days) && days >= 1 && days <= 31, 'Số ngày timeline phải từ 1 đến 31.');
    const dayList = Array.from({ length: days }, (_, index) => plusDays(startDay, index));
    const guestMap = new Map(state.guests.map((g) => [g.id, g]));
    const bookingMap = new Map(state.bookings.map((b) => [b.id, b]));
    const typeMap = new Map(state.roomTypes.map((t) => [t.id, t]));

    const rows = state.rooms.map((room) => {
      const type = typeMap.get(room.typeId);
      const condition = roomStatus(state, room);
      const roomStays = state.stays.filter((stay) => stay.roomId === room.id && active.has(stay.status));
      const cells = dayList.map((day) => {
        const stay = roomStays.find((item) => item.from <= day && day < item.to);
        if (stay) {
          const booking = bookingMap.get(stay.bookingId);
          const guest = booking ? guestMap.get(booking.guestId) : null;
          return {
            day,
            status: stay.status,
            stayId: stay.id,
            bookingId: stay.bookingId,
            guestName: guest ? guest.name : null,
            isStart: stay.from === day,
          };
        }
        if (room.status === 'MAINTENANCE') {
          return { day, status: 'MAINTENANCE', stayId: null, bookingId: null, guestName: null, isStart: false };
        }
        return {
          day,
          status: day === startDay && room.status === 'DIRTY' ? 'DIRTY' : 'READY',
          stayId: null,
          bookingId: null,
          guestName: null,
          isStart: false,
        };
      });
      return { room, type, condition, cells };
    });

    return { days: dayList, rows };
  }

  function getHousekeepingQueue(state, today = dateAt()) {
    const tomorrow = plusDays(today, 1);
    const typeMap = new Map(state.roomTypes.map((t) => [t.id, t]));
    const rank = { URGENT: 0, HIGH: 1, NORMAL: 2 };

    const dirtyRooms = state.rooms.filter((room) => roomStatus(state, room) === 'DIRTY');
    const items = dirtyRooms.map((room) => {
      const type = typeMap.get(room.typeId);
      const upcoming = state.stays
        .filter((stay) => stay.roomId === room.id && stay.status === 'BOOKED' && stay.from >= today)
        .sort((a, b) => a.from.localeCompare(b.from))[0];
      const nextArrival = upcoming ? upcoming.from : null;

      let priority = 'NORMAL';
      let priorityLabel = 'Thường';
      let reason = nextArrival
        ? `Có lịch đặt ngày ${nextArrival}`
        : 'Phòng trống cần dọn để sẵn sàng đón khách';

      if (nextArrival === today) {
        priority = 'URGENT';
        priorityLabel = 'Khẩn cấp';
        reason = `Khách nhận phòng hôm nay (${today})`;
      } else if (nextArrival === tomorrow) {
        priority = 'HIGH';
        priorityLabel = 'Cao';
        reason = `Khách nhận phòng ngày mai (${tomorrow})`;
      }

      return { room, type, priority, priorityLabel, reason, nextArrival };
    });

    items.sort((a, b) => {
      if (rank[a.priority] !== rank[b.priority]) return rank[a.priority] - rank[b.priority];
      if (a.nextArrival && b.nextArrival && a.nextArrival !== b.nextArrival) {
        return a.nextArrival.localeCompare(b.nextArrival);
      }
      if (a.nextArrival && !b.nextArrival) return -1;
      if (!a.nextArrival && b.nextArrival) return 1;
      return a.room.id.localeCompare(b.room.id);
    });

    return items;
  }

  function getShiftAlerts(state, role, today = dateAt()) {
    const alerts = [];
    const queue = getHousekeepingQueue(state, today);
    const dueCheckIns = state.stays.filter((s) => s.status === 'BOOKED' && s.from <= today && today < s.to);
    const dueCheckOuts = state.stays.filter((s) => s.status === 'IN_HOUSE' && s.to <= today);

    if (role === 'DESK') {
      if (dueCheckOuts.length > 0) {
        alerts.push({
          level: 'warn',
          title: `${dueCheckOuts.length} lượt đến hạn trả phòng`,
          detail: `Phòng ${dueCheckOuts.map((s) => s.roomId).join(', ')} cần kiểm tra dịch vụ và thanh toán.`,
          route: dueCheckOuts.length === 1 ? `#booking/${dueCheckOuts[0].bookingId}` : '#bookings',
        });
      }
      if (dueCheckIns.length > 0) {
        const blocked = dueCheckIns.filter((s) => {
          const r = state.rooms.find((x) => x.id === s.roomId);
          return !r || roomStatus(state, r) !== 'READY';
        });
        alerts.push({
          level: blocked.length ? 'warn' : 'info',
          title: `${dueCheckIns.length} lượt chờ nhận phòng hôm nay`,
          detail: blocked.length
            ? `Phòng ${blocked.map((s) => s.roomId).join(', ')} chưa sẵn sàng để check-in.`
            : `Phòng ${dueCheckIns.map((s) => s.roomId).join(', ')} đã sẵn sàng đón khách.`,
          route: dueCheckIns.length === 1 ? `#booking/${dueCheckIns[0].bookingId}` : '#bookings',
        });
      }
      if (queue.length > 0) {
        alerts.push({
          level: 'info',
          title: `${queue.length} phòng đang chờ buồng phòng dọn`,
          detail: `Ưu tiên: P.${queue[0].room.id} (${queue[0].priorityLabel}).`,
          route: '#rooms',
        });
      }
    } else if (role === 'HOUSE') {
      const urgent = queue.filter((item) => item.priority === 'URGENT');
      if (urgent.length > 0) {
        alerts.push({
          level: 'warn',
          title: `${urgent.length} phòng cần dọn khẩn cấp`,
          detail: `Ưu tiên dọn ngay: ${urgent.map((i) => `P.${i.room.id}`).join(', ')} (${urgent[0].reason}).`,
          route: '#rooms',
        });
      }
      if (queue.length > 0) {
        alerts.push({
          level: 'info',
          title: `Tổng ${queue.length} phòng đang ở trạng thái Cần dọn`,
          detail: queue.map((i) => `P.${i.room.id} (${i.priorityLabel})`).join(' · '),
          route: '#rooms',
        });
      } else {
        alerts.push({
          level: 'info',
          title: 'Tất cả phòng đã sạch sẽ',
          detail: 'Hiện không có phòng nào ở trạng thái Cần dọn.',
          route: '#rooms',
        });
      }
    } else if (role === 'MANAGER') {
      if (dueCheckOuts.length > 0) {
        alerts.push({
          level: 'warn',
          title: `${dueCheckOuts.length} lượt đến hạn trả phòng hôm nay`,
          detail: `Theo dõi hoàn tất thu tiền tại phòng ${dueCheckOuts.map((s) => s.roomId).join(', ')}.`,
          route: '#bookings',
        });
      }
      const maintRooms = state.rooms.filter((r) => r.status === 'MAINTENANCE');
      if (maintRooms.length > 0) {
        alerts.push({
          level: 'info',
          title: `${maintRooms.length} phòng đang bảo trì`,
          detail: `Phòng ${maintRooms.map((r) => r.id).join(', ')} đang tạm khóa bán.`,
          route: '#rooms',
        });
      }
      const todayRevenue = state.payments
        .filter((p) => p.paidOn === today)
        .reduce((sum, p) => sum + p.amount, 0);
      alerts.push({
        level: 'info',
        title: `Doanh thu hôm nay: ${formatMoney(todayRevenue)}`,
        detail: `${queue.length} phòng cần dọn · ${dueCheckIns.length} lượt chờ nhận phòng.`,
        route: '#reports',
      });
    }

    return alerts;
  }

  function agentQuickPrompts(role) {
    if (role === 'DESK') {
      return [
        'Tìm phòng trống 2 khách từ hôm nay đến ngày mai',
        'Tạm tính hóa đơn phòng 201 đang lưu trú',
        'Tóm tắt bàn giao ca lễ tân hôm nay',
        'Phòng nào đang chờ dọn để kịp đón khách?',
      ];
    }
    if (role === 'HOUSE') {
      return [
        'Phòng nào cần ưu tiên dọn trước hôm nay?',
        'Tóm tắt công việc buồng phòng trong ca',
        'Danh sách phòng đang cần dọn và bảo trì',
        'Có phòng nào sắp có khách hôm nay đang bẩn không?',
      ];
    }
    return [
      'Phân tích doanh thu theo hạng phòng và phương thức thanh toán',
      'Tóm tắt vận hành toàn khách sạn hôm nay',
      'Phòng nào cần ưu tiên dọn và đang bảo trì?',
      'Tìm phòng trống hạng Deluxe hoặc Family cho 2 khách',
    ];
  }

  function normalizePrompt(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/đ/g, 'd')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function recordAiOutcome(state, role, prompt, intent, toolCalls, allowed, today, bus) {
    state.aiLogs ??= [];
    state.aiLogs.push({
      id: nextId(state.aiLogs),
      role,
      prompt: prompt.trim(),
      intent,
      toolUsed: toolCalls.map((t) => t.tool).join(', '),
      status: allowed ? 'ALLOWED' : 'DENIED',
      createdAt: today,
    });
    emitDomainEvent(state, bus, {
      type: allowed ? 'AI_AGENT_QUERY' : 'AI_AGENT_DENIED',
      role,
      at: today,
      intent,
      detail: allowed
        ? `AI Agent (${intent}): ${prompt.trim()}`
        : `AI Agent từ chối (${roles[role]} · ${intent}): ${prompt.trim()}`,
    });
  }

  function askAgent(state, role, prompt, today = dateAt(), bus = null) {
    ensure(Object.hasOwn(roles, role), 'Vai trò không hợp lệ.');
    ensure(typeof prompt === 'string' && prompt.trim().length > 0, 'Vui lòng nhập yêu cầu cho trợ lý AI.');

    const rawLower = prompt.toLowerCase();
    const norm = normalizePrompt(prompt);
    const financialPattern = /\b(doanh thu|revenue|bao cao|report|loi nhuan|tong thu|phan tich doanh thu)\b/;
    const houseBillingPattern = /\b(doanh thu|revenue|bao cao|report|phieu thu|thanh toan|hoa don|tam tinh|bill|gia phong|bang gia|loi nhuan|tong thu)\b|(?<!\buu\s)\btien\b/;
    const houseGuestPiiPattern = /\b(sdt|so dien thoai|dien thoai|phone|khach dat|thong tin khach|ho so khach|ten khach)\b/;
    const deskRestrictedPattern = /\b(doanh thu|revenue|bao cao|report|loi nhuan|tong thu|phan tich doanh thu|cap nhat gia|bang gia)\b/;

    if (role === 'HOUSE' && (houseBillingPattern.test(norm) || houseGuestPiiPattern.test(norm))) {
      const isPii = houseGuestPiiPattern.test(norm) && !houseBillingPattern.test(norm);
      const intent = isPii ? 'GUEST_PII_RESTRICTED' : 'REVENUE_INSIGHT';
      const toolCalls = [{ tool: 'rbac_guard', input: { role, blockedScope: isPii ? 'GUEST_PII' : 'FINANCIAL' }, status: 'DENIED' }];
      recordAiOutcome(state, role, prompt, intent, toolCalls, false, today, bus);
      return {
        allowed: false,
        intent,
        role,
        toolCalls,
        title: 'Bị từ chối theo phân quyền Buồng phòng (RBAC)',
        answer: isPii
          ? 'Vai trò Buồng phòng không được phép truy cập số điện thoại hoặc hồ sơ khách đặt phòng.'
          : 'Vai trò Buồng phòng không được phép xem doanh thu, hóa đơn hoặc dữ liệu phiếu thu.',
        highlights: [
          { label: 'Vai trò hiện tại', value: roles[role] },
          { label: 'Quyết định RBAC', value: 'DENIED' },
          { label: 'Phạm vi được phép', value: 'Trạng thái phòng & thứ tự ưu tiên dọn phòng' },
        ],
        actions: [{ label: 'Về Sơ đồ phòng', route: '#rooms' }],
        humanInTheLoopNote: 'Truy cập bị chặn bởi kiểm soát phân quyền (RBAC) và đã lưu vào nhật ký aiLogs.',
      };
    }

    if (role === 'DESK' && deskRestrictedPattern.test(norm)) {
      const intent = 'REVENUE_INSIGHT';
      const toolCalls = [{ tool: 'rbac_guard', input: { role, blockedScope: 'MANAGEMENT_REPORTS' }, status: 'DENIED' }];
      recordAiOutcome(state, role, prompt, intent, toolCalls, false, today, bus);
      return {
        allowed: false,
        intent,
        role,
        toolCalls,
        title: 'Bị từ chối theo phân quyền Lễ tân (RBAC)',
        answer: 'Vai trò Lễ tân chỉ được tra cứu phòng, xử lý lưu trú và tạm tính hóa đơn từng lượt; báo cáo doanh thu và quản trị bảng giá chỉ dành cho Quản lý.',
        highlights: [
          { label: 'Vai trò hiện tại', value: roles[role] },
          { label: 'Quyết định RBAC', value: 'DENIED' },
          { label: 'Vai trò có quyền', value: roles.MANAGER },
        ],
        actions: [{ label: 'Xem danh sách đặt phòng', route: '#bookings' }],
        humanInTheLoopNote: 'Truy cập bị chặn bởi kiểm soát phân quyền (RBAC) và đã lưu vào nhật ký aiLogs.',
      };
    }

    // Intent classification for authorized prompts
    let intent = 'SHIFT_BRIEFING';
    if (role === 'MANAGER' && financialPattern.test(norm)) {
      intent = 'REVENUE_INSIGHT';
    } else if (/\b(hoa don|tam tinh|bill|tra phong|checkout|thanh toan|cong no)\b/.test(norm)) {
      intent = 'PREVIEW_BILL';
    } else if (
      /\b(don|housekeeping|dirty|bao tri|maintenance|ve sinh|uu tien|can don|cho don)\b/.test(norm)
      || rawLower.includes('bẩn')
    ) {
      intent = 'HOUSEKEEPING_PRIORITY';
    } else if (
      /\b(tim phong|phong trong|con phong|dat phong|search|standard|deluxe|family|std|dlx|fam)\b/.test(norm)
      || rawLower.includes('trống')
    ) {
      intent = 'SEARCH_ROOMS';
    }

    const humanInTheLoopNote = 'AI chỉ tổng hợp & đề xuất (Read-Only). Mọi thay đổi dữ liệu đều do nhân viên xác nhận trực tiếp trên giao diện.';

    if (intent === 'REVENUE_INSIGHT') {
      const from = plusDays(today, -30);
      const rep = report(state, role, from, today);
      const todayRep = report(state, role, today, today);
      const topType = [...rep.byRoomType].sort((a, b) => b.amount - a.amount)[0];
      const toolCalls = [{ tool: 'report', input: { from, to: today }, status: 'OK' }];
      recordAiOutcome(state, role, prompt, intent, toolCalls, true, today, bus);
      return {
        allowed: true,
        intent,
        role,
        toolCalls,
        title: 'Phân tích doanh thu & thanh toán',
        answer: rep.revenue > 0
          ? `Trong kỳ ${from} → ${today}, tổng doanh thu đạt ${formatMoney(rep.revenue)} từ ${rep.completed} lượt hoàn tất (tiền phòng ${formatMoney(rep.roomRevenue)}, dịch vụ ${formatMoney(rep.serviceRevenue)}).`
          : `Hiện chưa phát sinh phiếu thu trong kỳ ${from} → ${today}. Doanh thu hôm nay là ${formatMoney(todayRep.revenue)}.`,
        highlights: [
          { label: 'Tổng doanh thu', value: formatMoney(rep.revenue) },
          { label: 'Phòng / Dịch vụ', value: `${formatMoney(rep.roomRevenue)} / ${formatMoney(rep.serviceRevenue)}` },
          { label: 'Lượt hoàn tất', value: `${rep.completed} lượt` },
          { label: 'Hạng phòng dẫn đầu', value: topType && topType.amount > 0 ? `${topType.name} (${formatMoney(topType.amount)})` : 'Chưa có phát sinh' },
        ],
        actions: [
          { label: 'Mở Báo cáo chi tiết', route: '#reports' },
          { label: 'Quản trị bảng giá', route: '#catalog' },
        ],
        humanInTheLoopNote,
      };
    }

    if (intent === 'PREVIEW_BILL') {
      const roomMatch = state.rooms.find((r) => new RegExp(`\\b${r.id}\\b`).test(norm));
      const bookingMatch = state.bookings.find((b) => new RegExp(`(?:ks-)?\\b${b.id}\\b`).test(norm));
      let targetStay = null;
      if (roomMatch) {
        targetStay = state.stays.find((s) => s.roomId === roomMatch.id && s.status === 'IN_HOUSE')
          || state.stays.find((s) => s.roomId === roomMatch.id && active.has(s.status));
      } else if (bookingMatch) {
        targetStay = state.stays.find((s) => s.bookingId === bookingMatch.id && s.status === 'IN_HOUSE')
          || state.stays.find((s) => s.bookingId === bookingMatch.id);
      } else {
        targetStay = state.stays.find((s) => s.status === 'IN_HOUSE');
      }

      if (!targetStay) {
        const toolCalls = [{ tool: 'bill', input: { status: 'NOT_FOUND' }, status: 'OK' }];
        recordAiOutcome(state, role, prompt, intent, toolCalls, true, today, bus);
        return {
          allowed: true,
          intent,
          role,
          toolCalls,
          title: 'Tạm tính hóa đơn lưu trú',
          answer: 'Không tìm thấy lượt đang lưu trú phù hợp để tạm tính hóa đơn.',
          highlights: [{ label: 'Kết quả', value: '0 lượt phù hợp' }],
          actions: [{ label: 'Xem danh sách đặt phòng', route: '#bookings' }],
          humanInTheLoopNote,
        };
      }

      const breakdown = bill(state, targetStay);
      const booking = state.bookings.find((b) => b.id === targetStay.bookingId);
      const guest = booking ? state.guests.find((g) => g.id === booking.guestId) : null;
      const toolCalls = [{ tool: 'bill', input: { stayId: targetStay.id, roomId: targetStay.roomId }, status: 'OK' }];
      recordAiOutcome(state, role, prompt, intent, toolCalls, true, today, bus);
      return {
        allowed: true,
        intent,
        role,
        toolCalls,
        title: `Tạm tính hóa đơn phòng ${targetStay.roomId} (KS-${targetStay.bookingId})`,
        answer: `Khách ${guest ? guest.name : 'lưu trú'} tại P.${targetStay.roomId} (${breakdown.nights} đêm): tiền phòng ${formatMoney(breakdown.roomAmount)} + dịch vụ ${formatMoney(breakdown.serviceAmount)} = ${formatMoney(breakdown.total)}.`,
        highlights: [
          { label: 'Mã phiếu / Phòng', value: `KS-${targetStay.bookingId} · P.${targetStay.roomId}` },
          { label: 'Tiền phòng', value: `${formatMoney(breakdown.roomAmount)} (${breakdown.nights} đêm)` },
          { label: 'Dịch vụ phát sinh', value: `${formatMoney(breakdown.serviceAmount)} (${breakdown.uses.length} mục)` },
          { label: 'Tổng cần thu', value: formatMoney(breakdown.total) },
        ],
        actions: [{ label: `Mở phiếu KS-${targetStay.bookingId}`, route: `#booking/${targetStay.bookingId}` }],
        humanInTheLoopNote,
      };
    }

    if (intent === 'HOUSEKEEPING_PRIORITY') {
      const queue = getHousekeepingQueue(state, today);
      const maintRooms = state.rooms.filter((r) => r.status === 'MAINTENANCE');
      const toolCalls = [{ tool: 'getHousekeepingQueue', input: { today }, status: 'OK' }];
      recordAiOutcome(state, role, prompt, intent, toolCalls, true, today, bus);
      return {
        allowed: true,
        intent,
        role,
        toolCalls,
        title: 'Thứ tự ưu tiên dọn phòng & tình trạng kỹ thuật',
        answer: queue.length > 0
          ? `Có ${queue.length} phòng cần dọn. Ưu tiên số 1: P.${queue[0].room.id} (${queue[0].priorityLabel} — ${queue[0].reason}).${maintRooms.length ? ` Phòng bảo trì: ${maintRooms.map((r) => `P.${r.id}`).join(', ')}.` : ''}`
          : `Hiện không có phòng nào ở trạng thái Cần dọn.${maintRooms.length ? ` Có ${maintRooms.length} phòng đang bảo trì (${maintRooms.map((r) => `P.${r.id}`).join(', ')}).` : ''}`,
        highlights: [
          { label: 'Phòng cần dọn', value: `${queue.length} phòng` },
          { label: 'Ưu tiên cao nhất', value: queue[0] ? `P.${queue[0].room.id} (${queue[0].priorityLabel})` : 'Không có' },
          { label: 'Đang bảo trì', value: maintRooms.length ? maintRooms.map((r) => `P.${r.id}`).join(', ') : '0 phòng' },
        ],
        actions: [{ label: 'Mở Sơ đồ phòng', route: '#rooms' }],
        humanInTheLoopNote,
      };
    }

    if (intent === 'SEARCH_ROOMS') {
      const guestMatch = norm.match(/(\d+)\s*(?:khach|nguoi|guest)/);
      const guests = guestMatch ? Math.max(1, Number(guestMatch[1])) : 2;
      let typeId = '';
      if (/\b(standard|std)\b/.test(norm)) typeId = 'STD';
      else if (/\b(deluxe|dlx)\b/.test(norm)) typeId = 'DLX';
      else if (/\b(family|fam)\b/.test(norm)) typeId = 'FAM';
      const from = /\bngay mai\b/.test(norm) ? plusDays(today, 1) : today;
      const nightsMatch = norm.match(/(\d+)\s*dem/);
      const nightsCount = nightsMatch ? Math.max(1, Number(nightsMatch[1])) : 1;
      const to = plusDays(from, nightsCount);

      const found = search(state, { from, to, guests, typeId }, today);
      const toolCalls = [{ tool: 'search', input: { from, to, guests, typeId: typeId || null }, status: 'OK' }];
      recordAiOutcome(state, role, prompt, intent, toolCalls, true, today, bus);
      const actions = can(role, 'book') && found.length > 0
        ? [{ label: 'Tạo đặt phòng với gợi ý này', route: '#new', prefill: { from, to, guests, typeId, roomIds: [found[0].id] } }]
        : [{ label: 'Xem Sơ đồ phòng', route: '#rooms' }];

      return {
        allowed: true,
        intent,
        role,
        toolCalls,
        title: `Kết quả tra phòng trống (${from} → ${to})`,
        answer: found.length > 0
          ? `Tìm thấy ${found.length} phòng phù hợp cho ${guests} khách${typeId ? ` hạng ${typeId}` : ''}: ${found.map((r) => `P.${r.id}`).join(', ')}.`
          : `Không còn phòng trống phù hợp cho ${guests} khách${typeId ? ` hạng ${typeId}` : ''} trong khoảng ${from} → ${to}.`,
        highlights: [
          { label: 'Phòng phù hợp', value: `${found.length} phòng` },
          { label: 'Danh sách', value: found.length ? found.map((r) => `P.${r.id} (${r.typeId})`).join(', ') : 'Không có' },
          { label: 'Khoảng ngày', value: `${from} → ${to}` },
          { label: 'Số khách', value: `${guests} khách` },
        ],
        actions,
        humanInTheLoopNote,
      };
    }

    // SHIFT_BRIEFING
    const alerts = getShiftAlerts(state, role, today);
    const queue = getHousekeepingQueue(state, today);
    const toolCalls = [
      { tool: 'getShiftAlerts', input: { role, today }, status: 'OK' },
      { tool: 'getHousekeepingQueue', input: { today }, status: 'OK' },
    ];
    recordAiOutcome(state, role, prompt, intent, toolCalls, true, today, bus);

    if (role === 'HOUSE') {
      const maintCount = state.rooms.filter((r) => r.status === 'MAINTENANCE').length;
      return {
        allowed: true,
        intent,
        role,
        toolCalls,
        title: `Bàn giao ca Buồng phòng (${today})`,
        answer: `Hiện có ${queue.length} phòng cần dọn và ${maintCount} phòng bảo trì.${queue[0] ? ` Ưu tiên đầu tiên: P.${queue[0].room.id} (${queue[0].priorityLabel}).` : ''}`,
        highlights: [
          { label: 'Phòng cần dọn', value: `${queue.length} phòng` },
          { label: 'Ưu tiên cao nhất', value: queue[0] ? `P.${queue[0].room.id} (${queue[0].priorityLabel})` : 'Không có' },
          { label: 'Đang bảo trì', value: `${maintCount} phòng` },
        ],
        actions: [{ label: 'Mở Sơ đồ phòng', route: '#rooms' }],
        humanInTheLoopNote,
      };
    }

    const inHouseCount = state.stays.filter((s) => s.status === 'IN_HOUSE').length;
    const arrivalsToday = state.stays.filter((s) => s.status === 'BOOKED' && s.from <= today && today < s.to).length;
    const departuresToday = state.stays.filter((s) => s.status === 'IN_HOUSE' && s.to <= today).length;
    return {
      allowed: true,
      intent,
      role,
      toolCalls,
      title: `Tóm tắt ca trực ${roles[role]} (${today})`,
      answer: `Hiện có ${inHouseCount} phòng đang có khách, ${arrivalsToday} lượt chờ nhận phòng, ${departuresToday} lượt đến hạn trả phòng hôm nay và ${queue.length} phòng cần dọn.`,
      highlights: [
        { label: 'Đang lưu trú', value: `${inHouseCount} phòng` },
        { label: 'Chờ check-in / Check-out', value: `${arrivalsToday} / ${departuresToday}` },
        { label: 'Cần dọn', value: `${queue.length} phòng` },
        { label: 'Cảnh báo ca', value: `${alerts.length} mục` },
      ],
      actions: role === 'MANAGER'
        ? [{ label: 'Xem Đặt phòng', route: '#bookings' }, { label: 'Mở Báo cáo', route: '#reports' }]
        : [{ label: 'Xem Đặt phòng', route: '#bookings' }, { label: 'Mở Sơ đồ phòng', route: '#rooms' }],
      humanInTheLoopNote,
    };
  }

  function createHotelService({ state, clock = dateAt, bus = createEventBus() }) {
    ensure(state && typeof state === 'object', 'Cần truyền đối tượng state hợp lệ.');
    bus.subscribe('*', (event) => {
      if (!event || !event.detail) return;
      appendAuditLog(event.state || state, {
        type: event.type,
        actor: event.actor,
        role: event.role,
        at: event.at ?? clock(),
        detail: event.detail,
      });
      event._auditLogged = true;
    });

    return {
      state,
      bus,
      clock,
      search: (query) => search(state, query, clock()),
      reserve: (role, input) => reserve(state, role, input, clock(), bus),
      cancel: (role, stayId) => cancel(state, role, stayId, clock(), bus),
      checkIn: (role, stayId) => checkIn(state, role, stayId, clock(), bus),
      addService: (role, stayId, serviceId, quantity) => addService(state, role, stayId, serviceId, quantity, clock(), bus),
      bill: (stay) => bill(state, stay),
      previewCheckout: (stayId) => CheckoutFacade.preview(state, stayId),
      checkOut: (role, stayId, method, amount) => CheckoutFacade.confirmCheckout(state, role, stayId, method, amount, clock(), bus),
      ready: (role, roomId) => ready(state, role, roomId, clock(), bus),
      maintenance: (role, roomId, enable) => maintenance(state, role, roomId, enable, clock(), bus),
      updateRoomTypeRate: (role, typeId, newRate) => updateRoomTypeRate(state, role, typeId, newRate, clock(), bus),
      updateServicePrice: (role, serviceId, newRate) => updateServicePrice(state, role, serviceId, newRate, clock(), bus),
      report: (role, from, to) => report(state, role, from, to),
      getRoomTimeline: (startDay = clock(), days = 7) => getRoomTimeline(state, startDay, days),
      getHousekeepingQueue: () => getHousekeepingQueue(state, clock()),
      getShiftAlerts: (role) => getShiftAlerts(state, role, clock()),
      askAgent: (role, prompt) => askAgent(state, role, prompt, clock(), bus),
    };
  }

  return {
    roles,
    staffAccounts,
    stayLabels,
    roomLabels,
    bookingLabels,
    methods,
    can,
    dateAt,
    plusDays,
    nights,
    labelsForBooking,
    roomStatus,
    seed,
    search,
    reserve,
    cancel,
    checkIn,
    addService,
    bill,
    checkOut,
    ready,
    maintenance,
    report,
    createEventBus,
    CheckoutFacade,
    createHotelService,
    updateRoomTypeRate,
    updateServicePrice,
    getRoomTimeline,
    getHousekeepingQueue,
    getShiftAlerts,
    agentQuickPrompts,
    askAgent,
  };
});
