(() => {
  'use strict';

  const H = window.Hotel;
  const app = document.getElementById('app');
  const confirmDialog = document.getElementById('confirm-dialog');
  const receiptDialog = document.getElementById('receipt-dialog');
  const stateKey = 'hotel-workflow-state-v1';
  const roleKey = 'hotel-workflow-role-v1';
  const IDLE_LIMIT_MS = 30 * 60 * 1000;
  const moneyFormat = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
  const longDate = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'full' });
  let persistent = true;

  function load(storage, key, fallback) {
    try {
      return JSON.parse(window[storage].getItem(key)) ?? fallback;
    } catch {
      if (storage === 'localStorage') persistent = false;
      return fallback;
    }
  }

  function save(storage, key, value) {
    try {
      window[storage].setItem(key, JSON.stringify(value));
    } catch {
      if (storage === 'localStorage') persistent = false;
    }
  }

  function ensureStateShape(data) {
    if (!data || typeof data !== 'object') return H.seed();
    data.auditLogs ??= [];
    data.aiLogs ??= [];
    return data;
  }

  let state = ensureStateShape(load('localStorage', stateKey, H.seed()));
  let role = load('sessionStorage', roleKey, '');
  let flash;
  let searchResult;
  let bookingFilter = { query: '', status: '' };
  let reportRange;
  let agendaFilter = 'all';
  let aiOpen = false;
  let aiHistory = [];
  let lastActivityAt = Date.now();

  const navItems = [
    ['dashboard', 'Tổng quan', 'dashboard'],
    ['bookings', 'Đặt phòng', 'calendar'],
    ['rooms', 'Buồng phòng', 'bed'],
    ['reports', 'Báo cáo', 'chart'],
    ['catalog', 'Bảng giá', 'catalog'],
  ];

  const roleDetails = {
    DESK: ['bell', 'Đặt, nhận, trả phòng & thu tiền'],
    HOUSE: ['sparkles', 'Dọn phòng & bàn giao buồng'],
    MANAGER: ['chart', 'Doanh thu, bảng giá & bảo trì'],
  };

  const aiRoleScope = {
    DESK: 'Quyền Lễ tân: Tra phòng trống, dự kiến hóa đơn, tóm tắt ca trực. Chặn báo cáo doanh thu tổng.',
    HOUSE: 'Quyền Buồng phòng: Thứ tự ưu tiên dọn phòng & trạng thái buồng. Chặn doanh thu & SĐT khách.',
    MANAGER: 'Quyền Quản lý: Toàn quyền điều phối, phân tích doanh thu, kiểm soát RBAC & nhật ký.',
  };

  const agendaLabels = { all: 'Tất cả', arrival: 'Nhận phòng', departure: 'Trả phòng' };

  const icons = {
    brand: '<path d="M4 21V10a8 8 0 0 1 16 0v11M8 21V10a4 4 0 0 1 8 0v11M2 21h20M12 12v9"/>',
    dashboard: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m-13 5h2m4 0h2"/>',
    bed: '<path d="M3 19v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6M5 11V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4m-7-6v6m-9 5h18"/>',
    chart: '<path d="M4 4v16h16M9 15v-3m5 3V8m5 7V5"/>',
    catalog: '<path d="M4 7h16M4 12h16M4 17h10M18 15v6m-3-3h6"/>',
    bell: '<path d="M3 18h18M5 18v-2a7 7 0 0 1 14 0v2M10 6h4m-2 0v3"/>',
    sparkles: '<path d="M9 3l1.8 5.2L16 10l-5.2 1.8L9 17l-1.8-5.2L2 10l5.2-1.8L9 3zm9 10 1 3 3 1-3 1-1 3-1-3-3-1 3-1 1-3z"/>',
    switch: '<path d="M4 7h15l-3-3m4 13H5l3 3m8-10 3-3M8 14l-3 3"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
    arrival: '<path d="M10 4h8a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-8m-7-8h12m-4-4 4 4-4 4"/>',
    departure: '<path d="M14 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8m7-8H9m8-4 4 4-4 4"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    key: '<circle cx="8" cy="8" r="4"/><path d="m11 11 9 9m-3-3 3-3m-6 0 2-2"/>',
    search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3zm3 5h6m-6 4h6m-6 4h4"/>',
    printer: '<path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v7H6z"/>',
    download: '<path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
    shield: '<path d="M12 3 4 6v6c0 5 3.5 8.5 8 9 4.5-.5 8-4 8-9V6l-8-3z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    send: '<path d="m22 2-7 20-4-9-9-4 20-7z"/>',
  };

  const today = () => H.dateAt();
  const money = (value) => moneyFormat.format(value);
  const asDate = (day) => new Date(`${day}T12:00:00`);
  const shortDate = (day) => (day ? day.split('-').reverse().join('/') : '');
  const dayHeader = (day) => {
    const dt = asDate(day);
    const wd = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][dt.getDay()];
    const [, m, d] = day.split('-');
    return `${wd} ${d}/${m}`;
  };
  const bookingCode = (id) => `KS-${id}`;
  const paymentCode = (id) => `PT-${String(id).padStart(4, '0')}`;
  const getGuest = (id) => state.guests.find((guest) => guest.id === id);
  const getType = (id) => state.roomTypes.find((type) => type.id === id);
  const getService = (id) => state.services.find((service) => service.id === id);
  const staysFor = (id) => state.stays.filter((stay) => stay.bookingId === id);
  const floorOf = (room) => room.floor ?? (Number(String(room.id)[0]) || 1);
  const staffOf = (r) => H.staffAccounts?.[r] ?? { fullName: H.roles[r] || r, username: (r || '').toLowerCase() };
  const can = (action) => H.can(role, action);

  function escape(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[char]);
  }

  function badge(labels, code, extraClass = '') {
    const text = labels[code] ?? code;
    return `<span class="badge ${String(code).toLowerCase()} ${extraClass}">${escape(text)}</span>`;
  }

  function icon(name, className = '') {
    return `<svg class="icon ${className}" width="24" height="24" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"
      aria-hidden="true">${icons[name] || ''}</svg>`;
  }

  function brand() {
    return `<span class="monogram">${icon('brand')}</span>
      <span class="brand-text"><span class="brand-title">Lưu trú</span><span class="brand-sub">Boutique Hotel</span></span>`;
  }

  function pageHeading(title, description, action = '') {
    return `<header class="page-head"><div><h1 tabindex="-1">${title}</h1>
      ${description ? `<p class="muted">${description}</p>` : ''}</div>${action}</header>`;
  }

  function buttonLink(route, label, type = '', symbol = '') {
    return `<a class="button ${type}" href="#${route}">${symbol ? icon(symbol) : ''}${label}</a>`;
  }

  function table(headings, rows, empty) {
    if (!rows.length) return `<div class="empty">${icon('calendar')}<p>${empty}</p></div>`;
    return `<div class="table-wrap" role="region" aria-label="Bảng dữ liệu" tabindex="0"><table><thead><tr>${headings.map((heading) =>
      `<th scope="col">${heading}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  }

  function opt(value, label, selected) {
    return `<option value="${escape(value)}"${value === selected ? ' selected' : ''}>${escape(label)}</option>`;
  }

  function stats(items) {
    return `<dl class="stats">${items.map(([label, value, symbol, tone]) =>
      `<div class="stat"><dt>${label}${symbol ? `<span class="stat-icon ${tone || ''}">${icon(symbol)}</span>` : ''}</dt>
        <dd>${value}</dd></div>`).join('')}</dl>`;
  }

  function normalize(value) {
    return String(value ?? '').toLocaleLowerCase('vi').normalize('NFD')
      .replace(/\p{M}/gu, '').replace(/đ/g, 'd');
  }

  function currentRoute() {
    const raw = location.hash.slice(1);
    const [pathPart, queryPart] = raw.split('?');
    const [page, id] = pathPart.split('/');
    return {
      page: page || 'dashboard',
      id,
      params: new URLSearchParams(queryPart || ''),
    };
  }

  function go(page) {
    if (location.hash === `#${page}`) render({ focus: flash ? '.flash' : 'h1', top: true });
    else location.hash = page;
  }

  function touchSession() {
    const now = Date.now();
    if (role && now - lastActivityAt > IDLE_LIMIT_MS) {
      role = '';
      aiOpen = false;
      save('sessionStorage', roleKey, '');
      flash = { error: true, message: 'Phiên làm việc đã tự động khóa sau 30 phút không hoạt động.' };
      lastActivityAt = now;
      render({ focus: '#login-title', top: true });
      return false;
    }
    lastActivityAt = now;
    return true;
  }

  /* ================= LOGIN VIEW ================= */
  function login() {
    return `<main class="login" id="main-content" tabindex="-1">
      <section class="login-intro" aria-label="Lưu trú">
        <div class="brand">${brand()}</div>
        <div>
          <span class="eyebrow">Boutique Hospitality Operations</span>
          <p class="login-display">Quản lý<br>khách sạn</p>
          <div class="login-pillars">
            <span>Đặt phòng &amp; Lưu trú</span>
            <span>Buồng phòng &amp; Tầng</span>
            <span>Trợ lý AI RBAC</span>
          </div>
        </div>
      </section>
      <section class="login-form" aria-labelledby="login-title">
        <form data-form="login">
          <header class="login-heading">
            <div class="login-pills">
              <span class="demo-label"><span></span>Dữ liệu mẫu Offline</span>
              <span class="policy-pill">${icon('clock')} Tự khóa 30 phút</span>
            </div>
            <h1 id="login-title" tabindex="-1">Bắt đầu ca làm việc</h1>
            <p class="muted">Chọn tài khoản nhân sự để mở bàn làm việc theo phân quyền.</p>
          </header>
          <fieldset class="role-picker">
            <legend>Tài khoản nhân sự trong ca</legend>
            ${Object.entries(H.roles).map(([value, label]) => {
              const [symbol, description] = roleDetails[value];
              const staff = staffOf(value);
              return `<label class="role-choice">
                <input type="radio" name="role" value="${value}" ${value === 'DESK' ? 'checked ' : ''}required>
                <span class="role-icon">${icon(symbol)}</span>
                <span class="role-copy">
                  <strong>${escape(staff.fullName)} · ${escape(label)}</strong>
                  <span>@${escape(staff.username)} · ${description}</span>
                </span>
                <span class="radio-mark" aria-hidden="true"></span>
              </label>`;
            }).join('')}
          </fieldset>
          ${showFlash()}
          <button class="button login-submit">Vào hệ thống ${icon('arrow')}</button>
          <button class="text-button reset-button" type="button" data-action="reset">Đặt lại dữ liệu mẫu</button>
        </form>
      </section>
    </main>`;
  }

  /* ================= DASHBOARD COMPONENTS ================= */
  function shiftAlertsBar(day) {
    if (!H.getShiftAlerts) return '';
    const alerts = H.getShiftAlerts(state, role, day) || [];
    if (!alerts.length) return '';
    return `<section class="section shift-alerts" aria-label="Cảnh báo ca trực">
      ${alerts.map((alert) => `<div class="shift-alert ${escape(alert.level || 'info')}">
        <div class="shift-alert-body">
          <strong>${escape(alert.title)}</strong>
          <span>${escape(alert.detail)}</span>
        </div>
        ${alert.route ? `<a href="${escape(alert.route.startsWith('#') ? alert.route : '#' + alert.route)}">Xử lý ${icon('arrow')}</a>` : ''}
      </div>`).join('')}
    </section>`;
  }

  function roomTimelineSection(day) {
    if (!H.getRoomTimeline) return '';
    const timeline = H.getRoomTimeline(state, day, 7);
    const headCells = timeline.days.map((d, idx) =>
      `<th scope="col" class="${idx === 0 ? 'is-today' : ''}">${dayHeader(d)}</th>`).join('');
    const bodyRows = timeline.rows.map(({ room, type, condition, cells }) => {
      const cellMarkup = cells.map((cell) => {
        if (cell.status === 'IN_HOUSE' || cell.status === 'BOOKED') {
          const targetRoute = can('booking') && cell.bookingId ? `#booking/${cell.bookingId}` : `#rooms/${encodeURIComponent(room.id)}`;
          const label = role === 'HOUSE' ? (cell.status === 'IN_HOUSE' ? 'Có khách' : 'Đã đặt') : (cell.guestName || bookingCode(cell.bookingId));
          return `<td><a class="tl-pill ${cell.status.toLowerCase()}" href="${targetRoute}" title="${escape(label)}">${escape(label)}</a></td>`;
        }
        if (cell.status === 'MAINTENANCE') {
          return `<td><a class="tl-pill maintenance" href="#rooms/${encodeURIComponent(room.id)}">Bảo trì</a></td>`;
        }
        if (can('new')) {
          return `<td><a class="tl-pill available" href="#new?from=${cell.day}&to=${H.plusDays(cell.day, 1)}&type=${encodeURIComponent(room.typeId)}">Trống</a></td>`;
        }
        return `<td><span class="tl-pill available">Trống</span></td>`;
      }).join('');
      return `<tr>
        <td><div class="tl-room">
          <div><strong>Phòng ${escape(room.id)}</strong><small>${escape(type.name)} · T${floorOf(room)}</small></div>
          ${badge(H.roomLabels, condition)}
        </div></td>
        ${cellMarkup}
      </tr>`;
    }).join('');

    return `<section class="section card timeline-card" aria-labelledby="timeline-title">
      <header class="panel-head">
        <div>
          <h2 id="timeline-title">Lịch phòng 7 ngày</h2>
          <p class="help">Theo dõi phân bổ phòng theo chu kỳ nửa mở [ngày đến, ngày đi) — bấm vào ô để mở phiếu hoặc đặt nhanh.</p>
        </div>
        <div class="timeline-legend">
          <span><i class="legend-dot in_house"></i>Đang lưu trú</span>
          <span><i class="legend-dot booked"></i>Đã đặt</span>
          <span><i class="legend-dot maintenance"></i>Bảo trì</span>
          <span><i class="legend-dot free"></i>Trống</span>
        </div>
      </header>
      <div class="timeline-wrap" role="region" aria-label="Bảng lịch phòng 7 ngày" tabindex="0">
        <table class="timeline-table">
          <thead><tr><th scope="col">Phòng</th>${headCells}</tr></thead>
          <tbody>${bodyRows}</tbody>
        </table>
      </div>
    </section>`;
  }

  function agendaPanel(agenda) {
    const counts = Object.fromEntries(Object.keys(agendaLabels).map((key) =>
      [key, agenda.filter(([, event]) => key === 'all' || key === event).length]));
    const rows = agenda.filter(([, event]) => agendaFilter === 'all' || agendaFilter === event)
      .map(([stay, event, day]) => {
        const reservation = state.bookings.find((item) => item.id === stay.bookingId);
        return `<tr><td><span class="badge ${event}">${agendaLabels[event]}</span></td>
          <td><a class="record-link" href="#booking/${reservation.id}">${escape(getGuest(reservation.guestId).name)}
            <small>${bookingCode(reservation.id)}</small></a></td>
          <td class="room-number">${escape(stay.roomId)}</td><td class="tabular">${shortDate(day)}</td></tr>`;
      });
    return `<section class="card agenda-panel" aria-labelledby="agenda-title">
      <header class="panel-head"><h2 id="agenda-title">Lịch trong ngày</h2>
        <span class="help" aria-live="polite">${rows.length} lượt</span></header>
      <div class="segments" role="group" aria-label="Lọc lịch trong ngày">
        ${Object.entries(agendaLabels).map(([key, label]) => `<button type="button"
          data-action="agenda" data-id="${key}" aria-pressed="${agendaFilter === key}">${label}
          <span aria-hidden="true">${counts[key]}</span></button>`).join('')}
      </div>
      ${table(['Nghiệp vụ', 'Khách', 'Phòng', 'Dự kiến'], rows, 'Chưa có lượt phòng trong mục này.')}
    </section>`;
  }

  function housekeepingQueuePanel(day) {
    const queue = H.getHousekeepingQueue ? H.getHousekeepingQueue(state, day) : [];
    return `<section class="card agenda-panel" aria-labelledby="hk-queue-title">
      <header class="panel-head">
        <div>
          <h2 id="hk-queue-title">Hàng đợi dọn buồng ưu tiên</h2>
          <p class="help">Xếp hạng tự động theo giờ nhận phòng kế tiếp.</p>
        </div>
        <span class="help">${queue.length} phòng</span>
      </header>
      ${queue.length ? `<div class="stack">${queue.map((item) => `<div class="hk-item">
        <div class="hk-item-info">
          <div class="actions">
            <strong class="room-number">Phòng ${escape(item.room.id)}</strong>
            <span class="help">· ${escape(item.type.name)}</span>
            <span class="badge ${String(item.priority).toLowerCase()}">${escape(item.priorityLabel)}</span>
          </div>
          <span class="help">${escape(item.reason)}${item.nextArrival ? ` · Khách đến ${shortDate(item.nextArrival)}` : ''}</span>
        </div>
        ${can('ready') ? `<button class="button secondary compact" type="button" data-action="ready" data-id="${escape(item.room.id)}">${icon('check')}Đã dọn xong</button>` : ''}
      </div>`).join('')}</div>`
        : '<div class="empty"><p>Tất cả phòng đã được dọn và bàn giao sạch.</p></div>'}
    </section>`;
  }

  function roomMap(statuses) {
    return `<section class="card room-map" aria-labelledby="room-map-title">
      <header class="panel-head"><h2 id="room-map-title">Sơ đồ phòng nhanh</h2>
        <span class="help">${statuses.length} phòng</span></header>
      <div class="room-tiles">
        ${statuses.map(([room, status]) => `<a class="room-tile ${status.toLowerCase()}"
          href="#rooms/${encodeURIComponent(room.id)}"
          aria-label="Phòng ${escape(room.id)}, ${H.roomLabels[status]}"><i aria-hidden="true"></i>
          ${escape(room.id)}</a>`).join('')}
      </div>
      <div class="room-legend">${Object.entries(H.roomLabels).map(([status, label]) =>
        `<span class="${status.toLowerCase()}"><i aria-hidden="true"></i>${label}</span>`).join('')}</div>
      <a class="text-button map-link" href="#rooms">Mở quản lý buồng phòng ${icon('arrow')}</a>
    </section>`;
  }

  function auditFeedPanel() {
    const logs = [...(state.auditLogs || [])].slice(-5).reverse();
    return `<section class="card stack" aria-labelledby="audit-title">
      <header class="panel-head">
        <h2 id="audit-title">Nhật ký ca trực · Observer</h2>
        <span class="help">${(state.auditLogs || []).length} sự kiện</span>
      </header>
      ${logs.length ? `<ul class="audit-feed">${logs.map((entry) => `<li class="audit-item">
        <div class="audit-meta">
          <span class="audit-event">${escape(entry.type || entry.event || 'EVENT')}</span>
          <span class="tabular">${escape(entry.at || entry.date || '')} · ${escape(entry.actor || H.roles[entry.role] || entry.role || '')}</span>
        </div>
        <span class="audit-summary">${escape(entry.detail || entry.summary || entry.message || '')}</span>
      </li>`).join('')}</ul>`
        : '<div class="empty"><p>Chưa có sự kiện ca trực được ghi nhận.</p></div>'}
    </section>`;
  }

  function dashboard() {
    const day = today();
    const staff = staffOf(role);
    const arrivals = state.stays.filter((stay) => stay.status === 'BOOKED' && stay.from === day);
    const departures = state.stays.filter((stay) => stay.status === 'IN_HOUSE' && stay.to <= day);
    const statuses = state.rooms.map((room) => [room, H.roomStatus(state, room)]);
    const dirty = statuses.filter(([, status]) => status === 'DIRTY');
    const ready = statuses.filter(([, status]) => status === 'READY').length;
    const inHouse = statuses.filter(([, status]) => status === 'OCCUPIED').length;
    const occupancy = statuses.length ? Math.round((inHouse / statuses.length) * 100) : 0;

    const cards = stats([
      ['Chờ nhận hôm nay', arrivals.length, 'arrival', ''],
      ['Đến hạn trả phòng', departures.length, 'departure', 'violet'],
      ['Phòng sẵn sàng', ready, 'bed', 'green'],
      ['Phòng cần dọn', dirty.length, 'sparkles', 'amber'],
    ]);

    const agenda = [
      ...arrivals.map((stay) => [stay, 'arrival', stay.from]),
      ...departures.map((stay) => [stay, 'departure', stay.to]),
    ];

    return `<header class="hero">
      <div class="hero-content">
        <span class="eyebrow">Xin chào, ${escape(staff.fullName)} · ${escape(H.roles[role])}</span>
        <h1 tabindex="-1">Tổng quan ca trực</h1>
        <p>${role === 'HOUSE'
          ? 'Theo dõi hàng đợi dọn buồng ưu tiên, lịch phòng 7 ngày và bàn giao buồng sạch trong ca.'
          : 'Điều phối nhận/trả phòng, theo dõi lịch phòng 7 ngày và kiểm soát buồng phòng trực tiếp.'}</p>
        <div class="hero-actions">
          ${can('new') ? buttonLink('new', 'Tạo đặt phòng', 'hero-button', 'plus') : buttonLink('rooms', 'Xem buồng phòng', 'hero-button', 'bed')}
          <button class="button hero-ai-btn" type="button" data-action="toggle-ai">${icon('sparkles')}Mở Trợ lý AI</button>
        </div>
      </div>
      <div class="hero-occupancy">
        <div class="occupancy-label">${icon('key')} Công suất phòng hiện tại</div>
        <p><strong>${inHouse}</strong><span> / ${statuses.length} phòng</span><span class="occ-pct">${occupancy}%</span></p>
        <progress value="${occupancy}" max="100" aria-label="Tỷ lệ phòng đang có khách">${occupancy}%</progress>
      </div>
    </header>
    ${shiftAlertsBar(day)}
    <div class="section">${cards}</div>
    ${roomTimelineSection(day)}
    <div class="section dashboard-grid">
      <div class="stack">
        ${role === 'HOUSE' ? housekeepingQueuePanel(day) : `${agendaPanel(agenda)}${dirty.length ? housekeepingQueuePanel(day) : ''}`}
      </div>
      <div class="dashboard-side">
        ${roomMap(statuses)}
        ${auditFeedPanel()}
      </div>
    </div>`;
  }

  /* ================= BOOKINGS LIST ================= */
  function bookingRows() {
    const query = normalize(bookingFilter.query.trim());
    return [...state.bookings].reverse().flatMap((reservation) => {
      const guest = getGuest(reservation.guestId);
      const stays = staysFor(reservation.id);
      const status = H.labelsForBooking(stays);
      const matchedBy = [bookingCode(reservation.id), guest.name, guest.phone, ...stays.map((stay) => stay.roomId)];
      if ((bookingFilter.status && status !== bookingFilter.status)
        || !matchedBy.some((value) => normalize(value).includes(query))) return [];
      const n = H.nights(stays[0].from, stays[0].to);
      return [`<tr>
        <td><a class="record-link" href="#booking/${reservation.id}">${bookingCode(reservation.id)}</a></td>
        <td><strong>${escape(guest.name)}</strong><span class="guest-phone">${escape(guest.phone)}</span></td>
        <td>${stays.map((stay) => `<span class="room-chip">${escape(stay.roomId)}</span>`).join(' ')}</td>
        <td class="tabular">${shortDate(stays[0].from)} – ${shortDate(stays[0].to)} <span class="help">(${n} đêm)</span></td>
        <td>${badge(H.bookingLabels, status)}</td>
      </tr>`];
    });
  }

  function bookingTable(rows) {
    return table(['Mã phiếu', 'Khách đặt', 'Phòng', 'Kỳ lưu trú', 'Trạng thái'], rows,
      'Không tìm thấy phiếu phù hợp. Thử từ khóa khác hoặc xóa bộ lọc.');
  }

  function bookings() {
    const rows = bookingRows();
    return pageHeading('Đặt phòng', 'Tra cứu phiếu đặt phòng, thông tin khách và trạng thái lưu trú.',
      can('new') ? buttonLink('new', 'Tạo đặt phòng', '', 'plus') : '') + `
      <section class="card stack">
        <form class="filter-fields" data-form="booking-filter" role="search" aria-label="Tìm phiếu đặt phòng">
          <label>Mã phiếu, khách hoặc số phòng
            <span class="search-field">${icon('search')}<input name="query" type="search"
              value="${escape(bookingFilter.query)}" placeholder="Tìm theo tên, mã phiếu, phòng hoặc số điện thoại"></span></label>
          <label>Trạng thái phiếu<select name="status">${opt('', 'Tất cả', bookingFilter.status)}
            ${Object.entries(H.bookingLabels).map(([value, label]) => opt(value, label, bookingFilter.status)).join('')}</select></label>
          <button class="button secondary" type="button" data-action="clear-bookings"
            ${bookingFilter.query || bookingFilter.status ? '' : 'disabled'}>Xóa bộ lọc</button>
        </form>
        <p id="booking-count" class="result-count tabular" role="status">${rows.length} phiếu</p>
        <div id="booking-results">${bookingTable(rows)}</div>
      </section>`;
  }

  /* ================= NEW BOOKING ================= */
  function newBooking(_, params) {
    const day = today();
    if (!searchResult && params && (params.get('from') || params.get('type'))) {
      const preQuery = {
        from: params.get('from') || day,
        to: params.get('to') || H.plusDays(params.get('from') || day, 1),
        guests: Number(params.get('guests') || 2),
        typeId: params.get('type') || params.get('typeId') || '',
      };
      try {
        searchResult = { query: preQuery, rooms: H.search(state, preQuery, day) };
      } catch {
        searchResult = undefined;
      }
    }
    const query = searchResult?.query ?? { from: day, to: H.plusDays(day, 1), guests: 2, typeId: '' };
    const fromField = `<label>Ngày đến<input type="date" name="from" min="${day}" value="${escape(query.from)}" required></label>`;
    const toField = `<label>Ngày đi<input type="date" name="to" min="${H.plusDays(query.from, 1)}" value="${escape(query.to)}" required></label>`;
    let results = '';
    if (searchResult) {
      const { rooms } = searchResult;
      const preRoom = params?.get('room');
      const choices = rooms.map((room) => {
        const type = getType(room.typeId);
        const preChecked = preRoom === room.id;
        return `<label class="choice"><input type="checkbox" name="room" value="${escape(room.id)}" data-rate="${type.rate}"${preChecked ? ' checked' : ''}>
          <span><strong>Phòng ${escape(room.id)} · ${escape(type.name)}</strong> (Tầng ${floorOf(room)})
            <span class="help tabular">Tối đa ${type.capacity} khách · ${money(type.rate)}/đêm</span></span></label>`;
      }).join('');
      const preRoomObj = preRoom ? rooms.find((r) => r.id === preRoom) : null;
      const preRate = preRoomObj ? getType(preRoomObj.typeId).rate * H.nights(searchResult.query.from, searchResult.query.to) : 0;
      results = `<section id="room-results" class="section card stack" aria-labelledby="room-results-title">
        <header class="panel-head"><h2 id="room-results-title" tabindex="-1">${rooms.length} phòng phù hợp</h2>
          <p class="help tabular">${H.nights(searchResult.query.from, searchResult.query.to)} đêm · Đơn giá được chốt khi xác nhận</p></header>
        ${rooms.length ? `<form data-form="reserve" class="stack">
          <div class="room-grid">${choices}</div>
          <div class="fields">
            <label>Họ tên khách đặt<input name="name" required minlength="2" maxlength="100" autocomplete="name" placeholder="Ví dụ: Lê Minh Khôi"></label>
            <label>Số điện thoại<input name="phone" type="tel" required autocomplete="tel" inputmode="tel" placeholder="Ví dụ: 0912345678"></label>
          </div>
          <p class="total booking-total" aria-live="polite" id="booking-total">
            <span>${preRoomObj ? 'Tiền phòng dự kiến cho 1 phòng' : 'Chưa chọn phòng'}</span><strong>${money(preRate)}</strong></p>
          <div class="form-error" data-form-error role="alert" hidden></div>
          <div class="actions"><button class="button">${icon('check')}Xác nhận đặt phòng</button></div>
        </form>` : '<p class="empty">Không có phòng trống phù hợp. Thử đổi ngày, loại phòng hoặc số khách.</p>'}</section>`;
    }
    return pageHeading('Tạo đặt phòng', 'Tra phòng trống theo kỳ lưu trú, chọn phòng và chốt đơn giá.') + `
      <section class="card stack"><h2>Tra phòng trống</h2>
        <form class="stack" data-form="search">
          <div class="fields">
            ${fromField}${toField}
            <label>Khách mỗi phòng<input name="guests" type="number" min="1" step="1" value="${query.guests}" required></label>
            <label>Loại phòng<select name="type">${opt('', 'Tất cả', query.typeId)}
              ${state.roomTypes.map((type) => opt(type.id, `${type.name} (${money(type.rate)})`, query.typeId)).join('')}</select></label>
            <button class="button">${icon('search')}Tra phòng</button>
          </div>
          <div class="form-error" data-form-error role="alert" hidden></div>
        </form>
      </section>${results}`;
  }

  /* ================= BOOKING DETAIL & RECEIPT ================= */
  function stayStepper(stay, room) {
    if (stay.status === 'CANCELLED') {
      return `<div class="stepper" aria-label="Tiến trình lưu trú">
        <div class="step-node is-done"><span class="step-dot">1</span>Đã đặt</div>
        <div class="step-node is-cancelled"><span class="step-dot">×</span>Đã hủy lượt phòng</div>
      </div>`;
    }
    const cleaned = stay.status === 'COMPLETED' && room && H.roomStatus(state, room) === 'READY';
    const steps = [
      ['Đã đặt', true, stay.status === 'BOOKED'],
      ['Đang ở', ['IN_HOUSE', 'COMPLETED'].includes(stay.status), stay.status === 'IN_HOUSE'],
      ['Đã trả', stay.status === 'COMPLETED', stay.status === 'COMPLETED' && !cleaned],
      ['Đã dọn', cleaned, cleaned],
    ];
    return `<div class="stepper" aria-label="Vòng đời lượt lưu trú">
      ${steps.map(([label, reached, active], idx) => {
        const cls = reached ? (active && idx < 3 ? 'is-active' : 'is-done') : '';
        return `<div class="step-node ${cls}"><span class="step-dot">${reached ? '✓' : idx + 1}</span>${label}</div>`;
      }).join('')}
    </div>`;
  }

  function stayDetails(stay) {
    const bill = H.bill(state, stay);
    const room = state.rooms.find((item) => item.id === stay.roomId);
    const type = getType(room.typeId);
    const payment = state.payments.find((item) => item.stayId === stay.id);
    const usageRows = bill.uses.map((use) => `<tr>
      <td>${escape(getService(use.serviceId).name)}</td>
      <td class="tabular">${shortDate(use.usedOn)}</td>
      <td class="tabular">${use.quantity}</td>
      <td class="price-cell">${money(use.rate)}</td>
      <td class="price-cell">${money(use.rate * use.quantity)}</td>
    </tr>`);

    const actions = [];
    if (stay.status === 'BOOKED' && can('checkIn')) {
      actions.push(`<div class="actions">
        <button class="button" type="button" data-action="check-in" data-id="${stay.id}">${icon('key')}Nhận phòng</button>
        <button class="button danger" type="button" data-action="cancel" data-id="${stay.id}">Hủy lượt phòng</button>
      </div>`);
    }
    if (stay.status === 'IN_HOUSE' && can('service')) {
      actions.push(`<details class="subpanel"><summary>Ghi dịch vụ</summary>
        <form class="stack" data-form="service" data-id="${stay.id}">
          <div class="fields">
            <label>Dịch vụ<select name="service" required>${state.services.map((service) =>
              opt(service.id, `${service.name} · ${money(service.rate)}`)).join('')}</select></label>
            <label>Số lượng<input name="quantity" type="number" min="1" max="999" step="1" value="1" required></label>
            <button class="button secondary">${icon('plus')}Ghi dịch vụ</button>
          </div>
          <div class="form-error" data-form-error role="alert" hidden></div>
        </form></details>`);
    }
    if (stay.status === 'IN_HOUSE' && can('checkOut')) {
      actions.push(`<details class="subpanel"><summary>Trả phòng và thu tiền</summary>
        <form class="stack" data-form="checkout" data-id="${stay.id}">
          <div class="checkout-helper">
            <p class="help tabular">Tổng cần thu <strong>${money(bill.total)}</strong>. Xác nhận sau khi nhận đủ tiền.</p>
            <button class="button secondary compact" type="button" data-action="fill-checkout" data-amount="${bill.total}">Điền đúng tổng tiền</button>
          </div>
          <div class="fields">
            <label>Phương thức<select name="method" required>${Object.entries(H.methods).map(([code, label]) =>
              opt(code, label)).join('')}</select></label>
            <label>Số tiền đã nhận (VND)<input name="amount" type="number" min="1" step="1" value="${bill.total}" required></label>
            <button class="button">${icon('check')}Xác nhận trả phòng</button>
          </div>
          <div class="form-error" data-form-error role="alert" hidden></div>
        </form></details>`);
    }

    const receipt = payment ? `<div class="total booking-total" role="status">
      <span class="tabular">Phiếu thu ${paymentCode(payment.id)} · ${money(payment.amount)} · ${H.methods[payment.method]} · ${shortDate(payment.paidOn)}</span>
      <button class="button secondary compact" type="button" data-action="open-receipt" data-id="${payment.id}">${icon('receipt')}Xem &amp; In phiếu thu</button>
    </div>` : '';

    const charges = stay.status === 'CANCELLED' ? '' : `<div class="bill-summary">
      <div><span>Tiền phòng (${bill.nights ?? H.nights(stay.from, stay.to)} đêm × ${money(stay.rate)})</span><strong>${money(bill.roomAmount)}</strong></div>
      <div><span>Dịch vụ phát sinh (${bill.uses.length} lượt)</span><strong>${money(bill.serviceAmount)}</strong></div>
      <div><span>Tổng thanh toán</span><strong>${money(bill.total)}</strong></div>
    </div>`;

    return `<article class="card stay-panel">
      <div class="row-title">
        <div class="actions">
          <h2>Phòng ${escape(stay.roomId)} · ${escape(type.name)}</h2>
          <span class="badge brass tabular">Đơn giá chốt ${money(stay.rate)}/đêm</span>
        </div>
        ${badge(H.stayLabels, stay.status)}
      </div>
      <p class="help tabular">${shortDate(stay.from)} – ${shortDate(stay.to)} · ${H.nights(stay.from, stay.to)} đêm · ${stay.guests} khách · Tầng ${floorOf(room)}</p>
      ${stayStepper(stay, room)}
      ${usageRows.length ? table(['Dịch vụ', 'Ngày dùng', 'Số lượng', 'Đơn giá', 'Thành tiền'], usageRows, '') : ''}
      ${charges}${receipt}${actions.join('')}
    </article>`;
  }

  function booking(id) {
    const reservation = state.bookings.find((item) => item.id === Number(id));
    if (!reservation) return pageHeading('Không tìm thấy phiếu', '', buttonLink('bookings', 'Về danh sách'));
    const guest = getGuest(reservation.guestId);
    const stays = staysFor(reservation.id);
    return pageHeading(bookingCode(reservation.id),
      `${escape(guest.name)} · ${escape(guest.phone)} · Đặt ngày ${shortDate(reservation.createdOn)}`,
      buttonLink('bookings', 'Về danh sách', 'secondary'))
      + `<div class="stack"><div>${badge(H.bookingLabels, H.labelsForBooking(stays))}</div>
        ${stays.map(stayDetails).join('')}</div>`;
  }

  function renderReceiptModal(paymentId) {
    const payment = state.payments.find((p) => p.id === Number(paymentId));
    if (!payment || !receiptDialog) return;
    const stay = state.stays.find((s) => s.id === payment.stayId);
    const reservation = state.bookings.find((b) => b.id === stay.bookingId);
    const guest = getGuest(reservation.guestId);
    const room = state.rooms.find((r) => r.id === stay.roomId);
    const type = getType(room.typeId);
    const bill = H.bill(state, stay);
    const n = bill.nights ?? H.nights(stay.from, stay.to);
    const cashier = staffOf(role === 'MANAGER' ? 'MANAGER' : 'DESK');

    const lines = [
      `<tr><td>Tiền phòng ${escape(room.id)} (${escape(type.name)})</td><td class="tabular">${n} đêm</td><td class="price-cell">${money(stay.rate)}</td><td class="price-cell">${money(bill.roomAmount)}</td></tr>`,
      ...bill.uses.map((u) => `<tr><td>${escape(getService(u.serviceId).name)}</td><td class="tabular">${u.quantity}</td><td class="price-cell">${money(u.rate)}</td><td class="price-cell">${money(u.rate * u.quantity)}</td></tr>`),
    ];

    const container = receiptDialog.querySelector('#receipt-content');
    if (container) {
      container.innerHTML = `<div class="receipt-sheet">
        <div class="receipt-header">
          <div>
            <span class="eyebrow">Boutique Hospitality</span>
            <h2 id="receipt-title" class="receipt-brand">PHIẾU THU THANH TOÁN</h2>
            <p class="help">Lưu trú Hotel · Chứng từ lưu trữ nội bộ</p>
          </div>
          <span class="badge brass tabular">${paymentCode(payment.id)}</span>
        </div>
        <div class="receipt-meta">
          <div><span>Khách hàng</span><strong>${escape(guest.name)}</strong></div>
          <div><span>Số điện thoại</span><strong class="tabular">${escape(guest.phone)}</strong></div>
          <div><span>Mã đặt phòng</span><strong class="tabular">${bookingCode(reservation.id)}</strong></div>
          <div><span>Kỳ lưu trú</span><strong class="tabular">${shortDate(stay.from)} – ${shortDate(stay.to)} (${n} đêm)</strong></div>
          <div><span>Phương thức thu</span><strong>${H.methods[payment.method]}</strong></div>
          <div><span>Ngày ghi nhận</span><strong class="tabular">${shortDate(payment.paidOn)} · ${escape(cashier.fullName)}</strong></div>
        </div>
        ${table(['Khoản mục', 'SL', 'Đơn giá', 'Thành tiền'], lines, '')}
        <div class="receipt-total-row">
          <span>Tổng cộng đã thu</span>
          <strong>${money(payment.amount)}</strong>
        </div>
        <div class="actions dialog-actions receipt-print-hide">
          <button class="button secondary" type="button" data-action="close-receipt">Đóng</button>
          <button class="button" type="button" data-action="print-receipt">${icon('printer')}In phiếu thu</button>
        </div>
      </div>`;
    }
    receiptDialog.showModal?.();
  }

  /* ================= ROOMS & HOUSEKEEPING ================= */
  function roomCard(room, heading = 'h3', hkMap = new Map()) {
    const day = today();
    const status = H.roomStatus(state, room);
    const type = getType(room.typeId);
    const activeStay = state.stays.find((stay) => stay.roomId === room.id && stay.status === 'IN_HOUSE');
    const bookedStays = state.stays.filter((stay) => stay.roomId === room.id && stay.status === 'BOOKED' && stay.to > day);
    const bookingsCount = state.stays.filter((stay) => stay.roomId === room.id && ['BOOKED', 'IN_HOUSE'].includes(stay.status)).length;
    const hkInfo = hkMap.get(room.id);

    let occupancyInfo = '';
    if (activeStay) {
      const res = state.bookings.find((b) => b.id === activeStay.bookingId);
      const guest = res ? getGuest(res.guestId) : null;
      occupancyInfo = role === 'HOUSE'
        ? `<p class="help tabular">Đang lưu trú: ${shortDate(activeStay.from)} – ${shortDate(activeStay.to)}</p>`
        : `<p class="help tabular">Khách: <a href="#booking/${activeStay.bookingId}">${escape(guest?.name || '')}</a> (${shortDate(activeStay.from)} – ${shortDate(activeStay.to)})</p>`;
    } else if (bookedStays.length) {
      const nextStay = [...bookedStays].sort((a, b) => a.from.localeCompare(b.from))[0];
      occupancyInfo = `<p class="help tabular">Lịch kế tiếp: ${shortDate(nextStay.from)} – ${shortDate(nextStay.to)}</p>`;
    }

    const actions = [];
    if (status === 'DIRTY' && can('ready')) {
      actions.push(`<button class="button secondary" type="button" data-action="ready" data-id="${escape(room.id)}">${icon('check')}Xác nhận đã dọn</button>`);
    }
    if (can('maintenance') && (status === 'MAINTENANCE' || !bookingsCount)) {
      actions.push(`<button class="button secondary" type="button"
        data-action="${status === 'MAINTENANCE' ? 'end-maintenance' : 'maintenance'}" data-id="${escape(room.id)}">
        ${status === 'MAINTENANCE' ? 'Kết thúc bảo trì' : 'Đưa vào bảo trì'}</button>`);
    }

    return `<article class="card room-card" data-room="${escape(room.id)}">
      <div class="row-title"><${heading}>Phòng ${escape(room.id)}</${heading}>
        <span class="room-icon">${icon('bed')}</span></div>
      <p class="help">${escape(type.name)} · Tối đa ${type.capacity} khách · Tầng ${floorOf(room)}</p>
      <div class="badges-row">
        ${badge(H.roomLabels, status)}
        ${hkInfo ? `<span class="badge ${String(hkInfo.priority).toLowerCase()}">${escape(hkInfo.priorityLabel)}</span>` : ''}
      </div>
      ${hkInfo ? `<p class="help">${escape(hkInfo.reason)}</p>` : ''}
      ${occupancyInfo}
      ${actions.length ? `<div class="actions">${actions.join('')}</div>` : ''}
    </article>`;
  }

  function rooms(id) {
    const day = today();
    const room = state.rooms.find((item) => encodeURIComponent(item.id) === id);
    const status = Object.hasOwn(H.roomLabels, id) ? id : '';
    const filtered = room ? [room] : state.rooms.filter((item) => !status || H.roomStatus(state, item) === status);
    const hkQueue = H.getHousekeepingQueue ? H.getHousekeepingQueue(state, day) : [];
    const hkMap = new Map(hkQueue.map((item) => [item.room.id, item]));

    let bodyContent = '';
    if (!filtered.length) {
      bodyContent = '<div class="card empty">Không có phòng ở trạng thái này.</div>';
    } else if (room) {
      bodyContent = `<div class="room-grid">${roomCard(room, 'h2', hkMap)}</div>`;
    } else {
      const floors = [...new Set(filtered.map(floorOf))].sort((a, b) => a - b);
      bodyContent = floors.map((fl) => {
        const floorRooms = filtered.filter((r) => floorOf(r) === fl);
        const typeNames = [...new Set(floorRooms.map((r) => getType(r.typeId)?.name).filter(Boolean))].join(' / ');
        return `<section class="floor-section">
          <div class="floor-heading">
            <h2>Tầng ${fl} · ${escape(typeNames)}</h2>
            <span class="help tabular">${floorRooms.length} phòng</span>
          </div>
          <div class="room-grid">${floorRooms.map((item) => roomCard(item, 'h3', hkMap)).join('')}</div>
        </section>`;
      }).join('');
    }

    return pageHeading('Buồng phòng', 'Theo dõi tình trạng theo tầng, ưu tiên dọn buồng và bảo trì phòng.')
      + `<section class="room-list" aria-label="Danh sách phòng">
        <div class="filter-bar card">
          <nav class="segments" aria-label="Lọc trạng thái phòng">
            ${Object.entries({ '': 'Tất cả', ...H.roomLabels }).map(([value, label]) => `<a
              href="#rooms${value ? `/${value}` : ''}"${value === status && !room ? ' aria-current="page"' : ''}>${label}</a>`).join('')}
          </nav>
          <span class="help tabular">${filtered.length} phòng</span>
        </div>
        ${bodyContent}
      </section>`;
  }

  /* ================= REPORTS & SVG CHARTS ================= */
  function renderReportCharts(report) {
    const cash = report.byMethod.find((m) => m.method === 'CASH')?.amount || 0;
    const transfer = report.byMethod.find((m) => m.method === 'TRANSFER')?.amount || 0;
    const totalPay = cash + transfer;
    const cashPct = totalPay ? Math.round((cash / totalPay) * 100) : 0;
    const transferPct = totalPay ? 100 - cashPct : 0;

    const roomRev = report.roomRevenue ?? 0;
    const svcRev = report.serviceRevenue ?? 0;
    const totalRevStruct = roomRev + svcRev;
    const roomPct = totalRevStruct ? Math.round((roomRev / totalRevStruct) * 100) : 0;
    const svcPct = totalRevStruct ? 100 - roomPct : 0;

    const roomTypes = report.byRoomType || [];
    const maxTypeAmount = Math.max(1, ...roomTypes.map((r) => r.amount));
    const barColors = ['#244A8F', '#B37A34', '#1F6A4A'];

    const typeBarsSvg = roomTypes.map((item, idx) => {
      const y = 10 + idx * 42;
      const w = item.amount > 0 ? Math.max(8, Math.round((item.amount / maxTypeAmount) * 215)) : 0;
      const color = barColors[idx % barColors.length];
      return `<g transform="translate(0, ${y})">
        <text x="0" y="15" fill="#172338" font-size="12.5" font-weight="650">${escape(item.name)}</text>
        <rect x="86" y="3" width="215" height="18" rx="5" fill="#EFECE5"/>
        ${w > 0 ? `<rect x="86" y="3" width="${w}" height="18" rx="5" fill="${color}"/>` : ''}
        <text x="310" y="16" fill="#172338" font-size="12" font-weight="700">${escape(money(item.amount))}</text>
      </g>`;
    }).join('');

    return `<section class="section charts-grid" aria-label="Biểu đồ trực quan doanh thu">
      <article class="card chart-card">
        <header class="panel-head"><h2>Cơ cấu thanh toán &amp; Nguồn thu</h2><span class="help">SVG Offline</span></header>
        <div>
          <p class="help" style="margin-bottom:6px">Phương thức thanh toán (${totalPay ? `${cashPct}% Tiền mặt · ${transferPct}% Chuyển khoản` : 'Chưa phát sinh'})</p>
          <svg class="svg-chart" viewBox="0 0 400 28" role="img" aria-label="Tỷ lệ phương thức thanh toán">
            <rect x="0" y="2" width="400" height="22" rx="6" fill="#EFECE5"/>
            ${totalPay ? `
              <rect x="0" y="2" width="${Math.round((cash / totalPay) * 400)}" height="22" rx="6" fill="#1F6A4A"/>
              <rect x="${Math.round((cash / totalPay) * 400)}" y="2" width="${400 - Math.round((cash / totalPay) * 400)}" height="22" rx="6" fill="#244A8F"/>
            ` : ''}
          </svg>
          <div class="chart-legend" style="margin-top:6px">
            <span><i class="swatch" style="background:#1F6A4A"></i>Tiền mặt: ${money(cash)}</span>
            <span><i class="swatch" style="background:#244A8F"></i>Chuyển khoản: ${money(transfer)}</span>
          </div>
        </div>
        <div>
          <p class="help" style="margin-bottom:6px">Tiền phòng vs Dịch vụ (${totalRevStruct ? `${roomPct}% Phòng · ${svcPct}% Dịch vụ` : 'Chưa phát sinh'})</p>
          <svg class="svg-chart" viewBox="0 0 400 28" role="img" aria-label="Tỷ lệ tiền phòng và dịch vụ">
            <rect x="0" y="2" width="400" height="22" rx="6" fill="#EFECE5"/>
            ${totalRevStruct ? `
              <rect x="0" y="2" width="${Math.round((roomRev / totalRevStruct) * 400)}" height="22" rx="6" fill="#244A8F"/>
              <rect x="${Math.round((roomRev / totalRevStruct) * 400)}" y="2" width="${400 - Math.round((roomRev / totalRevStruct) * 400)}" height="22" rx="6" fill="#B37A34"/>
            ` : ''}
          </svg>
          <div class="chart-legend" style="margin-top:6px">
            <span><i class="swatch" style="background:#244A8F"></i>Tiền phòng: ${money(roomRev)}</span>
            <span><i class="swatch" style="background:#B37A34"></i>Dịch vụ: ${money(svcRev)}</span>
          </div>
        </div>
      </article>
      <article class="card chart-card">
        <header class="panel-head"><h2>Doanh thu theo Hạng phòng</h2><span class="help">${roomTypes.length} hạng</span></header>
        <svg class="svg-chart" viewBox="0 0 460 ${Math.max(90, roomTypes.length * 42 + 12)}" role="img" aria-label="Biểu đồ doanh thu theo hạng phòng">
          ${typeBarsSvg}
        </svg>
      </article>
    </section>`;
  }

  function reports() {
    const day = today();
    const range = reportRange ?? { from: `${day.slice(0, 7)}-01`, to: day };
    const report = H.report(state, role, range.from, range.to);
    const rows = [...report.payments].reverse().map((payment) => {
      const stay = state.stays.find((item) => item.id === payment.stayId);
      return `<tr>
        <td class="tabular"><strong>${paymentCode(payment.id)}</strong></td>
        <td class="tabular">${shortDate(payment.paidOn)}</td>
        <td><a href="#booking/${stay.bookingId}">${bookingCode(stay.bookingId)}</a></td>
        <td class="room-number">${escape(stay.roomId)}</td>
        <td>${H.methods[payment.method]}</td>
        <td class="price-cell">${money(payment.amount)}</td>
        <td><button class="button secondary compact" type="button" data-action="open-receipt" data-id="${payment.id}">${icon('receipt')}Xem phiếu</button></td>
      </tr>`;
    });

    const aiRows = [...(state.aiLogs || [])].reverse().slice(0, 12).map((log) => `<tr>
      <td class="tabular">${escape(log.createdAt || log.at || '')}</td>
      <td>${escape(H.roles[log.role] || log.role)}</td>
      <td>${escape(log.prompt)}</td>
      <td class="tabular">${escape(log.intent)}</td>
      <td><code>${escape(log.toolUsed || log.tool || '')}</code></td>
      <td>${badge({ ALLOWED: 'ALLOWED', DENIED: 'DENIED', CONFIRMED: 'CONFIRMED' }, log.status)}</td>
    </tr>`);

    return pageHeading('Báo cáo & Đối soát', 'Tổng hợp doanh thu đã thu, cơ cấu dịch vụ, phiếu thu và nhật ký AI Agent.',
      `<button class="button secondary" type="button" data-action="export-csv">${icon('download')}Xuất CSV</button>`) + `
      <form class="card stack" data-form="report">
        <div class="filter-bar">
          <div class="segments" role="group" aria-label="Chọn nhanh khoảng ngày">
            <button type="button" data-action="report-preset" data-preset="today">Hôm nay</button>
            <button type="button" data-action="report-preset" data-preset="week">7 ngày qua</button>
            <button type="button" data-action="report-preset" data-preset="month">Tháng này</button>
          </div>
        </div>
        <div class="fields">
          <label>Từ ngày<input type="date" name="from" value="${escape(range.from)}" required></label>
          <label>Đến ngày<input type="date" name="to" value="${escape(range.to)}" required></label>
          <button class="button">Xem báo cáo</button>
        </div>
        <div class="form-error" data-form-error role="alert" hidden></div>
      </form>
      <div class="section">${stats([
        ['Doanh thu đã thu', money(report.revenue), 'chart', ''],
        ['Tiền phòng', money(report.roomRevenue ?? 0), 'bed', 'brass'],
        ['Tiền dịch vụ', money(report.serviceRevenue ?? 0), 'sparkles', 'amber'],
        ['Lượt phòng đã trả', report.completed, 'check', 'green'],
      ])}</div>
      ${renderReportCharts(report)}
      <section class="section card stack"><h2>Đối soát theo phương thức</h2>
        ${table(['Phương thức', 'Số phiếu', 'Đã thu'], report.byMethod.map((item) =>
          `<tr><td>${H.methods[item.method]}</td><td class="tabular">${item.count}</td><td class="price-cell">${money(item.amount)}</td></tr>`), '')}
      </section>
      <section class="section card stack"><h2 id="report-results" tabindex="-1">Phiếu thu</h2>
        ${table(['Phiếu thu', 'Ngày thu', 'Phiếu đặt', 'Phòng', 'Phương thức', 'Số tiền', 'Chứng từ'],
          rows, 'Chưa có phiếu thu trong khoảng ngày này.')}</section>
      <section class="section card stack">
        <header class="panel-head"><h2>Nhật ký tương tác AI Agent</h2><span class="help">${(state.aiLogs || []).length} truy vấn</span></header>
        ${table(['Thời điểm', 'Vai trò', 'Câu lệnh', 'Ý định', 'Tool', 'Trạng thái'],
          aiRows, 'Chưa có lượt truy vấn Trợ lý AI nào trong phiên này.')}
      </section>`;
  }

  /* ================= CATALOG PRICING (UC13) ================= */
  function catalog() {
    return pageHeading('Bảng giá phòng & dịch vụ', 'Quản trị đơn giá niêm yết theo hạng phòng và dịch vụ bổ sung (UC13).') + `
      <div class="snapshot-callout">
        ${icon('shield')}
        <div>
          <strong>Quy tắc Đơn giá chốt (BR-02 / BR-05 · Snapshot Pricing)</strong>
          <p class="help" style="color:inherit;margin-top:3px">Cập nhật giá tại đây chỉ áp dụng cho các phiếu đặt và lượt ghi dịch vụ <strong>tạo mới sau thời điểm sửa</strong>. Các lượt đã chốt trước đó (như KS-1001, KS-1002) giữ nguyên đơn giá tại thời điểm giao dịch.</p>
        </div>
      </div>
      <section class="section stack">
        <h2>Đơn giá theo Hạng phòng</h2>
        <div class="catalog-grid">
          ${state.roomTypes.map((type) => `<article class="card catalog-card">
            <div>
              <div class="row-title"><h3>${escape(type.name)}</h3><span class="badge brass">${escape(type.id)}</span></div>
              <p class="help tabular" style="margin-top:4px">Sức chứa: ${type.capacity} khách · Giá hiện tại: <strong>${money(type.rate)}/đêm</strong></p>
            </div>
            <form class="catalog-form" data-form="update-room-rate" data-id="${escape(type.id)}">
              <label>Đơn giá mới (VND)
                <input name="rate" type="number" min="100000" step="10000" value="${type.rate}" required>
              </label>
              <button class="button secondary">Cập nhật</button>
              <div class="form-error" data-form-error role="alert" hidden style="grid-column:1 / -1"></div>
            </form>
          </article>`).join('')}
        </div>
      </section>
      <section class="section stack">
        <h2>Đơn giá Dịch vụ bổ sung</h2>
        <div class="catalog-grid">
          ${state.services.map((service) => `<article class="card catalog-card">
            <div>
              <div class="row-title"><h3>${escape(service.name)}</h3><span class="badge normal">${escape(service.id)}</span></div>
              <p class="help tabular" style="margin-top:4px">Giá hiện tại: <strong>${money(service.rate)}</strong></p>
            </div>
            <form class="catalog-form" data-form="update-service-rate" data-id="${escape(service.id)}">
              <label>Đơn giá mới (VND)
                <input name="rate" type="number" min="10000" step="5000" value="${service.rate}" required>
              </label>
              <button class="button secondary">Cập nhật</button>
              <div class="form-error" data-form-error role="alert" hidden style="grid-column:1 / -1"></div>
            </form>
          </article>`).join('')}
        </div>
      </section>`;
  }

  /* ================= AI OPS DRAWER (UC14) ================= */
  function aiTurnMarkup(turn) {
    const res = turn.response;
    const isDenied = !res.allowed;
    return `<div class="ai-turn">
      <div class="ai-prompt-bubble">${escape(turn.prompt)}</div>
      <article class="ai-response-card ${isDenied ? 'is-denied' : ''}">
        <div class="ai-response-head">
          <strong>${escape(res.title)}</strong>
          <span class="badge ${isDenied ? 'denied' : 'allowed'}">${isDenied ? 'DENIED · RBAC' : 'ALLOWED'}</span>
        </div>
        <p class="ai-answer">${escape(res.answer)}</p>
        ${res.highlights?.length ? `<div class="ai-highlights">
          ${res.highlights.map((h) => `<div class="ai-highlight"><span>${escape(h.label)}</span><strong>${escape(h.value)}</strong></div>`).join('')}
        </div>` : ''}
        ${res.toolCalls?.length ? `<div class="ai-traces" aria-label="Tool Call và RBAC Trace">
          ${res.toolCalls.map((tc) => `<span class="trace-pill ${tc.status === 'DENIED' ? 'denied' : 'ok'}">${escape(tc.tool)} · ${escape(tc.status)}</span>`).join('')}
        </div>` : ''}
        ${res.actions?.length ? `<div class="actions">
          ${res.actions.map((act, idx) => `<button class="button secondary compact" type="button"
            data-action="ai-cta" data-turn="${turn.id}" data-idx="${idx}">${escape(act.label)} ${icon('arrow')}</button>`).join('')}
        </div>` : ''}
        <p class="ai-hitl-note">${escape(res.humanInTheLoopNote || 'Trợ lý AI chỉ hỗ trợ tra cứu và đề xuất; mọi thao tác ghi dữ liệu đều do nhân viên xác nhận.')}</p>
      </article>
    </div>`;
  }

  function aiDrawerHtml() {
    if (!role || !aiOpen) return '';
    const prompts = H.agentQuickPrompts ? H.agentQuickPrompts(role) : [];
    return `<div class="ai-backdrop" data-action="close-ai"></div>
      <aside id="ai-drawer" class="ai-drawer" role="dialog" aria-modal="true" aria-labelledby="ai-drawer-title">
        <header class="ai-drawer-head">
          <div>
            <span class="eyebrow" style="color:#E8C38A">Offline Tool-Calling · UC14</span>
            <h2 id="ai-drawer-title">Trợ lý AI Điều phối</h2>
            <p class="ai-drawer-scope">${escape(aiRoleScope[role] || '')}</p>
          </div>
          <button class="ai-close-btn" type="button" data-action="close-ai" aria-label="Đóng Trợ lý AI">${icon('close')}</button>
        </header>
        <div class="ai-drawer-body" id="ai-drawer-body">
          <div class="stack" style="gap:8px">
            <span class="help">Gợi ý nhanh theo vai trò <strong>${escape(H.roles[role])}</strong>:</span>
            <div class="ai-chips">
              ${prompts.map((p) => `<button class="ai-chip" type="button" data-action="ai-chip" data-prompt="${escape(p)}">${escape(p)}</button>`).join('')}
            </div>
          </div>
          ${aiHistory.length ? aiHistory.map(aiTurnMarkup).join('')
            : `<div class="empty"><p>Chọn một gợi ý phía trên hoặc nhập yêu cầu điều phối bằng tiếng Việt.</p></div>`}
        </div>
        <footer class="ai-drawer-foot">
          <form class="ai-ask-form" data-form="ai-ask">
            <input name="prompt" type="text" placeholder="Hỏi phòng trống, hóa đơn KS-1002, phòng cần dọn..." required autocomplete="off">
            <button class="button brass" aria-label="Gửi yêu cầu">${icon('send')}Gửi</button>
          </form>
        </footer>
      </aside>`;
  }

  function runAgentPrompt(promptText) {
    const clean = String(promptText || '').trim();
    if (!clean || !H.askAgent) return;
    const response = H.askAgent(state, role, clean, today());
    aiHistory.push({ id: aiHistory.length + 1, prompt: clean, response });
    save('localStorage', stateKey, state);
    const body = app.querySelector('#ai-drawer-body');
    if (body) {
      const prompts = H.agentQuickPrompts ? H.agentQuickPrompts(role) : [];
      body.innerHTML = `<div class="stack" style="gap:8px">
        <span class="help">Gợi ý nhanh theo vai trò <strong>${escape(H.roles[role])}</strong>:</span>
        <div class="ai-chips">
          ${prompts.map((p) => `<button class="ai-chip" type="button" data-action="ai-chip" data-prompt="${escape(p)}">${escape(p)}</button>`).join('')}
        </div>
      </div>${aiHistory.map(aiTurnMarkup).join('')}`;
      body.scrollTop = aiHistory.length > 1 ? body.scrollHeight : 0;
    } else {
      render();
    }
  }

  /* ================= RENDER SHELL ================= */
  const views = { dashboard, bookings, booking, new: newBooking, rooms, reports, catalog };
  const showFlash = () => (flash ? `<div class="flash${flash.error ? ' error' : ''}"
    role="${flash.error ? 'alert' : 'status'}" tabindex="-1">${icon(flash.error ? 'close' : 'check')}${escape(flash.message)}</div>` : '');

  function render({ focus, top = false } = {}) {
    if (!Object.hasOwn(H.roles, role)) {
      app.innerHTML = login();
    } else {
      const route = currentRoute();
      const day = today();
      const staff = staffOf(role);
      const permitted = Object.hasOwn(views, route.page) && can(route.page);
      const nav = navItems.filter(([key]) => can(key)).map(([key, name, symbol]) => {
        const active = key === route.page || (key === 'bookings' && ['new', 'booking'].includes(route.page));
        return `<a href="#${key}"${active ? ' aria-current="page"' : ''}>${icon(symbol)}<span>${name}</span></a>`;
      }).join('');

      app.innerHTML = `<div class="layout">
        <aside class="sidebar">
          <a href="#dashboard" class="brand" aria-label="Lưu trú, tổng quan">${brand()}</a>
          <nav aria-label="Điều hướng chính">${nav}</nav>
          <div class="ai-sidebar-box">
            <p>Tra cứu &amp; điều phối ca trực với kiểm soát RBAC nội bộ.</p>
            <button class="ai-trigger-btn" type="button" data-action="toggle-ai">${icon('sparkles')}Trợ lý AI</button>
          </div>
          <div class="account">
            <span class="account-icon">${icon(roleDetails[role][0])}</span>
            <div>
              <strong>${escape(staff.fullName)}</strong>
              <span class="account-role-meta">${escape(H.roles[role])} · @${escape(staff.username)}</span>
              <button class="text-button" type="button" data-action="logout">Đổi ca trực ${icon('switch')}</button>
            </div>
          </div>
        </aside>
        <main class="main" id="main-content" tabindex="-1">
          <div class="masthead">
            <div class="masthead-left">
              <span class="demo-label"><span></span>Dữ liệu mẫu Offline</span>
              <span class="policy-pill">${icon('clock')} Phiên tự khóa sau 30 phút</span>
            </div>
            <div class="masthead-right">
              <time datetime="${day}">${icon('calendar')}${longDate.format(asDate(day))}</time>
              <button class="ai-masthead-btn" type="button" data-action="toggle-ai">${icon('sparkles')}Trợ lý AI Điều phối</button>
            </div>
          </div>
          ${showFlash()}
          ${persistent ? '' : '<p class="flash">Trình duyệt đang lưu thay đổi trong phiên mở trang này.</p>'}
          ${permitted ? views[route.page](route.id, route.params)
            : pageHeading('Trang không khả dụng', 'Vai trò hiện tại có thể sử dụng các mục trong menu.', buttonLink('dashboard', 'Về tổng quan'))}
        </main>
      </div>${aiDrawerHtml()}`;
    }
    const h1 = app.querySelector('h1');
    if (h1) document.title = `${h1.textContent} | Lưu trú`;
    flash = undefined;
    if (top) window.scrollTo(0, 0);
    if (focus) app.querySelector(focus)?.focus({ preventScroll: top });
  }

  function refreshBookings(form) {
    const data = new FormData(form);
    bookingFilter = { query: data.get('query'), status: data.get('status') };
    const rows = bookingRows();
    app.querySelector('#booking-count').textContent = `${rows.length} phiếu`;
    app.querySelector('#booking-results').innerHTML = bookingTable(rows);
    form.querySelector('[data-action="clear-bookings"]').disabled = !bookingFilter.query && !bookingFilter.status;
  }

  function done(message) {
    save('localStorage', stateKey, state);
    flash = { message };
  }

  function formError(form, error) {
    const target = form.querySelector('[data-form-error]');
    if (!target) {
      flash = { error: true, message: error.message };
      render({ focus: '.flash' });
      return;
    }
    target.textContent = error.message;
    target.hidden = false;
    target.tabIndex = -1;
    target.focus();
  }

  function exportReportCsv() {
    const day = today();
    const range = reportRange ?? { from: `${day.slice(0, 7)}-01`, to: day };
    const rep = H.report(state, role, range.from, range.to);
    const lines = [['PhieuThu', 'NgayThu', 'MaDatPhong', 'Phong', 'PhuongThuc', 'SoTien']];
    for (const p of rep.payments) {
      const stay = state.stays.find((s) => s.id === p.stayId);
      lines.push([paymentCode(p.id), p.paidOn, bookingCode(stay.bookingId), stay.roomId, H.methods[p.method], p.amount]);
    }
    const csv = '\uFEFF' + lines.map((row) => row.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bao-cao-${range.from}-${range.to}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const handlers = {
    login(data) {
      role = data.get('role');
      lastActivityAt = Date.now();
      aiHistory = [];
      aiOpen = false;
      save('sessionStorage', roleKey, role);
      go('dashboard');
    },
    search(data) {
      if (!can('new')) throw new Error('Vai trò hiện tại không được tra phòng để đặt.');
      const query = { from: data.get('from'), to: data.get('to'), guests: Number(data.get('guests')), typeId: data.get('type') };
      searchResult = { query, rooms: H.search(state, query) };
      render({ focus: '#room-results-title' });
    },
    reserve(data) {
      if (!searchResult) throw new Error('Tra phòng trước khi xác nhận đặt.');
      const reservation = H.reserve(state, role, {
        ...searchResult.query, name: data.get('name'), phone: data.get('phone'), roomIds: data.getAll('room'),
      });
      searchResult = undefined;
      done(`Đã tạo phiếu ${bookingCode(reservation.id)}.`);
      go(`booking/${reservation.id}`);
    },
    service(data, id) {
      H.addService(state, role, id, data.get('service'), Number(data.get('quantity')));
      done('Đã ghi dịch vụ vào lượt phòng.');
      render({ focus: '.flash' });
    },
    checkout(data, id) {
      const payment = H.checkOut(state, role, id, data.get('method'), Number(data.get('amount')));
      done(`Đã trả phòng và ghi phiếu ${paymentCode(payment.id)}. Phòng chuyển sang Cần dọn.`);
      render({ focus: '.flash' });
    },
    report(data) {
      const range = { from: data.get('from'), to: data.get('to') };
      H.report(state, role, range.from, range.to);
      reportRange = range;
      render({ focus: '#report-results' });
    },
    'update-room-rate'(data, _, form) {
      const typeId = form.dataset.id;
      const newRate = Number(data.get('rate'));
      H.updateRoomTypeRate(state, role, typeId, newRate, today());
      done(`Đã cập nhật đơn giá hạng phòng ${typeId} thành ${money(newRate)}/đêm (áp dụng cho đặt mới).`);
      render({ focus: '.flash' });
    },
    'update-service-rate'(data, _, form) {
      const serviceId = form.dataset.id;
      const newRate = Number(data.get('rate'));
      H.updateServicePrice(state, role, serviceId, newRate, today());
      done(`Đã cập nhật đơn giá dịch vụ ${serviceId} thành ${money(newRate)} (áp dụng cho lượt mới).`);
      render({ focus: '.flash' });
    },
    'ai-ask'(data, _, form) {
      const prompt = data.get('prompt');
      if (form.elements?.prompt) form.elements.prompt.value = '';
      runAgentPrompt(prompt);
    },
  };

  app.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!touchSession()) return;
    const form = event.target;
    if (form.dataset.form === 'booking-filter') {
      refreshBookings(form);
      return;
    }
    try {
      handlers[form.dataset.form](new FormData(form), Number(form.dataset.id), form);
    } catch (error) {
      formError(form, error);
    }
  });

  app.addEventListener('input', ({ target }) => {
    if (target.form?.dataset.form === 'booking-filter' && target.name === 'query') refreshBookings(target.form);
  });

  app.addEventListener('change', (event) => {
    const { target } = event;
    const form = target.form;
    if (form?.dataset.form === 'booking-filter' && target.name === 'status') refreshBookings(form);
    if (form?.dataset.form === 'search') {
      form.querySelector('[data-form-error]').hidden = true;
      if (target.name === 'from' && target.value >= today()) {
        const end = form.elements.to;
        end.min = H.plusDays(target.value, 1);
        if (end.value < end.min) end.value = end.min;
      }
      if (searchResult) {
        searchResult = undefined;
        document.getElementById('room-results')?.remove();
      }
    }
    if (target.name === 'room' && searchResult) {
      const rates = Array.from(app.querySelectorAll('input[name=room]:checked'), (input) => Number(input.dataset.rate));
      const total = rates.reduce((sum, rate) => sum + rate, 0) * H.nights(searchResult.query.from, searchResult.query.to);
      const summary = document.getElementById('booking-total');
      summary.querySelector('span').textContent = rates.length ? `Tiền phòng dự kiến cho ${rates.length} phòng` : 'Chưa chọn phòng';
      summary.querySelector('strong').textContent = money(total);
    }
  });

  const actions = {
    'check-in'(id) {
      H.checkIn(state, role, Number(id));
      return 'Đã nhận phòng.';
    },
    cancel(id) {
      H.cancel(state, role, Number(id));
      return 'Đã hủy lượt phòng.';
    },
    ready(id) {
      H.ready(state, role, id);
      return `Đã bàn giao phòng ${id}.`;
    },
    maintenance(id) {
      H.maintenance(state, role, id, true);
      return `Đã chuyển phòng ${id} sang Bảo trì.`;
    },
    'end-maintenance'(id) {
      H.maintenance(state, role, id, false);
      return `Đã kết thúc bảo trì phòng ${id}. Phòng cần được dọn.`;
    },
  };

  function confirmAction(title, description, label) {
    confirmDialog.querySelector('#confirm-title').textContent = title;
    confirmDialog.querySelector('#confirm-description').textContent = description;
    confirmDialog.querySelector('#confirm-action').textContent = label;
    confirmDialog.returnValue = '';
    return new Promise((resolve) => {
      confirmDialog.addEventListener('close', () => resolve(confirmDialog.returnValue === 'confirm'), { once: true });
      confirmDialog.showModal();
    });
  }

  app.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    if (!touchSession()) return;
    const { action, id } = button.dataset;

    if (action === 'toggle-ai') {
      aiOpen = !aiOpen;
      render({ focus: aiOpen ? '#ai-drawer input[name="prompt"]' : undefined });
      return;
    }
    if (action === 'close-ai') {
      aiOpen = false;
      render();
      return;
    }
    if (action === 'ai-chip') {
      runAgentPrompt(button.dataset.prompt);
      return;
    }
    if (action === 'ai-cta') {
      const turn = aiHistory.find((t) => t.id === Number(button.dataset.turn));
      const act = turn?.response?.actions?.[Number(button.dataset.idx)];
      if (!act) return;
      aiOpen = false;
      if (act.prefill) {
        const pf = act.prefill;
        const p = new URLSearchParams();
        if (pf.from) p.set('from', pf.from);
        if (pf.to) p.set('to', pf.to);
        if (pf.guests) p.set('guests', String(pf.guests));
        if (pf.typeId) p.set('type', pf.typeId);
        if (pf.roomIds?.length) p.set('room', pf.roomIds[0]);
        searchResult = undefined;
        go(`new?${p.toString()}`);
      } else {
        go(String(act.route || 'dashboard').replace(/^#/, ''));
      }
      return;
    }
    if (action === 'open-receipt') {
      renderReceiptModal(id);
      return;
    }
    if (action === 'fill-checkout') {
      const form = button.closest('form');
      if (form?.elements?.amount) {
        form.elements.amount.value = button.dataset.amount;
        form.elements.amount.focus();
      }
      return;
    }
    if (action === 'report-preset') {
      const day = today();
      const preset = button.dataset.preset;
      if (preset === 'today') reportRange = { from: day, to: day };
      else if (preset === 'week') reportRange = { from: H.plusDays(day, -6), to: day };
      else reportRange = { from: `${day.slice(0, 7)}-01`, to: day };
      render({ focus: '#report-results' });
      return;
    }
    if (action === 'export-csv') {
      exportReportCsv();
      return;
    }
    if (action === 'agenda') {
      agendaFilter = id;
      render({ focus: `[data-action="agenda"][data-id="${id}"]` });
      return;
    }
    if (action === 'clear-bookings') {
      const form = button.form;
      form.elements.query.value = '';
      form.elements.status.value = '';
      refreshBookings(form);
      form.elements.query.focus();
      return;
    }
    if (action === 'reset') {
      if (!await confirmAction('Đặt lại dữ liệu mẫu?', 'Các thay đổi lưu trên trình duyệt này sẽ bị xóa.',
        'Đặt lại dữ liệu') || !button.isConnected) return;
      state = ensureStateShape(H.seed());
      aiHistory = [];
      done('Đã đặt lại dữ liệu mẫu.');
      render({ focus: '.flash' });
      return;
    }
    if (action === 'logout') {
      role = '';
      searchResult = undefined;
      bookingFilter = { query: '', status: '' };
      reportRange = undefined;
      agendaFilter = 'all';
      aiOpen = false;
      aiHistory = [];
      save('sessionStorage', roleKey, role);
      render({ focus: '#login-title', top: true });
      return;
    }
    if (action === 'cancel' && (!await confirmAction('Hủy lượt phòng?',
      'Phòng sẽ được giải phóng trong kỳ đã đặt.', 'Hủy lượt phòng') || !button.isConnected)) return;
    try {
      const message = actions[action](id);
      if (!message) return;
      done(message);
    } catch (error) {
      flash = { error: true, message: error.message };
    }
    render({ focus: '.flash' });
  });

  receiptDialog?.addEventListener?.('click', (event) => {
    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'close-receipt') receiptDialog.close?.();
    if (btn.dataset.action === 'print-receipt') window.print?.();
  });

  document.addEventListener?.('keydown', (event) => {
    if (event.key === 'Escape' && aiOpen) {
      aiOpen = false;
      render();
    }
  });

  document.querySelector('.skip-link').addEventListener('click', (event) => {
    event.preventDefault();
    app.querySelector('main')?.focus();
  });
  window.addEventListener('hashchange', () => render({ focus: flash ? '.flash' : 'h1', top: true }));
  render();
})();
