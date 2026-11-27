// Run:  cd functions && node --test test/
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeAlerts, cleanAlerts, cleanRetention, describe } = require('../alerts');
const { makeFake } = require('./fake-firestore');

const DAY = 864e5, NOW = Date.parse('2026-12-01T10:00:00Z');
const iso = d => new Date(NOW - d * DAY).toISOString();
function setup(opts = {}) {
  const f = makeFake(), mails = [], deleted = [];
  const a = makeAlerts({ admin: f.admin, db: f.db, now: () => NOW,
    sendMail: opts.sendMail || (async m => { mails.push(m); }),
    deleteFile: opts.deleteFile || (async p => { deleted.push(p); }) });
  return { ...f, a, mails, deleted };
}
const cfg = (f, v) => f.db.collection('system_settings').doc('alerts').set(v);

/* ---------- alerts ---------- */
test('config: bad emails dropped, switches default on, url must be https', () => {
  const c = cleanAlerts({ emails: ['A@x.com', 'nope', 'a@x.com', 'b@y.in'], adminUrl: 'http://x', from: 'Bad' });
  assert.deepEqual(c.emails, ['a@x.com', 'b@y.in']); assert.equal(c.adminUrl, ''); assert.equal(c.from, ''); assert.equal(c.visa, true);
  assert.equal(cleanAlerts({ adminUrl: 'https://flyvis.com/' }).adminUrl, 'https://flyvis.com');
  assert.deepEqual(cleanRetention({ afterDoneDays: 0, maxDays: 'x', bookingDays: 9999 }), { enabled: true, afterDoneDays: 30, maxDays: 180, bookingDays: 30 });
});
test('the email never carries names, passport or contact details', () => {
  const m = describe('visa', 'abc', { country: 'Schengen', visaType: 'Tourist', ref: 'VA-1', travellerCount: 2, applicantName: 'Zaid K', contact: { email: 'z@x.com', phone: '999' }, travelers: [{ passportNumber: 'P123' }] }, 'https://f.com');
  const all = m.subject + m.text;
  assert.match(all, /Schengen/); assert.match(m.text, /visaapps\/abc/);
  for (const bad of ['Zaid', 'z@x.com', '999', 'P123']) assert.ok(!all.includes(bad), bad);
});
test('visa alert goes to the listed team emails once, even if the event is delivered twice', async () => {
  const s = setup(); await cfg(s, { emails: ['team@x.com'], from: 'alerts@x.com' });
  const d = { country: 'UAE', travellerCount: 1 };
  assert.equal((await s.a.notify('visa', 'v1', d, 'ev1')).sent, true);
  assert.equal((await s.a.notify('visa', 'v1', d, 'ev1')).why, 'duplicate');
  assert.equal(s.mails.length, 1); assert.deepEqual(s.mails[0].to, ['team@x.com']); assert.equal(s.mails[0].from, 'alerts@x.com');
  assert.equal(s.raw('alert_log/ev1').status, 'sent');
});
test('falls back to the team email on the Settings page; no recipient is logged, not an error', async () => {
  const s = setup(); await cfg(s, { from: 'alerts@x.com' });
  await s.db.collection('settings').doc('admin_info').set({ email: 'Hello@Flyvis.com' });
  await s.a.notify('booking', 'b1', { origin: 'DEL', destination: 'DXB' }, 'e1');
  assert.deepEqual(s.mails[0].to, ['hello@flyvis.com']);
  const t = setup(); await cfg(t, {});
  assert.equal((await t.a.notify('arrival', 'c1', {}, 'e2')).why, 'no_recipient'); assert.equal(t.mails.length, 0);
});
test('switched off (all, or one kind) sends nothing and logs nothing', async () => {
  const s = setup(); await cfg(s, { emails: ['t@x.com'], from: 'a@x.com', visa: false });
  assert.equal((await s.a.notify('visa', 'v', {}, 'e1')).why, 'off');
  await cfg(s, { emails: ['t@x.com'], from: 'a@x.com', enabled: false });
  assert.equal((await s.a.notify('booking', 'b', {}, 'e2')).why, 'off');
  assert.equal(s.mails.length, 0); assert.equal(s.raw('alert_log/e1'), undefined);
});
test('a failing mail server is recorded and does not throw (no retry storm)', async () => {
  const s = setup({ sendMail: async () => { throw new Error('smtp down'); } }); await cfg(s, { emails: ['t@x.com'], from: 'a@x.com' });
  const r = await s.a.notify('attention', 'b9', { bookingId: 'FB1' }, 'e9');
  assert.equal(r.why, 'failed'); assert.equal(s.raw('alert_log/e9').status, 'failed'); assert.match(s.raw('alert_log/e9').error, /smtp down/);
});

/* ---------- clean-up ---------- */
const P = (uid, app, n = 1) => `users/${uid}/applications/${app}/doc_f${n}/pp.png`;
async function app(s, id, v) { await s.db.collection('visa_applications').doc(id).set({ userId: 'u1', status: 'Submitted', createdAt: iso(1), travelers: [{ firstName: 'A', storagePath: P('u1', id) }], ...v }); }

test('deletes application copies 30 days after the application is finished, not before', async () => {
  const s = setup();
  await app(s, 'done31', { status: 'Approved', completedAt: iso(31) });
  await app(s, 'done10', { status: 'Approved', completedAt: iso(10) });
  await app(s, 'open', {});
  const r = await s.a.purgeDue();
  assert.deepEqual(s.deleted, [P('u1', 'done31')]); assert.equal(r.applications.cleaned, 1);
  const a = s.raw('visa_applications/done31');
  assert.equal(a.travelers[0].storagePath, ''); assert.equal(a.travelers[0].fileRemoved, true); assert.ok(a.docsRemovedAt);
  assert.equal(a.travelers[0].firstName, 'A'); assert.match(a.history.at(-1).text, /deleted/);
  assert.ok(s.raw('visa_applications/done10').travelers[0].storagePath);
  // a second run does nothing more
  await s.a.purgeDue(); assert.equal(s.deleted.length, 1);
});
test('an application that never finishes is cleared after the maximum days', async () => {
  const s = setup(); await app(s, 'old', { createdAt: iso(181) }); await app(s, 'young', { createdAt: iso(179) });
  await s.a.purgeDue(); assert.deepEqual(s.deleted, [P('u1', 'old')]);
});
test('a re-opened application (status back to in review) is not cleaned on its old finish date', async () => {
  const s = setup(); await app(s, 'x', { status: 'In review', completedAt: iso(60) });
  await s.a.purgeDue(); assert.equal(s.deleted.length, 0);
});
test('never deletes a wallet file or another customer’s path', async () => {
  const s = setup();
  await app(s, 'w', { status: 'Rejected', completedAt: iso(40), travelers: [
    { storagePath: 'users/u1/documents/doc_mine/pp.png' },       // the customer's own wallet copy
    { storagePath: P('someoneElse', 'w') },                       // wrong owner
    { storagePath: P('u1', 'other') },                             // another application
    { storagePath: P('u1', 'w', 2) }] });
  await s.a.purgeDue(); assert.deepEqual(s.deleted, [P('u1', 'w', 2)]);
  assert.equal(s.raw('visa_applications/w').travelers[0].storagePath, 'users/u1/documents/doc_mine/pp.png');
});
test('if a file will not delete, nothing is marked done and it is retried next run', async () => {
  let fail = true; const s = setup({ deleteFile: async () => { if (fail) throw new Error('boom'); } });
  await app(s, 'r', { status: 'Cancelled', completedAt: iso(45) });
  await s.a.purgeDue(); assert.equal(s.raw('visa_applications/r').docsRemovedAt, undefined);
  fail = false; await s.a.purgeDue(); assert.ok(s.raw('visa_applications/r').docsRemovedAt);
});
test('settings: off does nothing; custom days are honoured', async () => {
  const s = setup(); await app(s, 'a', { status: 'Approved', completedAt: iso(8) });
  await s.db.collection('system_settings').doc('retention').set({ enabled: false });
  assert.equal((await s.a.purgeDue()).skipped, true); assert.equal(s.deleted.length, 0);
  await s.db.collection('system_settings').doc('retention').set({ afterDoneDays: 7 });
  await s.a.purgeDue(); assert.equal(s.deleted.length, 1);
});
test('passport copy inside a booking is cleared 30 days after the trip', async () => {
  const s = setup(); const day = d => new Date(NOW - d * DAY).toISOString().slice(0, 10);
  const docs = [{ id: 'doc_1', title: 'Passport', fileData: 'data:image/png;base64,AAA', number: 'P1' }];
  await s.db.collection('flight_bookings').doc('past').set({ travelDate: day(31), documents: docs, status: 'Booked' });
  await s.db.collection('flight_bookings').doc('recent').set({ travelDate: day(5), documents: docs, status: 'Booked' });
  await s.db.collection('flight_bookings').doc('future').set({ travelDate: day(-20), documents: docs, status: 'Booked' });
  await s.db.collection('flight_bookings').doc('cancelled').set({ travelDate: day(-20), status: 'Cancelled', cancelledAt: iso(40), documents: docs });
  const r = await s.a.purgeDue(); assert.equal(r.bookings.cleaned, 2);
  assert.equal(s.raw('flight_bookings/past').documents[0].fileData, null); assert.equal(s.raw('flight_bookings/past').documents[0].number, 'P1');
  assert.ok(s.raw('flight_bookings/recent').documents[0].fileData); assert.ok(s.raw('flight_bookings/future').documents[0].fileData);
  assert.equal(s.raw('flight_bookings/cancelled').documents[0].fileData, null);
});

/* ---------- customer ticket email ---------- */
const bk = v => ({ customer: 'Priya Sharma', email: 'Priya@Example.com', origin: 'DEL', destination: 'DXB', airline: 'IndiGo', flightNumber: '6E 1477', travelDate: '2026-12-06',
  passengerList: [{ title: 'Ms', firstName: 'Priya', lastName: 'Sharma', passportNumber: 'Z1234567' }], fareSecured: 18450, costAtPaymentPaise: 1750000, phone: '9876500011', status: 'Awaiting booking', pnr: '', ...v });
const booked = v => bk({ status: 'Booked', pnr: 'ABC123', ticketNumber: '098-1234567890', ...v });
async function seedBooking(s, before) { await s.db.collection('flight_bookings').doc('b1').set(before); await cfg(s, { emails: ['t@x.com'], from: 'alerts@x.com' }); await s.db.collection('settings').doc('admin_info').set({ email: 'hello@flyvis.com' }); }

test('customer gets one email with the PNR when a booking first becomes Booked; no money, passport or phone in it', async () => {
  const s = setup(); await seedBooking(s, bk());
  const r = await s.a.notifyTicketed('b1', bk(), booked(), 'ev1');
  assert.equal(r.sent, true); assert.equal(s.mails.length, 1);
  const m = s.mails[0]; assert.deepEqual(m.to, ['priya@example.com']); assert.equal(m.from, 'alerts@x.com'); assert.equal(m.replyTo, 'hello@flyvis.com');
  assert.match(m.subject, /DEL to DXB.*ABC123/); assert.match(m.text, /Hi Priya,/); assert.match(m.text, /6 December 2026/); assert.match(m.text, /PNR \(booking reference\): ABC123/);
  assert.match(m.text, /Ms Priya Sharma/); assert.match(m.text, /IndiGo 6E 1477/);
  for (const bad of ['18450', '17500', 'Z1234567', '9876500011', '1750000']) assert.ok(!(m.subject + m.text).includes(bad), bad);
  assert.equal(s.raw('flight_bookings/b1').ticketEmail.status, 'sent');
});
test('no second email: already ticketed before, same event twice, or not yet ticketed', async () => {
  const s = setup(); await seedBooking(s, bk());
  assert.equal((await s.a.notifyTicketed('b1', bk(), bk({ status: 'Booked' }), 'e0')).why, 'not_new');       // Booked but no PNR yet
  assert.equal((await s.a.notifyTicketed('b1', booked(), booked({ adminNotes: 'x' }), 'e1')).why, 'not_new'); // already had it
  await s.a.notifyTicketed('b1', bk(), booked(), 'e2');
  assert.equal((await s.a.notifyTicketed('b1', bk(), booked(), 'e3')).why, 'duplicate');                      // delivered twice
  assert.equal(s.mails.length, 1);
});
test('switch off, no customer address, or mail failure: nothing sent, outcome recorded, no throw', async () => {
  let s = setup(); await seedBooking(s, bk()); await cfg(s, { emails: ['t@x.com'], from: 'a@x.com', customerTicket: false });
  assert.equal((await s.a.notifyTicketed('b1', bk(), booked(), 'e1')).why, 'off'); assert.equal(s.mails.length, 0);
  s = setup(); await seedBooking(s, bk({ email: '' }));
  assert.equal((await s.a.notifyTicketed('b1', bk(), booked({ email: '' }), 'e1')).why, 'no_email'); assert.equal(s.raw('flight_bookings/b1').ticketEmail.status, 'no_email');
  s = setup({ sendMail: async () => { throw new Error('smtp down'); } }); await seedBooking(s, bk());
  assert.equal((await s.a.notifyTicketed('b1', bk(), booked(), 'e1')).why, 'failed'); assert.equal(s.raw('flight_bookings/b1').ticketEmail.status, 'failed');
});
