# Apni Dukaan v1.1 — pre-deployment security review

Scope: source review and local automated tests, not an independent penetration test or approval for public production use.

## Implemented and checked
- Role checks on owner/customer pages and order ownership, CSRF checks, cross-origin POST rejection, parameterized queries, escaped HTML, CSP, no-store and other response headers.
- Production startup rejects missing HTTPS origin, missing Verify configuration, in-memory database and demo mode. Secure cookies and HSTS enabled. HTTPS termination must be configured at the host.
- Sessions now store SHA-256 digests of random tokens instead of bearer tokens; old sessions become invalid. Admin sessions expire after eight hours. Admin can rotate password; all sessions for that account are revoked.
- New customer registration in production requires mobile OTP approval; OTP login restricted to verified mobile identities. Email is optional and remains an unverified password-login alias, not a recovery channel. Pre-existing unverified accounts cannot sign in in production; do not silently mark them verified.
- Signup, OTP and password-change throttling; request-size cap, timeouts, stock/payment constraints and transactional updates.
- Three automated test suites passed: business flow, production startup failure, and simulated Verify integration. The OTP simulation intercepts provider calls in the test process only; no live SMS was sent.
- SQLite online backup helper with integrity check. Host-side scheduling, offsite copy and restore drill remain required.

## Outstanding release gates
1. Connect actual Railway account; attach a persistent volume at /app/data, ensure writable ownership, one replica only, verify restart persistence and HTTPS. Set exact origin and private variables. No hosting account was accessible during this review; no URL exists yet.
2. Configure a live Twilio Verify service, India SMS eligibility and billing. Test signup, login, wrong/expired codes and actual handset delivery with authorized numbers. Verify provider fraud protection and spend limits. No live provider credentials were available.
3. Configure customer recovery and admin MFA/recovery before opening to the public. Email ownership verification is not implemented. For now password changes require the current password, and verified mobile users may sign in with OTP. Owner must keep recovery procedures offline.
4. IP throttle uses direct socket address; behind a reverse proxy it may be shared between users. Configure verified proxy-aware rate limiting and edge abuse protection before public traffic. Add order anti-abuse/idempotency, monitoring and alerts; review load behavior (synchronous SQLite and password hashing).
5. Run a browser/device/accessibility check, external TLS/security scan and independent penetration test; check dependency/base-image vulnerabilities. Establish privacy notice, retention and incident response procedures. Review external product image use.
6. Schedule encrypted offsite backups and test full restoration. Do not store backups on the same volume as the only copy. Do not use demo data with real accounts.

No secrets, customer records or database are bundled. The production startup guard is not evidence of host or provider configuration. Do not expose publicly until these gates are satisfied.

## v1.2 controlled trial exception

`AUTH_MODE=password` explicitly opts into password-only authentication without any SMS provider. Signup/login and role isolation are tested locally, including secure cookies, hashed password, weak password rejection, and mobile_verified remaining 0. Email and phone ownership are not verified; duplicate or impersonated contact identifiers are possible. Limit trial use to trusted customers, manually confirm credit requests, and do not represent this mode as an identity-verified public production launch. No real SMS testing, independent audit, password recovery or admin MFA is claimed. The original OTP mode remains available.
