"""Run with Python 3 and SQLite 3.37+ from any directory."""
import sqlite3
import unittest
from pathlib import Path


class HotelSchemaTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        schema = Path(__file__).resolve().parents[1] / "database" / "schema.sql"
        self.db.executescript(schema.read_text(encoding="utf-8"))
        self.db.executescript("""
            INSERT INTO users VALUES (1,'desk','test','Le Tan','DESK',1);
            INSERT INTO users VALUES (2,'house','test','Buong Phong','HOUSE',1);
            INSERT INTO users VALUES (3,'manager','test','Quan Ly','MANAGER',1);
            INSERT INTO guests VALUES (1,'Le An','0900000001');
            INSERT INTO guests VALUES (2,'Tran Mai','0900000002');
            INSERT INTO room_types VALUES (1,'DLX','Deluxe',2,950000);
            INSERT INTO room_types VALUES (2,'STD','Standard',2,650000);
            INSERT INTO rooms VALUES (1,'201',1,'READY');
            INSERT INTO services VALUES (1,'LD','Laundry',85000);
            INSERT INTO reservations VALUES (1,1,1,'2026-12-08 09:00:00');
            INSERT INTO room_stays VALUES
                (1,1,1,'2026-12-08','2026-12-09',2,950000,'BOOKED',NULL,NULL);
            UPDATE room_stays SET status='IN_HOUSE', checked_in_at='2026-12-08 14:00:00' WHERE id=1;
            INSERT INTO service_usages VALUES (1,1,1,1,1,85000,'2026-12-08 17:00:00');
        """)

    def pay(self, amount):
        self.db.execute(
            "INSERT INTO payments VALUES (1,1,1,'TRANSFER',?,'2026-12-09 10:00:00')",
            (amount,),
        )

    def snapshot(self):
        return self.db.execute("""
            SELECT status, condition, (SELECT count(*) FROM payments)
            FROM room_stays JOIN rooms ON rooms.id = room_stays.room_id
            WHERE room_stays.id = 1
        """).fetchone()

    def test_01_incomplete_checkout_rolls_back_at_commit(self):
        with self.assertRaises(sqlite3.IntegrityError), self.db:
            self.pay(1035000)
        self.assertEqual(self.snapshot(), ('IN_HOUSE', 'READY', 0))

    def test_02_amount_and_atomic_turnover(self):
        with self.assertRaises(sqlite3.IntegrityError), self.db:
            self.pay(950000)
        self.assertEqual(self.snapshot(), ('IN_HOUSE', 'READY', 0))
        with self.db:
            self.pay(1035000)
            self.db.execute(
                "UPDATE room_stays SET status='COMPLETED',checked_out_at='2026-12-09 10:00:00' WHERE id=1"
            )
        self.assertEqual(self.snapshot(), ('COMPLETED', 'DIRTY', 1))
        self.assertEqual(self.db.execute("PRAGMA foreign_key_check").fetchall(), [])

    def test_03_overlapping_stay_rejected_and_adjacent_accepted(self):
        self.db.execute("INSERT INTO reservations VALUES (2,2,1,'2026-12-08 10:00:00')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO room_stays VALUES (2,2,1,'2026-12-08','2026-12-10',2,950000,'BOOKED',NULL,NULL)"
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO room_stays VALUES (3,2,1,'2026-12-10','2026-12-10',2,950000,'BOOKED',NULL,NULL)"
            )
        # Adjacent half-open [2026-12-08, 2026-12-09) + [2026-12-09, 2026-12-11) must be accepted
        self.db.execute(
            "INSERT INTO room_stays VALUES (2,2,1,'2026-12-09','2026-12-11',2,950000,'BOOKED',NULL,NULL)"
        )
        row = self.db.execute("SELECT status, arrival_date, departure_date FROM room_stays WHERE id=2").fetchone()
        self.assertEqual(row, ('BOOKED', '2026-12-09', '2026-12-11'))

    def test_04_maintenance_and_over_capacity_booking_rejected(self):
        self.db.execute("INSERT INTO rooms VALUES (2,'203',1,'MAINTENANCE')")
        self.db.execute("INSERT INTO rooms VALUES (3,'102',2,'READY')")
        self.db.execute("INSERT INTO reservations VALUES (2,2,1,'2026-12-09 08:00:00')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO room_stays VALUES (2,2,2,'2026-12-09','2026-12-10',2,950000,'BOOKED',NULL,NULL)"
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO room_stays VALUES (3,2,3,'2026-12-09','2026-12-10',3,650000,'BOOKED',NULL,NULL)"
            )

    def test_05_invalid_state_transition_and_checkin_dirty_rejected(self):
        self.db.execute("INSERT INTO rooms VALUES (2,'103',2,'DIRTY')")
        self.db.execute("INSERT INTO reservations VALUES (2,2,1,'2026-12-09 08:00:00')")
        self.db.execute(
            "INSERT INTO room_stays VALUES (2,2,2,'2026-12-09','2026-12-11',2,650000,'BOOKED',NULL,NULL)"
        )
        # Cannot jump BOOKED -> COMPLETED directly
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "UPDATE room_stays SET status='COMPLETED', checked_in_at='2026-12-09 14:00:00', checked_out_at='2026-12-09 15:00:00' WHERE id=2"
            )
        # Cannot check in on DIRTY room
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "UPDATE room_stays SET status='IN_HOUSE', checked_in_at='2026-12-09 14:00:00' WHERE id=2"
            )
        # Clean room -> READY, check-in succeeds, then reverse IN_HOUSE -> BOOKED fails
        self.db.execute("UPDATE rooms SET condition='READY' WHERE id=2")
        self.db.execute(
            "UPDATE room_stays SET status='IN_HOUSE', checked_in_at='2026-12-09 14:00:00' WHERE id=2"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "UPDATE room_stays SET status='BOOKED', checked_in_at=NULL WHERE id=2"
            )

    def test_06_service_usages_and_payments_immutability_triggers(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE service_usages SET quantity=2 WHERE id=1")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("DELETE FROM service_usages WHERE id=1")
        with self.db:
            self.pay(1035000)
            self.db.execute(
                "UPDATE room_stays SET status='COMPLETED',checked_out_at='2026-12-09 10:00:00' WHERE id=1"
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE payments SET method='CASH' WHERE id=1")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("DELETE FROM payments WHERE id=1")

    def test_07_guard_room_condition_blocks_maintenance_when_active_stay_exists(self):
        # Room 1 has IN_HOUSE stay
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE rooms SET condition='MAINTENANCE' WHERE id=1")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE rooms SET condition='DIRTY' WHERE id=1")
        # Room 2 has BOOKED stay
        self.db.execute("INSERT INTO rooms VALUES (2,'102',2,'READY')")
        self.db.execute("INSERT INTO reservations VALUES (2,2,1,'2026-12-09 08:00:00')")
        self.db.execute(
            "INSERT INTO room_stays VALUES (2,2,2,'2026-12-10','2026-12-11',2,650000,'BOOKED',NULL,NULL)"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE rooms SET condition='MAINTENANCE' WHERE id=2")
        # Room 3 in MAINTENANCE cannot skip DIRTY to READY
        self.db.execute("INSERT INTO rooms VALUES (3,'203',1,'MAINTENANCE')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE rooms SET condition='READY' WHERE id=3")
        self.db.execute("UPDATE rooms SET condition='DIRTY' WHERE id=3")
        self.db.execute("UPDATE rooms SET condition='READY' WHERE id=3")
        self.assertEqual(self.db.execute("SELECT condition FROM rooms WHERE id=3").fetchone(), ('READY',))

    def test_08_ai_action_logs_validation_and_immutability(self):
        self.db.execute("""
            INSERT INTO ai_action_logs VALUES
            (1, 1, 'DESK', 'Tim phong trong 2 khach hom nay', 'SEARCH_ROOMS', 'search', 'ALLOWED', '2026-12-09 09:00:00'),
            (2, 2, 'HOUSE', 'Xem doanh thu hom nay', 'REVENUE_INSIGHT', 'rbac_guard', 'DENIED', '2026-12-09 09:05:00'),
            (3, 3, 'MANAGER', 'Bao cao doanh thu thang', 'REVENUE_INSIGHT', 'report', 'CONFIRMED', '2026-12-09 09:10:00')
        """)
        self.assertEqual(self.db.execute("SELECT count(*) FROM ai_action_logs").fetchone()[0], 3)

        # Reject invalid decision_status, blank prompt, invalid role, invalid timestamp
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO ai_action_logs VALUES (4,1,'DESK','Test','SEARCH_ROOMS','search','PENDING','2026-12-09 09:15:00')"
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO ai_action_logs VALUES (5,1,'DESK','   ','SEARCH_ROOMS','search','ALLOWED','2026-12-09 09:15:00')"
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO ai_action_logs VALUES (6,1,'GUEST','Test','SEARCH_ROOMS','search','ALLOWED','2026-12-09 09:15:00')"
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO ai_action_logs VALUES (7,1,'DESK','Test','SEARCH_ROOMS','search','ALLOWED','not-a-date')"
            )

        # Immutability triggers
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE ai_action_logs SET decision_status='ALLOWED' WHERE id=2")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("DELETE FROM ai_action_logs WHERE id=1")


if __name__ == "__main__":
    unittest.main()
