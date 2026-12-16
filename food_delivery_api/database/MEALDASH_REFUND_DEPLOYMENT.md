# MealDash backend migration and deployment prerequisites

These scripts hard-code the MealDash schema name `u205680228_mealdash`. No
migration has been run against a production or Hostinger schema. Automated
migration validation uses only uniquely named disposable local databases.
Confirm the intended deployment schema before any separately approved rollout.

## Required migration order

1. `razorpay_payment_migration.sql`
2. `20261123_multirestaurant_order_commissions.sql`
3. `20261123_restaurant_users.sql`
4. `20261123_restaurant_order_refunds.sql`
5. `20261127_authentication_features.sql`
6. `20261128_social_otp_auth.sql`
7. `20261204_payment_splits.sql`
8. `20261205_restaurant_settlement_accounting.sql`
9. `20261206_customer_module_completion.sql`

The base schema in `database.sql` defines `orders`, `order_items`, `foods`,
`restaurants`, and `payments`, but does not define `commissions`,
`restaurant_suborders`, `payment_splits`, `refunds`, `webhook_events`, or
`settlements`.
The commissions migration creates the schema needed by checkout and the
suborder model. The refund migration depends on the suborders created by that
migration; the payment split migration depends on both the suborders and
refund-era payment schema.
The split migration creates the ledger schema only; it does not backfill
historical payments. Reconcile legacy successful payments only after verifying
their capture evidence and complete restaurant-suborder snapshots.
The authentication migration creates hashed action-token, refresh-session, and
email-verification tables. Apply it only after the base `users` table exists.

The scripts use guarded column/index additions and `CREATE TABLE IF NOT EXISTS`
for repository-defined objects. `20261205_restaurant_settlement_accounting.sql`
is an additive compatibility migration for the legacy `payment_splits`,
`refunds`, `webhook_events`, and `settlements` tables. Historical payment split
rows are assigned `LEGACY` status so they cannot become available earnings
without verified restaurant-suborder snapshots. Historical settlements are
not marked simulated. Review the resulting schema and any foreign keys skipped
because of orphaned data before deploying application code.
The customer migration depends on the authentication, order-item restaurant
link, restaurant-suborder, and delivery schemas. It adds customer profile and
account-deletion fields, enforces one default address per user, creates banners
and device-token storage, records order-status history, adds simulated location
fields, and links reviews to delivered order data. It has not been applied to
the configured database.

## Read-only legacy schema inspection

The configured MealDash schema was inspected using read-only metadata and
aggregate queries inside a read-only transaction, then rolled back. No
production DDL or data changes were performed. The inspected MariaDB 11.8.9
schema has no migration-history table, so applied migration IDs cannot be
proven; only object presence can be inferred. Its finance tables are legacy
shapes:

- `commissions`, `refunds`, `webhook_events`, `payment_splits`, and
  `settlements` exist; `restaurant_suborders` and `restaurant_users` do not.
- The legacy `commissions` columns match `restaurant_id`, `percentage`,
  `fixed_fee`, and `is_active`, but the table has no `updated_at` and no
  foreign keys. The defaults are 5% and ₹5; the actual active commission rows
  still require business review.
- Legacy `payment_splits` uses rupee `DECIMAL` amounts and has no order,
  suborder, paise, refund-adjustment, or current ledger-status columns. It has
  only primary/payment/restaurant indexes and no foreign keys.
- Legacy `refunds` stores `refund_amount` and `refund_status`; it has no
  order/suborder link, paise amount, idempotency key, or update timestamp. The
  compatibility migration copies the rupee refund amount to paise and retains
  the old status, but does not guess which restaurant suborder should absorb
  a historical adjustment.
- Legacy `settlements` has a unique `payment_split_id` index but no paise,
  mock-provider, retry/idempotency, or event-history fields and no foreign
  keys.
- `webhook_events` already has unique `(gateway, gateway_event_id)` delivery
  deduplication. The inspected split and settlement tables had no grouped
  status rows; this is not a substitute for a full pre-deployment backup and
  reconciliation.
- The repository's earlier `CREATE TABLE IF NOT EXISTS` statements alone
  would not upgrade these differently shaped finance tables. The new
  compatibility migration adds missing fields while retaining legacy columns.

Because there is no applied-migration ledger, deployers must compare the live
`information_schema` definitions against every prerequisite in the order
above. Treat all migrations not verified by exact object inspection as pending.
Do not infer that a migration ran just because one or two of its tables exist.

## Backup, validation, and rollback plan

Before any separately approved migration:

1. Freeze settlement/refund writes and confirm the exact target schema and
   server. Do not use the application's production `.env` for test runs.
2. Take a consistent schema-and-data backup using the hosting provider's
   approved backup tooling or `mysqldump --single-transaction --routines
   --triggers --events`. Supply credentials only through a protected local
   defaults file or secret manager; never put passwords in shell history.
3. Restore that backup to an isolated local/test database, verify its table
   counts and `information_schema` definitions, then run all staged migrations
   twice and execute the backend/MySQL integration suite there.
4. Compare row counts, foreign keys, indexes, duplicate constraints, and
   paise/rupee reconciliation before considering a rollout. Keep a second
   verified backup and record the backup identifier and restore test.

These are MySQL DDL scripts, not transactional migrations; earlier statements
may remain applied if a later statement fails. The settlement migration is
additive and intentionally does not delete legacy rows. If deployment fails,
stop the settlement routes, preserve the financial tables and logs, inspect
the exact failed statement, and prefer a corrected forward migration. Do not
drop columns, truncate accounting data, or assume application rollback undoes
DDL. A full restore is a last-resort rollback only after assessing writes made
since backup and rehearsing the restore on an isolated copy. The staged
migrations in this repository have not been executed against production.

## Local migration validation

`tests/migrationMysql.test.js` is an opt-in test for a local MySQL or MariaDB
server. It refuses non-loopback hosts and also checks that the server hostname
matches the machine running the test. It creates uniquely named
`mealdash_migration_test_*` databases, rewrites the schema name only in the
test copies of SQL, and drops only those databases after the run. It covers a
fresh base schema, compatible pre-existing columns, legacy finance tables,
re-running the migrations,
duplicate gateway order IDs, duplicate primary and idempotency keys, nullable
legacy allocation values, foreign keys, and a failed unique-index migration.

Run it only with an explicitly provisioned disposable local MySQL/MariaDB
server and a local test account. Set `MEALDASH_MYSQL_MIGRATION_TESTS=1`,
`MEALDASH_MYSQL_TEST_HOST=127.0.0.1`, and
`MEALDASH_MYSQL_TEST_USER`; optionally set `MEALDASH_MYSQL_TEST_PORT` and
`MEALDASH_MYSQL_TEST_PASSWORD` through a secure local mechanism. Do not copy
production/Hostinger credentials into these variables. The test is skipped by
default. `database.sql` is used only to create a fresh scratch schema; never
run it as an upgrade on an existing database.

The same opt-in setting enables auth-service integration tests against a
separate temporary schema on loopback. Those tests use synthetic users and
mocked email delivery. They do not load application `.env` configuration.

The test runner must not be interpreted as a migration rollback mechanism.
MySQL DDL implicitly commits; if a statement fails, earlier successful DDL
and data updates in that file remain applied, while subsequent statements do
not run. For example, duplicate non-NULL checkout idempotency keys can make
the commissions migration's unique-index addition fail after earlier columns
were added. Inspect `information_schema`, reconcile the cause, and compare
object definitions before any deliberate retry. Do not assume the script
rolled back or blindly rerun it.

## Deployment-specific checks

- Confirm `orders.total_amount`, `delivery_fee`, `tax_amount`, and
  `discount_amount` represent the same INR values used by checkout.
- Confirm each legacy Razorpay `payments.transaction_id` contains the provider
  payment ID for rows whose payment status is `Success` before allowing the
  refund migration's `gateway_payment_id` backfill. The SQL filters on both
  `payment_method = 'Razorpay'` and `status = 'Success'`; failed Razorpay
  attempts also have transaction IDs in this application and are deliberately
  excluded. COD and other providers are excluded.
- Older application versions may already have copied failed attempt IDs into
  `gateway_payment_id`. Inventory non-success Razorpay rows with that field
  populated and manually reconcile/clear those values as appropriate; the
  migration does not rewrite existing non-NULL gateway payment IDs.
- Review duplicate/non-matching legacy `razorpay_order_id` and
  `gateway_order_id` values before applying either Razorpay backfill. The
  migrations add non-unique lookup indexes so historical duplicates do not
  make schema changes fail; duplicate gateway order IDs must be reconciled
  before webhook processing or payment verification is enabled. Both paths
  now reject multiple matching payment rows instead of selecting the first.
- If `checkout_idempotency_key` already exists, confirm there are no duplicate
  non-NULL `(user_id, checkout_idempotency_key)` pairs before the commissions
  migration adds its unique index.
- The new per-suborder discount, delivery-fee, tax, and refundable-paise fields
  are nullable for historical rows. The migration deliberately does not guess
  old restaurant allocations. Cancellation/refund requests for rows without a
  complete verified breakdown fail closed and need manual reconciliation.
- Check that existing `commissions` columns/types and the active platform
  commission configuration match the checkout query (`restaurant_id`,
  `percentage`, `fixed_fee`, `is_active`). If the table predates this
  repository migration, reconcile it separately rather than assuming
  `CREATE TABLE IF NOT EXISTS` updated it.
- **Manual business approval is required for the migration fallback commission
  of 5% plus a fixed ₹5.00 per restaurant sub-order.** The commission migration
  inserts that active platform rate only when no active platform commission
  exists. Checkout now requires this exact rate so that restaurant snapshots
  and payment split entries reconcile to the specified formula. An authorized
  business operator must approve this rate before business use.
- Manually approve the refund policy before enabling cancellations: discounts
  are apportioned by gross restaurant subtotal; delivery fees are allocated by
  post-discount restaurant subtotal (gross weights only if all post-discount
  weights are zero); tax is calculated after discount and allocated by the
  post-discount subtotal. Historical sub-orders without verified component
  snapshots fail closed and need an approved reconciliation rather than an
  inferred refund.
- Parent-order cancellation runs sub-orders sequentially and can partially
  complete. The API returns a result per sub-order; retries reuse the existing
  refund idempotency key and completed refunds are returned without another
  gateway request. Cancelled legacy sub-orders with no durable refund record
  are surfaced for manual reconciliation and are not automatically refunded.
- Approve the precision and configured `TAX_RATE_PERCENT` value. Tax is
  rounded half-up to integer paise using exact decimal/rational arithmetic.
- Verify the deployment MySQL/MariaDB version supports `information_schema`,
  prepared DDL, InnoDB transactions, and the `DATE_ADD` syntax used for refund
  leases.
- Confirm referenced tables use InnoDB and that existing IDs are compatible
  with the `INT` foreign-key columns declared by the staged migrations.
- Configure and verify the Razorpay webhook secret and use only `rzp_test_`
  credentials while validating. This change does not enable Razorpay Route or
  permit live-key refunds.

Do not enable restaurant cancellation until these checks, schema review, and a
separately approved deployment have completed.

## Simulated settlement API

These endpoints are mounted under `/api/admin` and `/api/restaurants`:

- Admin: `GET /settlements/summary`, `GET /settlements`,
  `GET /settlements/cod-reconciliation`,
  `GET /settlements/:settlementId/events`,
  `POST /settlements`, `POST /settlements/:settlementId/reconcile`, and
  `POST /settlements/:settlementId/reverse`.
- Authorized restaurant users: `GET /:restaurantId/earnings`,
  `GET /:restaurantId/settlements`, and
  `GET /:restaurantId/settlements/:settlementId/events`.

Settlement creation, retry, and reversal require an `Idempotency-Key` header.
Settlement history accepts optional `status`, `limit` (default 50, maximum 200),
and `offset` query parameters.
`simulate_status` accepts only `PENDING`, `PROCESSING`, `SUCCESS`, or `FAILED`;
reversal of an eligible simulated success produces `REVERSED`. All balances
are calculated in integer paise. COD is eligible only after its payment is
recorded as `Paid`; delivered but uncollected COD appears as cash due and does
not become restaurant earnings. The provider creates synthetic
`test_restaurant_<id>` identifiers and `mock_...` transfer references only.
Mutating endpoints require `SETTLEMENT_MOCK_MODE=true` in a non-production
environment; they return `503` in production even if that flag is set.
There is no network provider, bank-detail storage, live credential use, or real
transfer/settlement code in this implementation.

## Test-only Razorpay sandbox checklist

For an authorized adult/business operator using an approved Razorpay sandbox
account:

1. Confirm the application is pointed at the intended non-production
   environment and the configured key ID is a test key (`rzp_test_`). Never
   request, print, commit, or share the key secret; supply it only through the
   approved local secret-management mechanism.
2. Verify checkout with a provider-approved sandbox payment instrument and
   confirm the returned order ID, integer-paise amount, currency, captured
   state, and local payment/order records agree.
3. Verify valid and invalid signatures, a missing local payment, duplicate
   local gateway-order matches, and repeated verification without creating
   duplicate payment updates.
4. Configure the sandbox webhook URL and secret only in the test environment.
   Exercise duplicate delivery, invalid signatures, captured/failed events,
   refund status events, and delayed or stale events; check durable local
   status and logs without exposing secrets.
5. If sandbox refund testing is separately approved, verify pending, failed,
   retry, timeout/reconciliation, and completed-refund idempotency using test
   funds only. Never enable Route, transfers, or live credentials as part of
   this checklist.
6. Record the test environment, test case outcomes, and operator approval.
   Keep sandbox credentials out of production configuration and do not treat
   passing sandbox checks as production-readiness approval.
