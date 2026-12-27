# Apni Dukaan — store, inventory & udhaar ledger

A runnable full-stack first version for a local shop, with responsive storefront, owner dashboard, Node.js backend, SQLite database and automated tests. No online payment gateway.

## Features

- Customer: search/browse catalogue, view prices and stock, register/sign in using email or Indian mobile number and password, manage cart, place orders with COD/partial payment/full credit, view own order and payment history.
- Owner: separate restricted dashboard, add/edit/archive products, stock and low-stock alerts, customer/order search, order status, payment receipts and corrections, customer-wise khata and stock movement audit.
- Order line prices are preserved. Amounts are stored in integer paise and calculated on the server. Stock is deducted transactionally on order placement and restored on cancellation before completion.
- Example: ₹1,000 order with ₹300 intended upfront payment requests ₹700 udhaar. Before actual payment the confirmed receipt is ₹0 and outstanding ₹1,000. Once the owner records ₹300, the remaining balance is ₹700; another ₹200 receipt reduces it to ₹500. Credit is a request; the owner decides whether to process it. Reversals are separate ledger entries requiring a reason. No online money is collected.

## Run locally (Mac, Windows, Linux)

1. Install Node.js 22.13 or newer (Node 22 LTS recommended).
2. Extract the project and open a terminal in its directory.
3. Copy `.env.example` to `.env` and edit `STORE_NAME`, `ADMIN_EMAIL`, `ADMIN_MOBILE` and `ADMIN_PASSWORD` (12–128 characters; choose a unique password). The initial administrator is created only when no admin exists. Do not use the sample password on a real server.
4. Run:

   ```sh
   node --env-file=.env server.mjs
   ```

5. Open `http://localhost:3000`. Owner login is at `/login` (redirects to `/admin`); customers register at `/register`.

No npm package installation is needed. SQLite creates `data/dukaan.sqlite` automatically. Use `DEMO_DATA=true` only to populate an empty database with eight fictional demonstration products; keep it false for actual inventory.

## Business rules and scope

- Only the admin can confirm or reverse actual payments. Payments cannot exceed the order's balance; reversals cannot exceed recorded receipts. Reverse all confirmed payments before cancelling. Completed orders cannot be cancelled in this version.
- Outstanding totals include unpaid COD as well as credit. For a single payment covering multiple orders, record the relevant portion against each order.
- Stock uses whole packs/units (e.g. 1 kg, 500 g). Product photos currently accept optional HTTPS image URLs, with a placeholder if absent.
- The first version tracks orders placed via the website. Dedicated walk-in/POS sale entry, direct photo uploads, fractional quantities, GST invoices, profit/expense accounting, returns after completion and exports are not included.

## Optional SMS OTP login

The password-based login works without an external account. For OTP, create a Twilio Verify service and set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_VERIFY_SERVICE_SID` in the server environment. Customers with registered Indian mobile numbers can then request and verify a real SMS code. Owner OTP is disabled. OTP is optional and does not verify phone or email ownership at initial registration. No fake OTP is sent. Real SMS delivery, account setup, eligibility in India and billing must be tested after connecting a provider. Password-reset email is not implemented; arrange secure account recovery before public launch.

Official docs: https://www.twilio.com/docs/verify/api/verification and https://www.twilio.com/docs/verify/api/verification-check.

## Deploy with Docker / Railway

This project is not yet publicly hosted. Use a single app instance with a persistent volume:

```sh
docker build -t apni-dukaan .
docker volume create dukaan-data
docker run --rm -p 3000:3000 --env-file .env -e DB_PATH=/app/data/dukaan.sqlite -v dukaan-data:/app/data apni-dukaan
```

For Railway or an equivalent Docker host: create a private source repository, create a service from the repository, attach a persistent volume mounted at `/app/data`, and set `DB_PATH=/app/data/dukaan.sqlite` plus your private environment variables. Ensure the volume is writable by the container user. Generate a public HTTPS domain; set `PUBLIC_URL` to its exact origin and `COOKIE_SECURE=true`. Use `/health` for a health check. Never commit `.env` or credentials. For local HTTP omit `PUBLIC_URL` and secure cookies. Configure automated database backups and test restoration before storing business data. Node's SQLite module on Node 22 may show an experimental warning. For larger deployments consider PostgreSQL, distributed rate limiting and a formal security review. This is a working first version, not an audited production system. Verified signup, password recovery, owner password rotation, privacy/retention policies, backup/restore, monitoring and load testing should be completed before a real public launch.

## Run tests

```sh
npm test
```

Integration test creates a temporary database and runs the actual HTTP server, testing login, registration, access restrictions, CSRF, order ownership, COD/partial/full credit, stock deduction and cancellation, payment limits, reversals, historical price preservation. SMS delivery is not tested.

## Structure

- `server.mjs` — HTTP backend, server-rendered views, database schema, access control and transaction logic.
- `public/style.css` — responsive frontend; `public/app.js` — cart, checkout and client interactions.
- `test/flows.test.mjs` — integration test.
- `.env.example` — setup; `Dockerfile` — container build.
- Tables: `users`, `sessions`, `products`, `orders`, `order_items`, `payments`, `stock_log`.

Password hashes use scrypt with random salts. Sessions are server-side with HTTP-only SameSite cookies, and authenticated modifications require CSRF tokens. Owner credentials are not embedded in the frontend.

## v1.1 pre-deployment hardening (supersedes earlier production/OTP notes)

Set `NODE_ENV=production`, `DB_PATH=/app/data/dukaan.sqlite`, `PUBLIC_URL` (exact HTTPS origin, no trailing slash), all three Twilio Verify variables, and real owner email/unique password (16+ characters on first run). Set `DEMO_DATA=false`. Production rejects missing prerequisites. Production signup now requires SMS verification and a 12+ character password; email is optional and not ownership-verified. OTP login is restricted to verified mobiles. For an existing local database, old sessions are invalidated and old unverified customers must be reviewed; use a fresh database for a new shop. Admin password rotation is available in Security. See SECURITY-REVIEW.md for release gates.

`railway.toml` configures Docker build and health check; the owner must attach a persistent volume and set private variables in Railway. Create a private service first, configure its assigned HTTPS origin and variables, then deploy. Do not use sample credentials. Use a single replica. The application does not ship a live hosting account or OTP credentials.

For a consistent SQLite snapshot (Node 22.13+), use `DB_PATH=/app/data/dukaan.sqlite node scripts/backup.mjs /secure/backup/directory`. Schedule encrypted offsite copies and test recovery separately. The backup folder should not be publicly served. See SECURITY-REVIEW.md before accepting real customer orders.

## v1.2 password-only controlled trial

Set `AUTH_MODE=password` and `REQUIRE_VERIFIED_SIGNUP=false` to explicitly disable SMS signup and login, even if Verify credentials exist. Production still requires an exact HTTPS origin, persistent DB, no demo data, and strong initial owner credentials. Customers register using email or mobile as a login identifier and a password of at least 12 characters; mobile is optional when email is supplied. Passwords are hashed and validated against the database. Contact ownership is not verified; do not treat these customers as verified credit identities. No SMS is sent or billed. The default mode still requires Verify credentials for production. Use this mode only for controlled trials with known customers; no password recovery or admin MFA is implemented. Other release gates in SECURITY-REVIEW.md still apply. Run npm test for the added password-only test.

## v1.3 customer experience and receipts
Customer pages use a separate responsive storefront style with reduced-motion support. Order details link to a downloadable self-contained HTML receipt and a print-ready view; use the browser's Print / Save PDF option for PDF. Admin Orders has a print report for all currently matching orders with item and payment details. Receipts are access-controlled and reflect actual recorded payments, not tax invoices. Optional transactional order email uses Resend's API: configure RESEND_API_KEY (sending only), ORDER_EMAIL_FROM (verified sender), ORDER_EMAIL_ALLOWED_RECIPIENTS (comma-separated consenting, known trial addresses). Email is opt-in and unavailable for non-allowlisted accounts. No mail is sent by default. Provider acceptance is not delivery confirmation; failures never roll back an order. Public rollout requires customer email ownership verification and abuse controls.
## Separate admin and customer sessions
Use `/admin/login` for admin and `/login` for customers. Each role has its own HttpOnly cookie, CSRF token, and logout. Old sessions require signing in again. Separate shops still require separate deployments and databases.

## Store staff administration
The original administrator is the protected owner. The Admins screen and GET/POST `/api/admin/admins`, POST `/api/admin/admins/:id/status` allow only the owner to list, create and enable/disable staff. Mutations require the owner's session CSRF token and current password. Passwords are hashed; disabled staff lose sessions. Changes are recorded in `admin_audit`. Staff share the same shop database, not isolated stores. For unrelated customers buying the software, separate deployment/database per store is required until tenant isolation is implemented and tested.

## Seller Hub V2

Open `/v2/admin` with the existing admin session. V1 routes remain available. Both versions share products, orders, inventory, payments and accounts. V2 provides SKU-based listings, inventory health, filtered inventory, bulk quantity updates, product-related order actions and SKU revision audit. A pack-size change creates a replacement listing; the original SKU is archived without rewriting order items. Confirm actual physical stock allocation: keep old stock separately, or retire old available stock and record a recount for the new pack. Cancellation returns remain on the original SKU (including archived SKUs), so reconcile those goods separately. No external marketplace integration or automated physical conversions. V1 unit-change safeguard remains. V2 stock updates use a state fingerprint to reject stale edits. No production data migration rewrites existing products/orders.

## Google customer sign-in (optional)

Configure a Google Auth Platform OAuth Web application with basic openid/email/profile scopes. Set PUBLIC_URL to the exact HTTPS site origin and add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET as private Railway service variables (never commit credentials). Authorized redirect URI: https://apni-dukaan-production.up.railway.app/auth/google/callback. Public privacy page: /privacy/google. In external Testing mode, add test users; publish the OAuth app for public access subject to Google's branding/policy requirements. Existing customer profiles must explicitly connect Google via My account with the current password; matching email alone never links accounts. Google-only new customers use Google sign-in. Admin/password/WhatsApp login unchanged; mobile verification policy is not bypassed. No Google access or refresh tokens stored. OAuth uses signed ID token verification, nonce, state, browser-bound HttpOnly cookie and PKCE. Browser flow only; embedded Android WebViews require a separate native integration. Without both credentials, the customer Google option is disabled.
