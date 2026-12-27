# WhatsApp sign-in

The store owner can open /admin/whatsapp and run the simulation without any provider. Demo codes only work on that screen in that owner session.

## Baileys

The default when Cloud API credentials are absent is Baileys. Set WA_PROVIDER=baileys to choose it explicitly. No Meta Cloud API token is needed. Use a dedicated secondary WhatsApp account. This is an unofficial linked device, with access to account messages and risk of account restrictions. Only request codes for numbers you control.

1. Sign in as the store owner and open /admin/whatsapp. Enter the Indian sender number and current owner password. Select Get pairing code.
2. On that phone open Linked devices, Link a device, then Link with phone number instead. Enter the private pairing code. Refresh status until Connected.
3. Enter your other WhatsApp number, send the test and verify the six-digit code. This test does not create a customer session.
4. To revoke access use Disconnect WhatsApp and check Linked devices on the phone. Remove any remaining link there.

Use one service instance with a private persistent volume. The .wa-device directory beside DB_PATH contains sensitive SQLite device credentials. Restrict volume and backup access. The shop database export excludes it. Pairing and delivery run in this service. No OpenWA server, remote version lookup or Cloud API fallback is used in Baileys mode. The app disables history sync and does not register chat handlers.

## Optional Cloud API

For WA_PROVIDER=meta, configure WA_PHONE_NUMBER_ID, WA_TOKEN (sealed), WA_GRAPH_VERSION (include the v prefix), WA_TEMPLATE and WA_LANGUAGE (defaults to en_US) in Railway. Use a Meta authentication template with a copy-code button and 5 minute expiry. Test with your own number from the owner panel. Meta receives the recipient, template details and code directly. The original project runs no part of this service.

## Optional customer login (either provider)

Leave AUTH_MODE=password and set WA_CUSTOMER_LOGIN=true after confirming delivery. Customers with a registered mobile can sign in with their password and enroll from My account. Turn the flag off to disable customer WhatsApp login. SMS verified signup mode remains separate.

Single process only. Codes expire after 5 minutes or 5 incorrect attempts. Restarting clears pending codes and rate limits. No code is logged by the module.

## Attribution

Meta template payload adapted from OpenWA-OTP (UmangSattawan).

MIT License

Copyright (c) 2026 UmangSattawan

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
