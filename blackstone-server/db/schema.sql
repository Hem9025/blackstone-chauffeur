-- BlackStone Chauffeur — MySQL schema
-- Run locally with:   mysql -u root -p blackstone < schema.sql
-- Run on hPanel with: import this file via phpMyAdmin (or run it over an
--                      SSH/remote-MySQL connection if your plan allows one).

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  phone VARCHAR(50),
  role VARCHAR(20) NOT NULL DEFAULT 'customer'
    CHECK (role IN ('customer', 'driver', 'provider', 'second_admin', 'admin')),
  -- 'pending' = driver signup awaiting admin approval, 'active' = normal
  -- login-enabled account, 'inactive' = admin-disabled (login rejected, see
  -- POST /api/auth/login) without deleting the account or its booking
  -- history. The CHECK below is given its own named, table-level line
  -- (rather than attached inline to this column) so it works identically on
  -- both MySQL and MariaDB, and so db/migrations.js can find and update it
  -- by name (chk_users_status) on a database that predates 'inactive'.
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  reset_token VARCHAR(255),
  reset_token_expires DATETIME,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_users_status CHECK (status IN ('pending', 'active', 'inactive'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS vehicles (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  type VARCHAR(20) NOT NULL DEFAULT 'economy',
  description TEXT,
  capacity INT,
  price_per_km DECIMAL(10, 2),
  image_url TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  passengers INT DEFAULT 4,
  suitcases INT DEFAULT 2,
  owned INT DEFAULT 1,
  starting_price DECIMAL(10, 2) DEFAULT 0,
  price_per_minute DECIMAL(10, 2) DEFAULT 0,
  price_per_occupant DECIMAL(10, 2) DEFAULT 0,
  price_per_suitcase DECIMAL(10, 2) DEFAULT 0,
  -- distance_tiers: [{"min":0,"max":16,"price":105}, ...] — flat fare for the
  -- bracket the trip's total distance falls into (not a per-km multiplier).
  distance_tiers JSON,
  features JSON
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Discount codes applied at checkout on the customer-facing booking flow
-- (POST /api/bookings — see routes/bookings.js and utils/coupons.js).
-- Provider/admin-created bookings (POST /api/bookings/provider) are
-- manually priced by whoever creates them and don't go through coupons.
CREATE TABLE IF NOT EXISTS coupons (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(50) NOT NULL UNIQUE,
  discount_type VARCHAR(10) NOT NULL DEFAULT 'percent'
    CHECK (discount_type IN ('percent', 'fixed')),
  discount_value DECIMAL(10, 2) NOT NULL,
  -- Fare (before discount) must be at least this much for the coupon to
  -- apply — 0 means no minimum.
  min_fare DECIMAL(10, 2) NOT NULL DEFAULT 0,
  -- Caps how much a 'percent' coupon can knock off in dollar terms — e.g.
  -- "20% off, up to $50". NULL = uncapped. Ignored for 'fixed' coupons.
  max_discount DECIMAL(10, 2),
  -- Total number of times this code can ever be redeemed, across all
  -- customers. NULL = unlimited.
  max_uses INT,
  uses_count INT NOT NULL DEFAULT 0,
  -- How many times a SINGLE customer may redeem this code (checked against
  -- their own past bookings that used it — see evaluateCoupon in
  -- utils/coupons.js). NULL = no per-customer cap, only max_uses applies.
  -- Separate from max_uses, which caps total redemptions across everyone.
  max_uses_per_customer INT,
  expires_at DATETIME,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  -- 'promo' = a normal code admin creates from Admin > Coupons, usable by
  -- anyone (owner_user_id is always NULL for these — see routes/coupons.js).
  -- 'referral' = a customer's own shareable code, auto-generated the first
  -- time they open Refer a Friend (see utils/coupons.js
  -- getOrCreateReferralCode) — usable by anyone EXCEPT its owner (no
  -- self-referral). 'reward' = a one-time thank-you code auto-issued to a
  -- referrer once someone they referred completes their first booking —
  -- usable ONLY by its owner. See evaluateCoupon() in utils/coupons.js for
  -- where these three rules are actually enforced.
  kind VARCHAR(20) NOT NULL DEFAULT 'promo'
    CHECK (kind IN ('promo', 'referral', 'reward')),
  -- NULL for 'promo' coupons. Set for 'referral'/'reward' coupons to the
  -- customer this personal code belongs to.
  owner_user_id INT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_coupons_owner FOREIGN KEY (owner_user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS bookings (
  id INT AUTO_INCREMENT PRIMARY KEY,
  customer_id INT NOT NULL,
  -- vehicle_id, pickup, dropoff, date, and time are nullable: a provider/admin
  -- can create a booking with just the essentials and fill the rest in later
  -- via PATCH /api/bookings/:id (see routes/bookings.js). Ordinary customer
  -- self-service bookings (POST /api/bookings) still always send all of these,
  -- so this only affects the provider/admin "create booking" flow in practice.
  vehicle_id INT,
  driver_id INT,
  pickup TEXT,
  dropoff TEXT,
  date DATE,
  time TIME,
  -- Set on provider-placed bookings (the provider's own account owns the
  -- booking via customer_id, but the passenger is someone else). NULL for
  -- ordinary customer bookings, where the passenger is the customer.
  passenger_name VARCHAR(255),
  passenger_phone VARCHAR(50),
  passenger_email VARCHAR(255),
  -- One Way / Return / Hourly — drives which fields the booking form collects.
  -- Hourly has no dropoff and is priced by hours (per-minute rate) instead of
  -- distance tier. One Way and Return are both dropoff/distance-tier priced
  -- (Return doesn't currently double the fare — trip type is informational
  -- plus the hourly/dropoff split). See utils/pricing.js.
  trip_type VARCHAR(20) NOT NULL DEFAULT 'one_way',
  -- Chauffeur Service or Airport Transfer — independent of trip_type above.
  service_type VARCHAR(50) NOT NULL DEFAULT 'Chauffeur Service',
  -- Only set when trip_type = 'hourly' — number of hours booked.
  hours INT,
  -- Only used when service_type = 'Airport Transfer'.
  flight_number VARCHAR(20),
  -- Extra stops beyond pickup/dropoff, priced at a flat rate per stop (see
  -- the 'Additional Stop' row in add_ons). Kept alongside stop_addresses
  -- (rather than just deriving the count from it) so a count is always
  -- available even if addresses aren't collected for some reason.
  stops INT NOT NULL DEFAULT 0,
  -- Address text for each additional stop, in visit order — JSON array of
  -- strings, e.g. ["123 Queen St", "45 Ponsonby Rd"]. Only used when
  -- stops > 0; not routed through distance_tiers, just shown to the
  -- driver/admin and drawn on the route map as waypoints.
  stop_addresses JSON,
  -- Number of child seats requested (0-2), priced via the 'Child Seat' row
  -- in add_ons multiplied by this quantity.
  child_seats INT NOT NULL DEFAULT 0,
  -- Party size and luggage count as entered on the booking form. Previously
  -- only used to price the fare and then thrown away — stored now so the
  -- assigned driver (email + dashboard) can see how many people/bags to
  -- expect. NULL on bookings created before this existed.
  passengers INT,
  suitcases INT,
  -- Free-text special requests from whoever created the booking (customer,
  -- provider, or admin) — shown to admin/driver, purely informational.
  notes VARCHAR(250),
  extras JSON,
  total_price DECIMAL(10, 2) NOT NULL,
  -- What the assigned driver gets paid for this specific ride, set by admin
  -- at their discretion — separate from and never derived from total_price
  -- (what the customer is charged). NULL until admin sets one. Only ever
  -- shown to the driver it's assigned to, never to the customer.
  driver_price DECIMAL(10, 2),
  -- The rate this booking counts toward for the owning provider's monthly
  -- settlement (see provider_payments) — set by admin, separate from and
  -- never derived from total_price (what the end passenger is charged).
  -- NULL until admin sets one; irrelevant for ordinary customer bookings.
  provider_price DECIMAL(10, 2),
  profit DECIMAL(10, 2),
  -- Free-text external reference — a provider's own booking/PO number, or
  -- any other tag admin wants attached for their own records. Purely
  -- informational, shown alongside notes.
  reference VARCHAR(100),
  payment_status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending', 'paid', 'failed', 'refunded')),
  booking_status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (booking_status IN ('pending', 'assigned', 'en_route', 'arrived', 'completed', 'archived', 'cancelled')),
  stripe_payment_intent_id VARCHAR(255),
  distance_km DECIMAL(10, 2),
  duration_min INT,
  -- Set only on customer self-service bookings that applied a coupon (see
  -- POST /api/bookings in routes/bookings.js) — NULL for every other
  -- booking, including provider/admin-created ones, which are manually
  -- priced and don't go through the coupon system. discount_amount is what
  -- was actually subtracted from the fare (always recomputed server-side
  -- from the coupon's own rules, never trusted from the client) and is kept
  -- even if the coupon itself is later edited or deactivated, so past
  -- invoices/reports still show the real amount charged.
  coupon_id INT,
  discount_amount DECIMAL(10, 2) NOT NULL DEFAULT 0,
  -- Where the booking came from: online_web / online_app (customer or guest
  -- through the website or phone app), admin (staff-made) or provider (made
  -- in the provider portal). received_via is how an admin got the booking:
  -- whatsapp / email / sms / manual / phone.
  booking_source VARCHAR(20),
  received_via VARCHAR(20),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_bookings_customer FOREIGN KEY (customer_id) REFERENCES users(id),
  CONSTRAINT fk_bookings_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles(id),
  CONSTRAINT fk_bookings_driver FOREIGN KEY (driver_id) REFERENCES users(id),
  CONSTRAINT fk_bookings_coupon FOREIGN KEY (coupon_id) REFERENCES coupons(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- In-app notifications — a bell icon in the navbar polls GET
-- /api/notifications for whichever user is logged in. One row per
-- recipient per event (fan-out on write) rather than a broadcast table, so
-- each person's read/unread state is independent — e.g. one admin reading a
-- "new booking" notification doesn't mark it read for a second admin too.
CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  -- e.g. 'booking_created', 'booking_updated', 'driver_assigned',
  -- 'driver_removed', 'booking_cancelled' — not enforced by a CHECK since
  -- new types are expected to be added over time without a migration.
  type VARCHAR(50) NOT NULL,
  title VARCHAR(255) NOT NULL,
  message VARCHAR(500),
  -- Where clicking the notification should take you, e.g. '/admin' or
  -- '/driver' — a relative in-app path, not a full URL.
  link VARCHAR(255),
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_notifications_user (user_id, is_read)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Web push subscriptions — one row per browser/device a user has turned phone
-- notifications on for (see utils/push.js). endpoint is unique per device.
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  endpoint VARCHAR(500) NOT NULL,
  p256dh VARCHAR(255) NOT NULL,
  auth VARCHAR(255) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_push_endpoint (endpoint),
  CONSTRAINT fk_push_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_push_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Phone-app (Capacitor) push tokens from Firebase Cloud Messaging — one row per
-- installed app a user is signed in on (see utils/nativePush.js). token is
-- unique per install; signing in as someone else on that phone moves it.
CREATE TABLE IF NOT EXISTS device_tokens (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  token VARCHAR(500) NOT NULL,
  platform VARCHAR(10) NOT NULL DEFAULT 'android',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_device_token (token),
  CONSTRAINT fk_device_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_device_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS add_ons (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  price DECIMAL(10, 2) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Monthly settlement record between admin and a provider. Providers place
-- bookings on behalf of their own clients and settle up with BlackStone
-- periodically (not per-booking) — one row per provider per calendar month
-- (e.g. '2026-07'), toggled paid/unpaid manually by admin whenever payment
-- actually comes in. No row for a given month means "unpaid" by default —
-- admin only needs to write a row once they want to mark it paid (or to
-- explicitly flag it unpaid for the record).
CREATE TABLE IF NOT EXISTS provider_payments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  provider_id INT NOT NULL,
  month CHAR(7) NOT NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'unpaid'
    CHECK (status IN ('paid', 'unpaid')),
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_provider_payments_provider FOREIGN KEY (provider_id) REFERENCES users(id),
  UNIQUE KEY uq_provider_payments_provider_month (provider_id, month)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Single-row settings table (always id = 1) controlling what second_admin
-- accounts can access, toggled by the main admin from Admin > Settings.
-- 'admin' role always has full access regardless of these flags — they only
-- ever restrict 'second_admin'. can_manage_bookings defaults TRUE and the
-- other three default FALSE, matching the app's previous hardcoded
-- behaviour (second_admin could only see Bookings) so introducing this
-- table doesn't silently grant anyone new access.
CREATE TABLE IF NOT EXISTS admin_permissions (
  id INT PRIMARY KEY DEFAULT 1,
  can_manage_bookings BOOLEAN NOT NULL DEFAULT TRUE,
  can_manage_vehicles BOOLEAN NOT NULL DEFAULT FALSE,
  can_manage_users BOOLEAN NOT NULL DEFAULT FALSE,
  can_view_stats BOOLEAN NOT NULL DEFAULT FALSE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO admin_permissions (id)
SELECT * FROM (SELECT 1 AS id) AS tmp
WHERE NOT EXISTS (SELECT 1 FROM admin_permissions WHERE id = 1);

-- Per-second-admin overrides. A second_admin with no row here inherits the
-- single admin_permissions default above (unchanged behaviour); admin can
-- give an individual second_admin their own set of flags by writing a row
-- here instead, without affecting anyone else's access. Same flags/
-- defaults as admin_permissions for consistency, though the defaults on
-- this table are rarely relied on directly — a row is always seeded from
-- the current effective permissions at the moment admin first customizes
-- that user (see routes/permissions.js), not from these column defaults.
CREATE TABLE IF NOT EXISTS user_permissions (
  user_id INT PRIMARY KEY,
  can_manage_bookings BOOLEAN NOT NULL DEFAULT TRUE,
  can_manage_vehicles BOOLEAN NOT NULL DEFAULT FALSE,
  can_manage_users BOOLEAN NOT NULL DEFAULT FALSE,
  can_view_stats BOOLEAN NOT NULL DEFAULT FALSE,
  CONSTRAINT fk_user_permissions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Single-row (always id = 1) site-wide promo strip, edited from Admin >
-- Second Admin Management (see routes/banner.js) and rendered at the top of
-- the homepage (see PromoBanner.jsx) whenever active is true and message
-- isn't blank. Same singleton pattern as admin_permissions above.
CREATE TABLE IF NOT EXISTS site_banner (
  id INT PRIMARY KEY DEFAULT 1,
  message VARCHAR(255) NOT NULL DEFAULT '',
  link_url VARCHAR(255),
  link_label VARCHAR(100),
  active BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO site_banner (id)
SELECT * FROM (SELECT 1 AS id) AS tmp
WHERE NOT EXISTS (SELECT 1 FROM site_banner WHERE id = 1);

-- Newsletter/lead-capture signups (see routes/subscribers.js) — currently
-- just a list to export (GET /api/subscribers/csv) and hand to whatever
-- email tool BlackStone sends from; no automatic email-sending lives here.
CREATE TABLE IF NOT EXISTS subscribers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  name VARCHAR(255),
  -- Where the signup came from, e.g. 'footer' — free text, not a CHECK'd
  -- enum, since new capture points (a popup, a landing page, etc.) are
  -- expected to be added over time without a migration.
  source VARCHAR(50),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Blog posts (see routes/blog.js). Body is stored as Markdown, rendered to
-- HTML client-side (see blackstone-client/src/utils/markdown.js) rather
-- than storing pre-rendered HTML — so both the admin panel's live preview
-- and the public post page always render from the exact same source.
CREATE TABLE IF NOT EXISTS blog_posts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  slug VARCHAR(255) NOT NULL UNIQUE,
  excerpt VARCHAR(500),
  body MEDIUMTEXT NOT NULL,
  cover_image TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'published')),
  -- Falls back to title/excerpt on the public page when blank — only worth
  -- filling in when the ideal search-result title/snippet differs from the
  -- on-page heading/excerpt.
  meta_title VARCHAR(255),
  meta_description VARCHAR(500),
  author_id INT,
  -- Set automatically the first time a post's status becomes 'published'
  -- (see routes/blog.js) and never overwritten by later edits — this is
  -- what the public blog list sorts by, so re-saving a typo fix doesn't
  -- bump an old post back to the top.
  published_at DATETIME,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_blog_posts_author FOREIGN KEY (author_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Daily view counts per blog post (see POST /api/blog/:slug/view in
-- routes/blog.js and the Views columns in the admin Blog panel). One row per
-- post per day, incremented in place — so total views and "last 30 days" are
-- both a cheap SUM, with no row per visit. Cascades on delete so removing a
-- post never leaves orphaned counts behind.
CREATE TABLE IF NOT EXISTS blog_post_views (
  post_id INT NOT NULL,
  view_date DATE NOT NULL,
  views INT NOT NULL DEFAULT 0,
  PRIMARY KEY (post_id, view_date),
  CONSTRAINT fk_blog_post_views_post FOREIGN KEY (post_id) REFERENCES blog_posts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS enquiries (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL,
  phone VARCHAR(50),
  message TEXT NOT NULL,
  type VARCHAR(50),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Seed default add-ons (name has no unique constraint, so guard with a
-- not-exists check instead of MySQL's INSERT IGNORE / ON DUPLICATE KEY).
INSERT INTO add_ons (name, price)
SELECT * FROM (SELECT 'Champagne' AS name, 45.00 AS price) AS tmp
WHERE NOT EXISTS (SELECT 1 FROM add_ons WHERE name = 'Champagne');

INSERT INTO add_ons (name, price)
SELECT * FROM (SELECT 'Child Seat' AS name, 15.00 AS price) AS tmp
WHERE NOT EXISTS (SELECT 1 FROM add_ons WHERE name = 'Child Seat');

INSERT INTO add_ons (name, price)
SELECT * FROM (SELECT 'Meet & Greet' AS name, 25.00 AS price) AS tmp
WHERE NOT EXISTS (SELECT 1 FROM add_ons WHERE name = 'Meet & Greet');

INSERT INTO add_ons (name, price)
SELECT * FROM (SELECT 'Red Carpet' AS name, 60.00 AS price) AS tmp
WHERE NOT EXISTS (SELECT 1 FROM add_ons WHERE name = 'Red Carpet');

INSERT INTO add_ons (name, price)
SELECT * FROM (SELECT 'Extra Wait Time' AS name, 20.00 AS price) AS tmp
WHERE NOT EXISTS (SELECT 1 FROM add_ons WHERE name = 'Extra Wait Time');

INSERT INTO add_ons (name, price)
SELECT * FROM (SELECT 'VIP Airport Pickup' AS name, 30.00 AS price) AS tmp
WHERE NOT EXISTS (SELECT 1 FROM add_ons WHERE name = 'VIP Airport Pickup');

-- Priced per stop, multiplied by bookings.stops — not a one-time toggle.
INSERT INTO add_ons (name, price)
SELECT * FROM (SELECT 'Additional Stop' AS name, 20.00 AS price) AS tmp
WHERE NOT EXISTS (SELECT 1 FROM add_ons WHERE name = 'Additional Stop');
