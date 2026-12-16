# MealDash API Reference for Flutter

This reference reflects the Express routes mounted by `server.js`. The local
development URL is `http://localhost:5000`; replace it with the approved API
base URL for the target environment. Do not put credentials in the app.

## Conventions

- Send JSON with `Content-Type: application/json`, except food image uploads,
  which use `multipart/form-data`.
- Authenticated requests use `Authorization: Bearer <JWT>`. Access tokens expire
  after seven days, preserving the existing login lifetime. Store
  `refresh_token` only in platform secure storage. Refresh tokens rotate on use,
  expire after 30 days, and must replace the old token atomically in the client.
  A detected reuse revokes that token family.
- Roles are `user`, `admin`, `restaurant`, and `delivery`. Restaurant
  permissions additionally require an active `restaurant_users` mapping;
  administrators bypass that mapping.
- Numeric resource IDs are positive integers. Order totals returned by
  Razorpay checkout use integer paise; rupee breakdowns are decimal strings.
- Customer food and restaurant listings support `page` (default `1`) and
  `limit` (default `20`, maximum `100`). Notifications support cursor pagination
  with `limit` and `before_id`.
- Legacy endpoints do not all use the same response envelope. Use the
  endpoint-specific response keys below; errors generally include `message`,
  but older callback-based endpoints may also include a generic `error` field.
- Uploaded image paths are returned as `/uploads/...`; resolve them against
  the API base URL.

## Authentication

| Method and path | Access | Request | Success |
|---|---|---|---|
| `POST /api/auth/register` | Public | `{ "name", "email", "password", "phone" }` | `201`, `{ success, message, userId, email_verification_sent }` |
| `POST /api/auth/login` | Public | `{ "email", "password" }` | `200`, `{ success, message, token, refresh_token, expires_in: 604800, user: { id, name, email, phone, role, email_verified } }` |
| `POST /api/auth/google` | Public | `{ "id_token": "<Google ID token>" }` | `200`, access and refresh tokens with user; verified Google email required |
| `POST /api/auth/otp/request` | Public | `{ "phone": "+15555550101" }` | `202`, `{ success, message, expires_in: 300 }` |
| `POST /api/auth/otp/resend` | Public | Same as request | `202`; cooldown and per-phone/IP rate limits apply |
| `POST /api/auth/otp/verify` | Public | `{ "phone", "code", "first_name?", "last_name?" }` | `200`, access and refresh tokens with user; first/last name required for a new account |
| `POST /api/auth/forgot-password` | Public | `{ "email" }` | `202`, generic response whether or not an account exists |
| `POST /api/auth/reset-password` | Public | `{ "token", "new_password" }` | `{ success, message }`; reset token expires after 30 minutes and is single-use; password is 8–72 UTF-8 bytes |
| `POST /api/auth/verify-email` | Public | `{ "token" }` | `{ success, message }`; verification token expires after 24 hours and is single-use |
| `POST /api/auth/resend-verification` | Public | `{ "email" }` | `202`, generic response whether or not an unverified account exists |
| `POST /api/auth/refresh` | Public | `{ "refresh_token" }` | `{ success, token, refresh_token, expires_in: 604800 }`; old refresh token is revoked |
| `POST /api/auth/logout` | Public | `{ "refresh_token" }` | `{ success, message }`; revokes the supplied refresh token |
| `GET /api/auth/profile` | JWT | None | `200`, `{ success, user: { id, name, email, phone, role, email_verified, created_at } }` |

Registration creates the default `user` role. Do not send a role from the
client. Registration attempts to send an email-verification message. Login
remains available before verification for compatibility with existing clients;
verification status is not currently an authorization gate. Invalid credentials
return `401`. `JWT_SECRET` must be a high-entropy secret of at least 32
characters. A reset or logout revokes refresh tokens, while already-issued
access tokens can remain valid until their seven-day expiry.

The forgot-password and resend-verification routes share a limit of 5 requests
per IP in 15 minutes. Reset/verification token attempts share a limit of 10 per
IP in 15 minutes; login is limited to 10 attempts per IP in 15 minutes,
registration to 10 requests per IP per hour, and refresh to 30 requests per IP
in 15 minutes. Limits use the Express in-memory store and are per application
process.

OTP codes are stored as HMAC-SHA256 digests, expire after five minutes, are
single-use, allow at most five verification attempts, and have a 60-second
resend cooldown and five-send hourly limit per phone number. IP limits are
applied by Express as well. Configure `OTP_HASH_SECRET` with at least 32 bytes
and configure `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and
`TWILIO_FROM_NUMBER` for an authorized SMS operator. No real SMS provider was
used for tests. Configure `GOOGLE_CLIENT_IDS` as a comma-separated allowlist of
OAuth client IDs; the backend verifies ID-token signature, expiry, issuer,
audience and verified email using Google Auth Library. Automated tests inject a
mock verifier and make no Google requests.

Google accounts may have no phone or password, and phone-only accounts may
have no email or password. The incremental social/OTP migration makes these
user columns nullable and adds first/last name, Google subject, and OTP
challenge storage. Apply it only after the preceding migrations and only to an
approved target after backup/review.

Configure outbound email using `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, and
`EMAIL_FROM`; set both `SMTP_USER` and `SMTP_PASSWORD` when the relay requires
authentication. STARTTLS is required when `SMTP_SECURE` is false.
`PASSWORD_RESET_URL` and
`EMAIL_VERIFICATION_URL` are optional app/deep-link base URLs; without them the
message contains the one-time token for the app to submit. Do not expose SMTP
credentials to Flutter. SMTP delivery failures are logged; registration reports
`email_verification_sent: false`, while reset/resend responses remain generic to
avoid revealing whether an account exists. `ORDER_STATUS_URL` is an optional
app/deep-link base URL used by the order notification email template.

## Users and addresses

| Method and path | Access | Request | Success |
|---|---|---|---|
| `GET /api/users/profile` | JWT | None | `{ success, message, user }` |
| `PUT /api/users/profile` | JWT | `{ "name", "phone" }` | `{ success, message }` |
| `PUT /api/users/profile-image` | JWT; multipart | `profileImage` (JPEG, PNG, or WebP; maximum 5 MiB) | `{ success, profile_image: "/uploads/users/..." }` |
| `PUT /api/users/change-password` | JWT | `{ "old_password", "new_password" }` | `{ success, message }`; new password is 8–72 UTF-8 bytes |
| `GET /api/users` | Admin | None | `{ message, users: [...] }` |
| `GET /api/users/:id` | Admin | Path `id` | `{ message, user }` |
| `DELETE /api/users/account` | Customer JWT | None | `{ success, message }`; anonymizes personal data, revokes refresh sessions, retains order/accounting references |
| `POST /api/addresses` | JWT | `{ name, phone, address, city, state, pincode, address_type?, is_default? }` | `201`, `{ success, message, addressId, is_default }` |
| `GET /api/addresses` | JWT | None | `{ success, count, addresses: [...] }` |
| `GET /api/addresses/:id` | Owner JWT | Path `id` | `{ success, address }` |
| `PUT /api/addresses/:id` | Owner JWT | Same required fields as create | `{ success, message, is_default }` |
| `PUT /api/addresses/:id/default` | Owner JWT | Path `id` | `{ success, message }` |
| `DELETE /api/addresses/:id` | Owner JWT | Path `id` | `{ success, message }` |

`address_type` defaults to `Home`. Address reads and writes are scoped to the
authenticated user. The first saved address becomes the default unless one is
explicitly selected. Removing the default selects another remaining address
when possible. An address linked to a past order cannot be edited or deleted,
so historical order details remain stable; add a replacement address instead.

## Restaurants, categories, and foods

| Method and path | Access | Request | Success |
|---|---|---|---|
| `POST /api/restaurants` | Admin | `{ name, address, city, phone, description?, cuisine?, image? }` | `201`, `{ message, restaurant_id }` |
| `GET /api/restaurants?keyword=...&city=...&cuisine=...&is_open=true&sort=rating&page=1&limit=20` | Public | Optional filters; sort: `latest`, `name_asc`, `name_desc`, `rating` | `{ message, restaurants: [...], count, total_count, page, limit, total_pages }` |
| `GET /api/restaurants/search?keyword=...&page=1&limit=20` | Public | Required `keyword` (or `q`) | `{ message, restaurants: [...], count, total_count, page, limit, total_pages }` |
| `GET /api/restaurants/open?page=1&limit=20` | Public | Optional pagination | `{ message, restaurants: [...], count, total_count, page, limit, total_pages }` |
| `GET /api/restaurants/home` | Public | None | `{ success, banners: [...], categories: [...], popular_foods: [...], restaurants: [...] }` |
| `GET /api/restaurants/:restaurantId/earnings` | Admin or mapped restaurant user | Path `restaurantId` | Restaurant-scoped pending, available, refunded, and simulated-settled balances in paise |
| `GET /api/restaurants/:restaurantId/settlements` | Admin or mapped restaurant user | `status?`, `limit?`, `offset?` | Authorized restaurant settlement history |
| `GET /api/restaurants/:restaurantId/settlements/:settlementId/events` | Admin or mapped restaurant user | Path IDs | Authorized settlement state-transition history |
| `GET /api/restaurants/:id` | Public | Path `id` | `{ message, restaurant }` |
| `PUT /api/restaurants/:id` | Admin or mapped restaurant user | Restaurant fields: `name`, `address`, `city`, `phone`, plus `description`, `cuisine`, `image`, `is_open` | `{ message }` |
| `DELETE /api/restaurants/:id` | Admin | Path `id` | `{ message }` |
| `POST /api/categories` | Admin | `{ name, image? }` | `201`, `{ success, message, categoryId }` |
| `GET /api/categories` | Public | None | `{ success, count, categories: [...] }` |
| `GET /api/categories/:id` | Public | Path `id` | `{ success, category }` |
| `PUT /api/categories/:id` | Admin | `{ name, image? }` | `{ success, message }` |
| `DELETE /api/categories/:id` | Admin | Path `id` | `{ success, message }` |
| `POST /api/foods` | Admin or mapped restaurant user | Multipart fields below | `201`, `{ success, message, foodId }` |
| `GET /api/foods?category_id=1&restaurant_id=2&available=true&min_price=5&max_price=25&sort=price_asc&page=1&limit=20` | Public | Optional filters; sort: `latest`, `price_asc`, `price_desc`, `name_asc`, `name_desc`, `popular`, `rating` | `{ success, foods: [...], count, total_count, page, limit, total_pages }` |
| `GET /api/foods/search?keyword=...&page=1&limit=20` | Public | Required `keyword` (or `q`) | `{ success, foods: [...], count, total_count, page, limit, total_pages }` |
| `GET /api/foods/popular?page=1&limit=10` | Public | Optional pagination | `{ success, foods: [...], count, total_count, page, limit, total_pages }`; based on delivered suborders |
| `GET /api/foods/restaurant/:restaurantId` | Public | Path `restaurantId`; optional filters/sort/pagination | `{ success, foods: [...], count, total_count, page, limit, total_pages }` |
| `GET /api/foods/category/:categoryId` | Public | Path `categoryId`; optional filters/sort/pagination | `{ success, foods: [...], count, total_count, page, limit, total_pages }` |
| `GET /api/foods/:id` | Public | Path `id` | `{ success, food }` |
| `PUT /api/foods/:id` | Admin or mapped restaurant user | Multipart fields below | `{ success, message }` |
| `DELETE /api/foods/:id` | Admin or mapped restaurant user | Path `id` | `{ success, message }` |

Food multipart fields: `restaurant_id`, `category_id`, `name`, `price` are
required on create; `description`, `is_available`, and `image` are optional.
An uploaded file may use field name `foodImage` or `image` (maximum 5 MiB).
Update requires `category_id`, `name`, and `price`; the restaurant cannot be
changed by a restaurant user. The server stores uploads under `/uploads/foods`.
Uploads require matching image MIME type and extension and a JPEG, PNG, or WebP
file signature; MIME headers alone are not trusted. Catalog sort keys are
allowlisted; invalid filters or pagination return `400`.

## Cart and wishlist

| Method and path | Access | Request | Success |
|---|---|---|---|
| `POST /api/cart` | JWT | `{ "food_id": integer, "quantity"?: positive integer }` | `201` for new item or `200` when quantity is increased |
| `GET /api/cart` | JWT | None | `{ success, count, cart: [...], totalAmount }` |
| `PUT /api/cart/:id` | Owner JWT | `{ "quantity": positive integer }` | `{ success, message }` |
| `DELETE /api/cart/:id` | Owner JWT | Path `id` | `{ success, message }` |
| `DELETE /api/cart` | JWT | None | `{ success, message }` |
| `POST /api/wishlist` | JWT | `{ "food_id": integer }` | `201` new, `200` existing; `{ success, message, wishlist_id, already_exists? }` |
| `GET /api/wishlist` | JWT | None | `{ message, wishlist: [...] }` |
| `GET /api/wishlist/:id` | Owner JWT | Path `id` | `{ message, wishlist }` |
| `DELETE /api/wishlist/:id` | Owner JWT | Path `id` | `{ message }` |
| `DELETE /api/wishlist/food/:foodId` | JWT | Path `foodId` | `{ message }` |
| `DELETE /api/wishlist` | JWT | None | `{ message }` |

Wishlist duplicate adds return the existing entry rather than creating a
duplicate. The cart supports multiple restaurants and retains restaurant IDs
and names for each item; additions and quantity changes reject unavailable
foods or closed restaurants. Checkout recalculates price and
availability server-side; Flutter must not treat `totalAmount` from the cart
as an authoritative charge.

## Orders and checkout

| Method and path | Access | Request | Success |
|---|---|---|---|
| `GET /api/orders` | JWT | None | `{ success, count, orders: [...] }` for caller |
| `GET /api/orders/:id` | Owner JWT | Path `id` | `{ success, order, items, restaurant_suborders }` |
| `PUT /api/orders/:id/cancel` | Owner JWT | Path `id` | `{ success, message }` or per-suborder `cancellations` |
| `GET /api/orders/:id/timeline` | Owner JWT | Path `id` | `{ success, order_id, count, timeline: [{ scope, status, restaurant_suborder_id, delivery_id, actor_role, created_at }] }` |
| `GET /api/orders/:id/tracking` | Owner JWT | Path `id` | `{ success, order_id, order_status, delivery, location }`; location is included only when explicitly marked simulated |
| `GET /api/orders/refunds?limit=20&offset=0` | Customer JWT | Optional pagination | `{ success, count, total_count, refunds: [...] }` |
| `GET /api/orders/refunds/:refundId` | Customer JWT | Path `refundId` | `{ success, refund }`; only refunds for the caller's orders |
| `PUT /api/orders/:id/status` | Admin | `{ "status": ... }` | `{ success, message }` |
| `PUT /api/orders/restaurant/:restaurantId/:id/status` | Admin or mapped restaurant user | `{ "status": "Confirmed" or "Preparing" }` | `{ success, message }` |
| `PUT /api/orders/restaurant/:restaurantId/:id/cancel` | Admin or mapped restaurant user | `Idempotency-Key` header | Refund status and retry metadata |

Admin order status values: `Pending`, `Confirmed`, `Preparing`,
`Out for Delivery`, `Delivered`, `Cancelled`. Restaurant users may move only
their suborder to `Confirmed` or `Preparing`; transitions cannot move backward.
Restaurant cancellation can return `202` while a refund is pending, `502` for a
failed refund, or `503` when reconciliation is required.

Create checkout through the payment routes below. Both COD and Razorpay
checkout require the caller's `address_id` and an `Idempotency-Key` header
matching `^[A-Za-z0-9._:-]{8,100}$`. Reuse the same key for retries of the same
intent; do not generate a new key after a timeout.

## Payments

| Method and path | Access | Request | Success |
|---|---|---|---|
| `POST /api/payments/create-order` | JWT | `{ "address_id": integer }` + `Idempotency-Key` | `201` (new) or `200` (retry): `{ success, order_id, razorpay_order_id, key_id, amount, currency, breakdown, restaurant_suborders }` |
| `POST /api/payments/verify` | JWT | `{ razorpay_order_id, razorpay_payment_id, razorpay_signature }` | `{ success, message, order_id, payment_id, payment_status }` |
| `POST /api/payments/failure` | JWT | `{ razorpay_order_id, razorpay_payment_id }` | `{ success, message, order_id, payment_status }` |
| `POST /api/payments/cod` | JWT | `{ "address_id": integer }` + `Idempotency-Key` | `201` (new) or `200` (retry): `{ success, order_id, payment_method, payment_status, breakdown, restaurant_suborders }` |
| `POST /api/payments/:orderId/cod/collect` | Admin or assigned delivery user | Path `orderId` | `{ success, message, order_id, payment_status }` |
| `GET /api/payments` | JWT | None | `{ success, count, payments: [...] }` for caller |
| `GET /api/payments/:orderId` | Owner JWT | Path `orderId` | `{ success, payment, gateway_payment }` |
| `POST /api/payments/webhook` | Razorpay signature | Provider webhook payload and raw-body signature header | `{ success, ... }`; server-to-server only |

For Flutter checkout, pass the returned `key_id`, `razorpay_order_id`, integer
`amount`, and `currency` to the approved Razorpay Checkout SDK. On success,
send all three verification fields to `/verify`; do not mark a payment paid
based only on the client callback. The backend verifies the signature and
fetches the payment before updating local records.
COD collection is a record-only confirmation performed after delivery. COD
refunds and manual refund settlement are not automatically paid out; they
require an authorized operator's separate reconciliation process. No real
transfers are enabled. Payment split rows are written transactionally only
after a verified captured Razorpay payment or explicitly confirmed COD
collection. Restaurant amounts use the saved 5% + ₹5 suborder commission
snapshot; discounts, delivery fees, and taxes remain separately accounted.
Cancelled suborders are excluded from available earnings, and their net split
is recorded as a refund adjustment even if the gateway refund needs
reconciliation.

## Settlement accounting (mock-only)

| Method and path | Access | Request | Success |
|---|---|---|---|
| `GET /api/admin/settlements/summary` | Admin | None | Per-restaurant pending, available, refunded, reserved, failed, and simulated-settled paise balances |
| `GET /api/admin/settlements` | Admin | `restaurant_id?`, `status?`, `limit?`, `offset?` | Paginated settlement history |
| `GET /api/admin/settlements/cod-reconciliation` | Admin | None | Collected COD and delivered-but-uncollected cash totals by restaurant |
| `GET /api/admin/settlements/:settlementId/events` | Admin | Path `settlementId` | Settlement state-transition history |
| `POST /api/admin/settlements` | Admin | `Idempotency-Key`; `{ "restaurant_id": integer, "simulate_status"?: "PENDING" \| "PROCESSING" \| "SUCCESS" \| "FAILED" }` | Creates at most one simulated settlement per eligible split |
| `POST /api/admin/settlements/:settlementId/reconcile` | Admin | `Idempotency-Key`; `{ "simulate_status": ... }` | Reconciles a pending, processing, or failed mock transfer |
| `POST /api/admin/settlements/:settlementId/reverse` | Admin | `Idempotency-Key` | Reverses a successful simulated settlement |

History defaults to 50 rows and caps `limit` at 200. Creation requires a
delivered restaurant suborder backed by a successful Razorpay capture or
confirmed COD collection. Failed and reversed mock transfers return to the
available balance; pending/processing transfers are reserved; successful
mock transfers appear under simulated settled balance. The provider creates
only `test_restaurant_<id>` account identifiers and `mock_...` transfer IDs.
Mutation routes require `SETTLEMENT_MOCK_MODE=true` outside production and
always return `503` in production.
There is no bank-detail collection, live credential use, network transfer
provider, or actual settlement operation.

## Delivery

| Method and path | Access | Request | Success |
|---|---|---|---|
| `POST /api/delivery/assign` | Admin | `{ "order_id": integer, "delivery_boy_id": integer }` | `201`, `{ success, message, deliveryId }` |
| `GET /api/delivery` | Admin | None | `{ success, count, deliveries: [...] }` |
| `GET /api/delivery/my` | Delivery JWT | None | `{ success, count, deliveries: [...] }` assigned to caller |
| `GET /api/delivery/profile` | Delivery JWT | None | `{ success, profile: { id, name, phone, role, delivery_available, created_at } }` |
| `PUT /api/delivery/availability` | Delivery JWT | `{ "is_available": boolean }` | `{ success, is_available }`; cannot enable while assigned an active delivery |
| `GET /api/delivery/:id` | Admin or assigned delivery user | Path `id` | `{ success, delivery }` |
| `PUT /api/delivery/:id/status` | Admin or assigned delivery user | `{ "status": ... }` | `{ success, message }` |

Delivery status values are `Assigned`, `Picked Up`, `On the Way`, `Delivered`,
and `Cancelled`. Allowed transitions are Assigned → Picked Up → On the Way →
Delivered; cancellation is permitted before a terminal state. Online orders
must be paid before they can be marked `Delivered`; only the assigned delivery
user or an admin may update a delivery. Admins use `GET /api/delivery`.

## Reviews and notifications

| Method and path | Access | Request | Success |
|---|---|---|---|
| `POST /api/reviews` | Customer JWT | `{ "order_id": 123, "restaurant_id": 8, "rating": 5, "comment": "Great" }` or `{ "order_id": 123, "food_id": 45, "rating": 5 }` | `201`, `{ success, review_id, order_id }`; target must belong to a delivered suborder |
| `GET /api/reviews/restaurant/:restaurantId` | Public | Path `restaurantId`; optional `page`, `limit` | `{ success, count, total_count, average_rating, reviews: [...] }`; verified delivered orders only |
| `GET /api/reviews/food/:foodId` | Public | Path `foodId`; optional `page`, `limit` | `{ success, count, total_count, average_rating, reviews: [...] }`; verified delivered orders only |
| `GET /api/reviews/my` | JWT | None | `{ success, count, reviews: [...] }` |
| `GET /api/reviews/restaurant/:restaurantId/rating` | Public | Path `restaurantId` | `{ success, rating: { total_reviews, average_rating } }` |
| `GET /api/reviews/food/:foodId/rating` | Public | Path `foodId` | `{ success, rating: { total_reviews, average_rating } }` |
| `PUT /api/reviews/:id` | Owner JWT | `{ "rating": 1..5, "comment"?: string }` | `{ success, message }` |
| `DELETE /api/reviews/:id` | Owner JWT | Path `id` | `{ success, message }` |
| `POST /api/notifications/device-token` | JWT | `{ "token": "<FCM token>", "platform": "android" \| "ios" \| "web" }` | `{ success, message, platform }`; stores token only, sends no push |
| `DELETE /api/notifications/device-token` | JWT | `{ "token": "<FCM token>" }` | `{ success, message }`; removes only the caller's token |
| `POST /api/notifications` | Admin | `{ user_id, title, message, type? }` | `201`, `{ success, message, notificationId }` |
| `GET /api/notifications?limit=20&before_id=123&unread_only=true` | JWT | Optional cursor/filter | `{ success, count, unread_count, next_before_id, notifications }` |
| `GET /api/notifications/unread-count` | JWT | None | `{ success, unread_count }` |
| `GET /api/notifications/:id` | Owner JWT | Path `id` | `{ success, notification }` |
| `PUT /api/notifications/:id/read` | Owner JWT | Path `id` | `{ success, message }` |
| `PUT /api/notifications/read-all` | JWT | None | `{ success, message }` |
| `DELETE /api/notifications/:id` | Owner JWT | Path `id` | `{ success, message }` |
| `DELETE /api/notifications` | JWT | None | `{ success, message }` |

Reviews require a delivered restaurant suborder belonging to the caller. Food
reviews additionally verify that the food was present in that suborder.
Duplicate reviews for the same order and target return `409`; public ratings
include only verified delivered-order reviews. FCM tokens are stored for
future integration but no push provider is called.

The notification list limit is 1–100 (default 20). `before_id` is an exclusive
numeric cursor. Notification creation is restricted to admins and validates
the target user.

## Administration

All `/api/admin` endpoints require an admin JWT.

| Method and path | Request | Success |
|---|---|---|
| `GET /api/admin/dashboard` | None | `{ success, dashboard: { totalUsers, totalRestaurants, totalFoods, totalOrders, totalRevenue } }` |
| `GET /api/admin/financial-summary?from=YYYY-MM-DD&to=YYYY-MM-DD` | Optional date range | `{ success, period, commission_snapshots, refund_summary, payment_summary, settlement_operations_enabled: false }`; read-only report |
| `GET /api/admin/payment-splits` | None | `{ success, split_summary: [{ restaurant_id, status, gross_amount_paise, commission_amount_paise, net_amount_paise, refund_adjustment_paise, discount_amount_paise, delivery_fee_paise, tax_amount_paise, available_earnings_paise }], settlement_operations_enabled: false }`; read-only report |
| `GET /api/admin/users` | None | `{ success, count, users: [...] }` |
| `GET /api/admin/users/:id` | Path `id` | `{ success, user }` |
| `PUT /api/admin/users/:id/role` | `{ "role": "user" \| "admin" \| "restaurant" \| "delivery" }` | `{ success, message }` |
| `DELETE /api/admin/users/:id` | Path `id` | `{ success, message }` |
| `GET /api/admin/orders` | None | `{ success, count, orders: [...] }` |
| `PUT /api/admin/orders/:id/status` | `{ "status": ... }` | `{ success, message }` |
| `POST /api/admin/restaurant-users` | `{ user_id, restaurant_id, access_role: "OWNER" \| "MANAGER" }` | `201`, `{ success, message, restaurant_user_id }` |
| `PUT /api/admin/restaurant-users/:id` | `{ access_role? , is_active? }`; at least one field | `{ success, message }` |
| `DELETE /api/admin/restaurant-users/:id` | Path mapping `id` | Deactivates mapping; `{ success, message }` |

Restaurant earnings and admin financial summaries use recorded per-order
commission snapshots. They do not authorize or perform transfers, settlements,
or commission changes. Checkout rejects commission configuration other than
5% plus ₹5 per restaurant suborder. No live payments, transfers, or
settlements are enabled.

All protected routes return `401` when authentication is missing or invalid and
`403` when the caller lacks the required role or ownership. Validation errors
return `400`, missing resources return `404`, conflicting state or duplicate
operations return `409`, rate limits return `429`, and upstream/configuration
failures may return `5xx`. Error bodies use `{ success: false, message }`;
legacy callback-based APIs may retain their endpoint-specific envelope.

## Known integration boundaries

- Google and OTP routes and mocked-provider tests are present. Real Google
  client IDs and SMS provider credentials must be provisioned by the operator;
  no external provider calls were made during implementation or tests.
- Flutter Web requires an approved CORS origin; the current server does not
  enable cross-origin access unless its exact origin appears in the
  comma-separated `CORS_ALLOWED_ORIGINS` server setting. Wildcard origins are
  rejected. Native Flutter apps do not use browser CORS.
- This documentation does not constitute approval of the staged commission,
  refund, delivery-fee, or tax policies. Production migrations remain gated on
  business approval.
- Sandbox payment verification must be completed later by an authorized
  operator with approved sandbox credentials. Never embed Razorpay secrets in
  Flutter.

## Flutter integration workflow

1. Set the approved `base_url`; never embed database, SMTP, Google server,
   Twilio, JWT, or Razorpay secret credentials in Flutter.
2. Register/login with email/password, Google, or phone OTP. Store the access
   token and rotating refresh token in platform secure storage.
3. Send `Authorization: Bearer <access_token>` on protected calls. On access
   token expiry, call `/api/auth/refresh`, atomically replace both returned
   tokens, and retry the original request once. On logout, revoke the refresh
   token and clear both local tokens.
4. Customer flow: maintain addresses, browse open restaurants/categories/foods,
   update cart/wishlist, then create COD or Razorpay checkout with a stable
   `Idempotency-Key`. Treat server totals as authoritative.
5. Restaurant flow: use an admin-provisioned restaurant mapping, include the
   selected restaurant ID in owner routes, and use only that mapped
   restaurant's menu, order, and read-only earnings APIs.
6. Delivery flow: use the assigned partner account, fetch `/api/delivery/my`,
   then submit only legal lifecycle transitions for the assigned delivery.
7. Admin flow: protect admin tokens as privileged credentials. Dashboard and
   financial reports are read-only; user/role/order and restaurant-user changes
   require explicit operator authorization.
8. Import `MealDash.postman_collection.json` and
   `MealDash.postman_environment.json` for local request examples. Replace
   placeholder variables locally; never commit secrets.

## Migration order and release blockers

The backend's documented incremental migration order is:

1. `razorpay_payment_migration.sql`
2. `20261123_multirestaurant_order_commissions.sql`
3. `20261123_restaurant_users.sql`
4. `20261123_restaurant_order_refunds.sql`
5. `20261127_authentication_features.sql`
6. `20261128_social_otp_auth.sql`
7. `20261204_payment_splits.sql`
8. `20261205_restaurant_settlement_accounting.sql`
9. `20261206_customer_module_completion.sql`

`database.sql` is a base-schema initializer, not an upgrade script. Never run
it against an existing application database. The automated migration harness
uses only disposable loopback schemas. The customer migration adds profile and
account-deletion fields, one-default-address enforcement, banners, device-token
storage, simulated delivery-location fields, verified-review order links, and
order-status timeline events. Do not deploy until the business
commission/refund/tax approvals, production backup and migration review,
SMTP/Google/SMS settings, CORS allowlist, and authorized Razorpay sandbox
verification are complete. No migration in this order has been applied to the
remote database as part of this work.
