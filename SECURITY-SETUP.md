# Flyvis sign-in and security: setup checklist

The code is ready, but four switches live in the Firebase console and only you can flip them.
Nothing is protected until step 3 is done.

## 1. Turn on the sign-in methods
Firebase console → **Authentication → Sign-in method**:
- **Google**: already on.
- **Email/Password**: turn on. Leave "Email link" off.
- **Phone**: turn on. While testing, add a test number under "Phone numbers for testing" (for example +91 99999 00000 with code 123456) so you don't spend real SMS. Firebase's free tier covers a limited number of SMS a day; after that it's billed per message.

Under **Authentication → Settings → Authorized domains**, make sure `localhost` and your live domain are listed.

## 2. Add yourself as the first Super Admin
Firebase console → **Firestore Database → Start collection**:
- Collection ID: `admin_users`
- Document ID: **your work email in lowercase** (for example `zaid@flyvis.com`)
- Fields:
  - `name` (string): your name
  - `role` (string): `Super Admin`
  - `status` (string): `Active`
  - `isOwner` (boolean): `true`

Then open `admin-login.html`. Either use "Continue with Google work account", or choose "Set up your account" to create a password, verify the email it sends you, and sign in.
Add everyone else from the **Admin Team** page. They then use "Set up your account" with the same email.

## 3. Publish the security rules
From the project folder on your Mac (needs the Firebase CLI: `npm install -g firebase-tools`, then `firebase login`):

```
firebase deploy --only firestore:rules,storage
```

This publishes **only** the rules, not the website. Do step 2 first, or you'll lock yourself out of the admin pages.

Optional, to check the rules with Firebase's own emulator before publishing (needs Java):

```
cd tests/rules && npm install && npm test
```

## 4. Clean up
- `admin_users.json` no longer holds passwords, and the old server logins (`/api/admin/login`, `/api/admin/signup`, `/api/admin/users`) are switched off. The backup folders (`backup_r73` and older) still contain the old file with passwords, so delete those copies.
- The old built-in admin passwords (admin123, zaid123, desk123, support123 and the FLYVIS-2026 key) were in the website code, so treat them as public. If any real Firebase account used one of them, change it.

## What's protected after step 3
| Data | Who can read | Who can change |
|---|---|---|
| Visas, flights, card offers, settings | Everyone | Admins |
| A customer's profile and Travel Vault | That customer and admins | That customer |
| Flight bookings | That customer and admins | Customer can create their own; only admins edit |
| Fare alerts, visa applications | That customer and admins | That customer (admins can delete) |
| Arrival cards | Admins (and the owner if signed in) | Anyone can submit; admins update |
| Admin team | Admins | Super Admins only |
| Payments, system settings | Admins | Admins |
| Anything else | Nobody | Nobody |

## Known gaps to plan for
- **Payments.** A booking marked "Paid" is written by the customer's browser. Once real payments go live, confirm them on the server (a Cloud Function that checks with the payment provider) instead.
- **Travel Vault on the device.** Passport scans saved during checkout also stay in that browser's local storage. Moving them to Firebase Storage with per-user rules would be safer on shared computers.
- **Spam.** Anyone can submit an arrival card. Firebase App Check would stop scripted abuse.

## 5. Flyvis Credits (wallet): switching it on
Credits are worked out and stored **only by Cloud Functions**. No browser, not even an admin's, can change a balance.

1. **Blaze plan.** Cloud Functions need the pay-as-you-go plan (Firebase console → ⚙ → Usage and billing). Set a budget alert while you're there.
2. **Publish rules and indexes, then deploy the functions** from the project folder:
   ```
   firebase deploy --only firestore:rules,firestore:indexes
   cd functions && npm install && npm test && cd ..
   firebase deploy --only functions
   ```
   `npm test` runs 17 money tests (double payments, negative balances, reversals, limits). Don't deploy if any fail.
3. **Turn credits on** in the admin → Credits → Settings: choose the share, the maximum per booking and the adjustment limit. Credits stay **off** until you do this.

### How a credit happens
1. Customer pays and the booking appears as "Awaiting booking".
2. Your team checks the payment gateway and clicks **Confirm payment received** (amount + gateway reference). Credits only ever use this confirmed amount.
3. Your team books the ticket and enters the PNR and what we paid the airline.
4. If we paid less, the server adds the customer's share as **pending**. It becomes **available** the day after the flight.
5. If the booking is cancelled while pending, the credit is reversed automatically. If it was already available, it's flagged for a person to review, never taken back automatically.

### Safety built in
- Amounts are whole paise. Balances can't go below zero; a transaction that would is cancelled completely.
- One credit per booking, so retries can't pay twice. Manual adjustments carry a one-time request ID for the same reason.
- Hard server limits: ₹50,000 per booking and ₹25,000 per adjustment, whatever the settings say.
- Every change writes a permanent ledger line (before and after). **Check all balances** rebuilds every wallet from its ledger and reports any mismatch.
- Settings changes, payment confirmations and adjustments go to the activity log. Only Super Admins can change settings or adjust.

### Not built yet: spending credits
Using credits at checkout needs a real, server-confirmed payment flow (the checkout payment step is still a preview). Once payments are connected on the server, spending is added there, in the same transaction that creates the payment order.

### Before launch: check with your lawyer and CA
Customers can't top up or cash out, so this works like a loyalty programme. RBI rules on prepaid wallets are being revised (May 2026 draft), and credits have GST and accounting effects. Get both confirmed before switching credits on for real customers.
