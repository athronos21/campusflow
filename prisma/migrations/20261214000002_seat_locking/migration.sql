-- Seat uniqueness moved from a unique index to per-trip row locking.
--
-- The previous `@@unique([tripId, seatNumber, status])` could not represent
-- "one active reservation per seat": it allowed the same seat to exist in two
-- different statuses (e.g. reserved + confirmed) and it made a second
-- cancellation of a re-booked seat fail with a unique violation (two rows with
-- status 'cancelled'). TransportService now locks the trip row inside the
-- booking transaction, which serializes the occupancy check and the insert.

-- DropIndex
DROP INDEX IF EXISTS "ticket_reservations_trip_id_seat_number_status_key";

-- CreateIndex
CREATE INDEX IF NOT EXISTS "idx_reservations_trip_seat" ON "ticket_reservations"("trip_id", "seat_number");