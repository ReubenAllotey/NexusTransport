-- PostgreSQL schema for the Campus / Nexus Transport booking project.
--
-- This schema is based on the current application flow:
-- 1. Admin creates buses for routes
-- 2. Passenger selects a route and bus
-- 3. Passenger enters personal and emergency-contact details
-- 4. Payment is initialized / charged / verified through Paystack
-- 5. Booking is confirmed, a seat number is assigned, and a receipt email is sent
--
-- The current code stores these records in memory. This schema is designed to
-- persist the same information in a relational database while keeping room for
-- reporting, retries, and future admin features.

BEGIN;

CREATE TABLE IF NOT EXISTS locations (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS routes (
  id BIGSERIAL PRIMARY KEY,
  departure_location_id BIGINT NOT NULL REFERENCES locations(id),
  destination_location_id BIGINT NOT NULL REFERENCES locations(id),
  code TEXT UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT routes_departure_destination_different
    CHECK (departure_location_id <> destination_location_id),
  CONSTRAINT routes_departure_destination_unique
    UNIQUE (departure_location_id, destination_location_id)
);

CREATE TABLE IF NOT EXISTS admin_users (
  id BIGSERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT 'Admin User',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  id BIGSERIAL PRIMARY KEY,
  admin_user_id BIGINT NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  session_token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS buses (
  id TEXT PRIMARY KEY,
  route_id BIGINT NOT NULL REFERENCES routes(id),
  name TEXT NOT NULL,
  bus_type TEXT NOT NULL,
  capacity INTEGER NOT NULL CHECK (capacity > 0),
  price_amount NUMERIC(10, 2) NOT NULL CHECK (price_amount >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'GHS',
  pickup_label TEXT NOT NULL,
  departure_time TEXT NOT NULL,
  departure_date DATE,
  service_note TEXT,
  duration_label TEXT,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'inactive', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS passengers (
  id BIGSERIAL PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  student_id TEXT,
  emergency_contact_name TEXT NOT NULL,
  emergency_contact_phone TEXT NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  bus_id TEXT NOT NULL REFERENCES buses(id),
  passenger_id BIGINT NOT NULL REFERENCES passengers(id),
  route_id BIGINT NOT NULL REFERENCES routes(id),
  booking_status TEXT NOT NULL DEFAULT 'awaiting_payment'
    CHECK (booking_status IN ('awaiting_payment', 'confirmed', 'cancelled', 'expired')),
  payment_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending', 'paid', 'failed', 'refunded')),
  seat_number INTEGER,
  amount NUMERIC(10, 2) NOT NULL CHECK (amount >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'GHS',
  payment_reference TEXT UNIQUE,
  payment_channel TEXT,
  payment_phone TEXT,
  payment_provider TEXT,
  paid_at TIMESTAMPTZ,
  receipt_email_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (receipt_email_status IN ('pending', 'sent', 'failed')),
  receipt_email_sent_at TIMESTAMPTZ,
  receipt_email_error TEXT,
  trip_departure_snapshot TEXT NOT NULL,
  trip_destination_snapshot TEXT NOT NULL,
  bus_name_snapshot TEXT NOT NULL,
  bus_departure_time_snapshot TEXT NOT NULL,
  bus_departure_date_snapshot TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  cancelled_at TIMESTAMPTZ,
  CONSTRAINT bookings_confirmed_seat_required
    CHECK (
      booking_status <> 'confirmed'
      OR seat_number IS NOT NULL
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS bookings_unique_bus_seat
  ON bookings (bus_id, seat_number)
  WHERE seat_number IS NOT NULL;

CREATE INDEX IF NOT EXISTS bookings_passenger_id_idx
  ON bookings (passenger_id);

CREATE INDEX IF NOT EXISTS bookings_bus_id_idx
  ON bookings (bus_id);

CREATE INDEX IF NOT EXISTS bookings_route_id_idx
  ON bookings (route_id);

CREATE INDEX IF NOT EXISTS bookings_created_at_idx
  ON bookings (created_at DESC);

CREATE TABLE IF NOT EXISTS payment_transactions (
  id BIGSERIAL PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'paystack',
  reference TEXT NOT NULL UNIQUE,
  access_code TEXT,
  authorization_url TEXT,
  channel TEXT,
  mobile_money_provider TEXT,
  mobile_money_phone TEXT,
  status TEXT NOT NULL
    CHECK (status IN ('initialized', 'pending', 'success', 'failed')),
  amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'GHS',
  gateway_response TEXT,
  provider_paid_at TIMESTAMPTZ,
  verified_at TIMESTAMPTZ,
  raw_payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS payment_transactions_booking_id_idx
  ON payment_transactions (booking_id);

CREATE INDEX IF NOT EXISTS payment_transactions_status_idx
  ON payment_transactions (status);

CREATE TABLE IF NOT EXISTS receipt_emails (
  id BIGSERIAL PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  recipient_email TEXT NOT NULL,
  sender_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  delivery_status TEXT NOT NULL
    CHECK (delivery_status IN ('pending', 'sent', 'failed')),
  provider_message_id TEXT,
  failure_reason TEXT,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS receipt_emails_booking_id_idx
  ON receipt_emails (booking_id);

CREATE INDEX IF NOT EXISTS receipt_emails_status_idx
  ON receipt_emails (delivery_status);

INSERT INTO locations (name)
VALUES
  ('Kumasi KNUST Campus'),
  ('Accra-Madina'),
  ('Accra-Circle'),
  ('Koforidua'),
  ('Tema')
ON CONFLICT (name) DO NOTHING;

COMMIT;
