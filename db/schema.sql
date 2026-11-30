-- SkyBistro database schema (PostgreSQL 13+)
-- Safe to run more than once. Run with:  psql "$DATABASE_URL" -f db/schema.sql

CREATE TABLE IF NOT EXISTS users (
    id            SERIAL PRIMARY KEY,
    username      VARCHAR(30)  NOT NULL,
    password_hash VARCHAR(100) NOT NULL,
    name          VARCHAR(80)  NOT NULL,
    role          VARCHAR(10)  NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin')),
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_idx ON users (LOWER(username));

CREATE TABLE IF NOT EXISTS menu_items (
    id          SERIAL PRIMARY KEY,
    name        VARCHAR(80)   NOT NULL,
    category    VARCHAR(30)   NOT NULL,
    price       NUMERIC(8,2)  NOT NULL CHECK (price > 0),
    description VARCHAR(300)  NOT NULL DEFAULT '',
    available   BOOLEAN       NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS menu_items_category_idx ON menu_items (category);

CREATE TABLE IF NOT EXISTS orders (
    id            SERIAL PRIMARY KEY,
    user_id       INTEGER REFERENCES users(id) ON DELETE SET NULL,
    customer_name VARCHAR(80)   NOT NULL,
    notes         VARCHAR(300)  NOT NULL DEFAULT '',
    total         NUMERIC(10,2) NOT NULL CHECK (total >= 0),
    status        VARCHAR(12)   NOT NULL DEFAULT 'Pending'
                  CHECK (status IN ('Pending', 'Preparing', 'Ready', 'Completed', 'Cancelled')),
    created_at    TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS orders_user_idx    ON orders (user_id);
CREATE INDEX IF NOT EXISTS orders_status_idx  ON orders (status);
CREATE INDEX IF NOT EXISTS orders_created_idx ON orders (created_at DESC);

-- One row per dish in an order. Name and price are copied so old orders stay correct
-- even if the menu item is later edited or deleted.
CREATE TABLE IF NOT EXISTS order_items (
    id           SERIAL PRIMARY KEY,
    order_id     INTEGER      NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    menu_item_id INTEGER      REFERENCES menu_items(id) ON DELETE SET NULL,
    name         VARCHAR(80)  NOT NULL,
    unit_price   NUMERIC(8,2) NOT NULL,
    quantity     INTEGER      NOT NULL CHECK (quantity BETWEEN 1 AND 20)
);
CREATE INDEX IF NOT EXISTS order_items_order_idx ON order_items (order_id);

CREATE TABLE IF NOT EXISTS reservations (
    id            SERIAL PRIMARY KEY,
    user_id       INTEGER REFERENCES users(id) ON DELETE SET NULL,
    customer_name VARCHAR(80)  NOT NULL,
    email         TEXT         NOT NULL,
    res_date      DATE         NOT NULL,
    res_time      TIME         NOT NULL,
    guests        INTEGER      NOT NULL CHECK (guests BETWEEN 1 AND 20),
    status        VARCHAR(10)  NOT NULL DEFAULT 'Pending'
                  CHECK (status IN ('Pending', 'Accepted', 'Rejected', 'Cancelled')),
    notes         VARCHAR(300) NOT NULL DEFAULT '',
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS reservations_user_idx   ON reservations (user_id);
CREATE INDEX IF NOT EXISTS reservations_date_idx   ON reservations (res_date);
CREATE INDEX IF NOT EXISTS reservations_status_idx ON reservations (status);

-- Table bookings: which table (1-10) and until when. Added later, so existing databases are upgraded here.
ALTER TABLE reservations ADD COLUMN IF NOT EXISTS end_time TIME;
ALTER TABLE reservations ADD COLUMN IF NOT EXISTS table_no INTEGER CHECK (table_no BETWEEN 1 AND 10);
CREATE INDEX IF NOT EXISTS reservations_slot_idx ON reservations (res_date, table_no);

-- Assessment 3: Support AES-256-GCM encrypted reservation emails.
ALTER TABLE reservations
ALTER COLUMN email TYPE TEXT;