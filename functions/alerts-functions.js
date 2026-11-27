/**
 * Cloud Functions for team alerts and document clean-up (logic in alerts.js).
 * Needs the Blaze plan, plus one secret:  firebase functions:secrets:set SMTP_URL
 *   SMTP_URL looks like  smtps://USER:PASSWORD@smtp.yourprovider.com:465   (kept on the server, never in the web page)
 * Deploy:  firebase deploy --only functions
 */
'use strict';
const admin = require('firebase-admin');
const { onDocumentCreated, onDocumentUpdated, onDocumentWritten } = require('firebase-functions/v2/firestore');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { defineSecret } = require('firebase-functions/params');
const { makeAlerts } = require('./alerts');

if (!admin.apps.length) admin.initializeApp();
const db = admin.firestore();
const REGION = 'asia-south1';
const SMTP_URL = defineSecret('SMTP_URL');

async function sendMail({ to, from, replyTo, subject, text }) {
  if (!from) throw new Error('No "send from" address is set in Settings');
  const nodemailer = require('nodemailer');   // loaded only when an email is actually sent
  const tx = nodemailer.createTransport(SMTP_URL.value());
  await tx.sendMail({ from, to: to.join(', '), subject, text, ...(replyTo ? { replyTo } : {}) });
}
const alerts = makeAlerts({ admin, db, sendMail, deleteFile: p => admin.storage().bucket().file(p).delete({ ignoreNotFound: true }) });
const opts = { region: REGION, secrets: [SMTP_URL] };

exports.alertVisaApplication = onDocumentCreated({ ...opts, document: 'visa_applications/{id}' }, e =>
  alerts.notify('visa', e.params.id, e.data && e.data.data(), e.id));
exports.alertNewBooking = onDocumentCreated({ ...opts, document: 'flight_bookings/{id}' }, e =>
  alerts.notify('booking', e.params.id, e.data && e.data.data(), e.id));
exports.alertArrivalCard = onDocumentCreated({ ...opts, document: 'arrival_cards/{id}' }, e =>
  alerts.notify('arrival', e.params.id, e.data && e.data.data(), e.id));
// The engine's working record is team-only (flight_bookings/{id}/team/engine, 27 Nov 2026), so the alert watches it.
// New name (was alertBookingAttention): Firebase can't change an existing function's trigger in place.
exports.alertEngineAttention = onDocumentWritten({ ...opts, document: 'flight_bookings/{id}/team/engine' }, async e => {
  const b = e.data && e.data.before && e.data.before.exists ? e.data.before.data() : null;
  const a = e.data && e.data.after && e.data.after.exists ? e.data.after.data() : null;
  const was = b && b.state, now = a && a.state;
  if (now !== 'needs_attention' || was === 'needs_attention') return null;
  const booking = await db.collection('flight_bookings').doc(e.params.id).get();
  return alerts.notify('attention', e.params.id, booking.exists ? booking.data() : {}, e.id);
});

/* The customer's "your ticket is booked" email, the first time a booking becomes Booked with a PNR. */
exports.emailCustomerTicket = onDocumentUpdated({ ...opts, document: 'flight_bookings/{id}' }, e =>
  alerts.notifyTicketed(e.params.id, e.data && e.data.before.data(), e.data && e.data.after.data(), e.id));

/* Every day at 03:30 India time: delete passport copies that are past their retention period. */
exports.retentionPurge = onSchedule({ schedule: 'every day 03:30', region: REGION, timeZone: 'Asia/Kolkata' }, async () => {
  console.log('retention', JSON.stringify(await alerts.purgeDue()));
});
