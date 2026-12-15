PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

BEGIN;

CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('DESK', 'HOUSE', 'MANAGER')),
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))
) STRICT;

CREATE TABLE room_types (
    id INTEGER PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    capacity INTEGER NOT NULL CHECK (capacity > 0),
    nightly_rate INTEGER NOT NULL CHECK (nightly_rate > 0)
) STRICT;

CREATE TABLE rooms (
    id INTEGER PRIMARY KEY,
    room_number TEXT NOT NULL UNIQUE,
    room_type_id INTEGER NOT NULL REFERENCES room_types(id),
    condition TEXT NOT NULL DEFAULT 'READY' CHECK (condition IN ('READY', 'DIRTY', 'MAINTENANCE'))
) STRICT;

CREATE TABLE guests (
    id INTEGER PRIMARY KEY,
    full_name TEXT NOT NULL CHECK (length(trim(full_name)) BETWEEN 2 AND 100),
    phone TEXT NOT NULL UNIQUE
) STRICT;

CREATE TABLE reservations (
    id INTEGER PRIMARY KEY,
    guest_id INTEGER NOT NULL REFERENCES guests(id),
    created_by INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL
) STRICT;

CREATE TABLE room_stays (
    id INTEGER PRIMARY KEY,
    reservation_id INTEGER NOT NULL REFERENCES reservations(id),
    room_id INTEGER NOT NULL REFERENCES rooms(id),
    arrival_date TEXT NOT NULL CHECK (date(arrival_date, '+0 days') IS arrival_date),
    departure_date TEXT NOT NULL CHECK (date(departure_date, '+0 days') IS departure_date AND departure_date > arrival_date),
    guest_count INTEGER NOT NULL CHECK (guest_count > 0),
    nightly_rate INTEGER NOT NULL CHECK (nightly_rate > 0),
    status TEXT NOT NULL DEFAULT 'BOOKED' CHECK (status IN ('BOOKED', 'IN_HOUSE', 'COMPLETED', 'CANCELLED')),
    checked_in_at TEXT,
    checked_out_at TEXT,
    UNIQUE (reservation_id, room_id),
    UNIQUE (id, checked_out_at),
    CHECK (
        (status IN ('BOOKED', 'CANCELLED') AND checked_in_at IS NULL AND checked_out_at IS NULL)
        OR (status = 'IN_HOUSE' AND checked_in_at IS NOT NULL AND checked_out_at IS NULL)
        OR (status = 'COMPLETED' AND checked_in_at IS NOT NULL AND checked_out_at IS NOT NULL)
    ),
    CHECK (checked_in_at IS NULL OR (
        datetime(checked_in_at, '+0 seconds') IS checked_in_at
        AND substr(checked_in_at, 1, 10) >= arrival_date
        AND substr(checked_in_at, 1, 10) < departure_date
    )),
    CHECK (checked_out_at IS NULL OR (
        datetime(checked_out_at, '+0 seconds') IS checked_out_at AND checked_out_at >= checked_in_at
    ))
) STRICT;

CREATE TABLE services (
    id INTEGER PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    unit_price INTEGER NOT NULL CHECK (unit_price > 0)
) STRICT;

CREATE TABLE service_usages (
    id INTEGER PRIMARY KEY,
    room_stay_id INTEGER NOT NULL REFERENCES room_stays(id),
    service_id INTEGER NOT NULL REFERENCES services(id),
    recorded_by INTEGER NOT NULL REFERENCES users(id),
    quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 999),
    unit_price INTEGER NOT NULL CHECK (unit_price > 0),
    used_at TEXT NOT NULL
) STRICT;

CREATE TABLE payments (
    id INTEGER PRIMARY KEY,
    room_stay_id INTEGER NOT NULL UNIQUE REFERENCES room_stays(id),
    received_by INTEGER NOT NULL REFERENCES users(id),
    method TEXT NOT NULL CHECK (method IN ('CASH', 'TRANSFER')),
    amount INTEGER NOT NULL CHECK (amount > 0),
    paid_at TEXT NOT NULL CHECK (datetime(paid_at, '+0 seconds') IS paid_at),
    FOREIGN KEY (room_stay_id, paid_at) REFERENCES room_stays(id, checked_out_at)
        DEFERRABLE INITIALLY DEFERRED
) STRICT;

CREATE INDEX idx_rooms_type ON rooms(room_type_id);
CREATE INDEX idx_reservations_guest ON reservations(guest_id, created_at);
CREATE INDEX idx_stays_room_dates
    ON room_stays(room_id, arrival_date, departure_date) WHERE status IN ('BOOKED', 'IN_HOUSE');
CREATE UNIQUE INDEX idx_one_in_house_per_room ON room_stays(room_id) WHERE status = 'IN_HOUSE';
CREATE INDEX idx_stays_checkout ON room_stays(checked_out_at) WHERE status = 'COMPLETED';
CREATE INDEX idx_usages_stay ON service_usages(room_stay_id);
CREATE INDEX idx_payments_paid_date ON payments(paid_at);

CREATE VIEW stay_balance AS
SELECT s.id AS room_stay_id,
       CAST(julianday(s.departure_date) - julianday(s.arrival_date) AS INTEGER) * s.nightly_rate AS room_amount,
       COALESCE(SUM(u.quantity * u.unit_price), 0) AS service_amount
FROM room_stays AS s
LEFT JOIN service_usages AS u ON u.room_stay_id = s.id
GROUP BY s.id;

CREATE TRIGGER stay_validate_insert
BEFORE INSERT ON room_stays
BEGIN
    SELECT CASE WHEN NEW.status <> 'BOOKED' THEN RAISE(ABORT, 'stay must start BOOKED') END;
    SELECT CASE WHEN EXISTS (
        SELECT 1 FROM rooms AS r JOIN room_types AS t ON t.id = r.room_type_id
        WHERE r.id = NEW.room_id
          AND (r.condition = 'MAINTENANCE' OR NEW.guest_count > t.capacity)
    ) THEN RAISE(ABORT, 'room is unavailable or over capacity') END;
    SELECT CASE WHEN EXISTS (
        SELECT 1 FROM room_stays AS s
        WHERE s.room_id = NEW.room_id AND s.status IN ('BOOKED', 'IN_HOUSE')
          AND NEW.arrival_date < s.departure_date AND s.arrival_date < NEW.departure_date
    ) THEN RAISE(ABORT, 'overlapping room stay') END;
END;

CREATE TRIGGER stay_validate_update
BEFORE UPDATE ON room_stays
BEGIN
    SELECT CASE WHEN NEW.id <> OLD.id OR NEW.reservation_id <> OLD.reservation_id
          OR NEW.room_id <> OLD.room_id OR NEW.arrival_date <> OLD.arrival_date
          OR NEW.departure_date <> OLD.departure_date OR NEW.guest_count <> OLD.guest_count
          OR NEW.nightly_rate <> OLD.nightly_rate
        THEN RAISE(ABORT, 'room stay terms are immutable') END;
    SELECT CASE WHEN NOT (
        (OLD.status = 'BOOKED' AND NEW.status IN ('CANCELLED', 'IN_HOUSE'))
        OR (OLD.status = 'IN_HOUSE' AND NEW.status = 'COMPLETED' AND NEW.checked_in_at IS OLD.checked_in_at)
    ) THEN RAISE(ABORT, 'invalid room stay transition') END;
    SELECT CASE WHEN NEW.status = 'IN_HOUSE' AND NOT EXISTS (
        SELECT 1 FROM rooms WHERE id = NEW.room_id AND condition = 'READY'
    ) THEN RAISE(ABORT, 'room is not ready') END;
    SELECT CASE WHEN NEW.status = 'COMPLETED' AND NOT EXISTS (
        SELECT 1 FROM payments WHERE room_stay_id = NEW.id AND paid_at = NEW.checked_out_at
    ) THEN RAISE(ABORT, 'checkout requires matching confirmed payment') END;
END;

CREATE TRIGGER stay_checkout_room_dirty
AFTER UPDATE ON room_stays
WHEN NEW.status = 'COMPLETED'
BEGIN
    UPDATE rooms SET condition = 'DIRTY' WHERE id = NEW.room_id;
END;

CREATE TRIGGER guard_room_condition
BEFORE UPDATE OF condition ON rooms
WHEN NEW.condition <> OLD.condition
BEGIN
    SELECT CASE WHEN (
        NEW.condition = 'MAINTENANCE' AND EXISTS (
            SELECT 1 FROM room_stays
            WHERE room_id = NEW.id AND status IN ('BOOKED', 'IN_HOUSE')
        )
    ) OR (
        NEW.condition = 'DIRTY' AND EXISTS (
            SELECT 1 FROM room_stays WHERE room_id = NEW.id AND status = 'IN_HOUSE'
        )
    ) OR (
        OLD.condition = 'MAINTENANCE' AND NEW.condition <> 'DIRTY'
    ) THEN RAISE(ABORT, 'invalid room condition transition') END;
END;

CREATE TRIGGER usage_validate_insert
BEFORE INSERT ON service_usages
BEGIN
    SELECT CASE WHEN NOT EXISTS (
        SELECT 1 FROM room_stays WHERE id = NEW.room_stay_id AND status = 'IN_HOUSE'
    ) OR EXISTS (
        SELECT 1 FROM payments WHERE room_stay_id = NEW.room_stay_id
    ) THEN RAISE(ABORT, 'room stay is closed to services') END;
END;

CREATE TRIGGER usage_no_update BEFORE UPDATE ON service_usages
BEGIN
    SELECT RAISE(ABORT, 'recorded services are immutable');
END;

CREATE TRIGGER usage_no_delete BEFORE DELETE ON service_usages
BEGIN
    SELECT RAISE(ABORT, 'recorded services are immutable');
END;

CREATE TRIGGER payment_validate_insert
BEFORE INSERT ON payments
BEGIN
    SELECT CASE WHEN NOT EXISTS (
        SELECT 1 FROM room_stays WHERE id = NEW.room_stay_id AND status = 'IN_HOUSE'
          AND checked_in_at <= NEW.paid_at
    ) THEN RAISE(ABORT, 'payment requires an in-house stay') END;
    SELECT CASE WHEN NEW.amount <> (
        SELECT room_amount + service_amount FROM stay_balance WHERE room_stay_id = NEW.room_stay_id
    ) THEN RAISE(ABORT, 'payment amount must match the stay balance') END;
END;

CREATE TRIGGER payment_no_update BEFORE UPDATE ON payments
BEGIN
    SELECT RAISE(ABORT, 'confirmed payments are immutable');
END;

CREATE TRIGGER payment_no_delete BEFORE DELETE ON payments
BEGIN
    SELECT RAISE(ABORT, 'confirmed payments are immutable');
END;

CREATE TABLE ai_action_logs (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    role TEXT NOT NULL CHECK (role IN ('DESK', 'HOUSE', 'MANAGER')),
    prompt TEXT NOT NULL CHECK (length(trim(prompt)) > 0),
    intent TEXT NOT NULL,
    tool_used TEXT NOT NULL,
    decision_status TEXT NOT NULL CHECK (decision_status IN ('ALLOWED', 'DENIED', 'CONFIRMED')),
    created_at TEXT NOT NULL CHECK (datetime(created_at, '+0 seconds') IS created_at)
) STRICT;

CREATE INDEX idx_ai_logs_user_time ON ai_action_logs(user_id, created_at);

CREATE TRIGGER ai_log_no_update BEFORE UPDATE ON ai_action_logs
BEGIN
    SELECT RAISE(ABORT, 'ai action logs are immutable');
END;

CREATE TRIGGER ai_log_no_delete BEFORE DELETE ON ai_action_logs
BEGIN
    SELECT RAISE(ABORT, 'ai action logs are immutable');
END;

COMMIT;
