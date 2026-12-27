# WhatsApp sign-in

The store owner can open /admin/whatsapp and run the simulation without any provider. Demo codes only work on that screen in that owner session.

For delivery, configure WA_PHONE_NUMBER_ID, WA_TOKEN (sealed), WA_GRAPH_VERSION (include the v prefix), WA_TEMPLATE and WA_LANGUAGE (defaults to en_US) in Railway. Use a Meta authentication template with a copy-code button and 5 minute expiry. Test with your own number from the owner panel. Meta receives the recipient, template details and code directly. The original project runs no part of this service.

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
