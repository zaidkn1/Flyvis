// Checks firestore.rules with Firebase's own emulator. Run from this folder:  npm install && npm test
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, collectionGroup, getDocs, query, where } from 'firebase/firestore';

let env;
const ADMIN = { email: 'boss@flyvis.com', email_verified: true };
const DESK = { email: 'desk@flyvis.com', email_verified: true };
before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-flyvis', firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 } });
});
after(async () => env?.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'admin_users/boss@flyvis.com'), { name: 'Boss', role: 'Super Admin', status: 'Active', isOwner: true });
    await setDoc(doc(db, 'admin_users/desk@flyvis.com'), { name: 'Desk', role: 'Ticketing Desk', status: 'Active' });
    await setDoc(doc(db, 'admin_users/paused@flyvis.com'), { name: 'Paused', role: 'Super Admin', status: 'Passive' });
    await setDoc(doc(db, 'flight_bookings/b1'), { userId: 'alice', amount: 100 });
    await setDoc(doc(db, 'flight_bookings/b2'), { userId: 'bob', amount: 200 });
    await setDoc(doc(db, 'users/alice'), { name: 'Alice' });
    await setDoc(doc(db, 'visas/thailand'), { country: 'Thailand' });
  });
});
const as = (uid, token) => env.authenticatedContext(uid, token).firestore();
const anon = () => env.unauthenticatedContext().firestore();

test('strangers cannot read the admin team or bookings', async () => {
  await assertFails(getDocs(collection(anon(), 'admin_users')));
  await assertFails(getDoc(doc(anon(), 'admin_users/boss@flyvis.com')));
  await assertFails(getDocs(collection(anon(), 'flight_bookings')));
  await assertFails(getDoc(doc(anon(), 'users/alice')));
});
test('anyone can read the public visa catalogue, only admins edit it', async () => {
  await assertSucceeds(getDoc(doc(anon(), 'visas/thailand')));
  await assertFails(setDoc(doc(as('alice', { email: 'a@x.com', email_verified: true }), 'visas/thailand'), { country: 'X' }));
  await assertSucceeds(setDoc(doc(as('d', DESK), 'visas/thailand'), { country: 'Thailand' }));
});
test('customers see only their own bookings and profile', async () => {
  const alice = as('alice', { email: 'a@x.com', email_verified: true });
  await assertSucceeds(getDocs(query(collection(alice, 'flight_bookings'), where('userId', '==', 'alice'))));
  await assertFails(getDocs(collection(alice, 'flight_bookings')));
  await assertFails(getDoc(doc(alice, 'flight_bookings/b2')));
  await assertSucceeds(getDoc(doc(alice, 'users/alice')));
  await assertFails(getDoc(doc(alice, 'users/bob')));
  await assertSucceeds(setDoc(doc(alice, 'flight_bookings/b3'), { userId: 'alice' }));
  await assertFails(setDoc(doc(alice, 'flight_bookings/b4'), { userId: 'bob' }));
  await assertFails(updateDoc(doc(alice, 'flight_bookings/b1'), { amount: 1 }));
});
test('phone-only customers (no email) still work', async () => {
  const phone = as('alice', { phone_number: '+919876543210' });
  await assertSucceeds(getDoc(doc(phone, 'users/alice')));
  await assertFails(getDocs(collection(phone, 'admin_users')));
});
test('admins can read everything operational; desk staff cannot manage the team', async () => {
  await assertSucceeds(getDocs(collection(as('d', DESK), 'flight_bookings')));
  await assertSucceeds(getDocs(collection(as('d', DESK), 'admin_users')));
  await assertFails(setDoc(doc(as('d', DESK), 'admin_users/new@flyvis.com'), { name: 'N', role: 'Super Admin', status: 'Active' }));
  await assertFails(updateDoc(doc(as('d', DESK), 'admin_users/desk@flyvis.com'), { role: 'Super Admin' }));
});
test('super admins manage the team but cannot remove or create owners', async () => {
  const boss = as('b', ADMIN);
  await assertSucceeds(setDoc(doc(boss, 'admin_users/new@flyvis.com'), { name: 'N', role: 'Visa Admin', status: 'Active' }));
  await assertFails(deleteDoc(doc(boss, 'admin_users/boss@flyvis.com')));
  await assertSucceeds(deleteDoc(doc(boss, 'admin_users/desk@flyvis.com')));
});
test('unverified or paused accounts are not admins', async () => {
  await assertFails(getDocs(collection(as('x', { email: 'desk@flyvis.com', email_verified: false }), 'flight_bookings')));
  await assertFails(getDocs(collection(as('p', { email: 'paused@flyvis.com', email_verified: true }), 'flight_bookings')));
});
test('admins may stamp their own last login, nothing else', async () => {
  const desk = as('desk-uid', DESK);
  await assertSucceeds(updateDoc(doc(desk, 'admin_users/desk@flyvis.com'), { lastLogin: 'now', uid: 'desk-uid' }));
  await assertFails(updateDoc(doc(desk, 'admin_users/desk@flyvis.com'), { lastLogin: 'now', status: 'Active', role: 'Super Admin' }));
});
test('arrival cards: anyone can send one, nobody else can read it', async () => {
  await assertSucceeds(setDoc(doc(anon(), 'arrival_cards/c1'), { status: 'Pending', name: 'A' }));
  await assertFails(setDoc(doc(anon(), 'arrival_cards/c2'), { status: 'Approved' }));
  await assertFails(getDoc(doc(anon(), 'arrival_cards/c1')));
  await assertSucceeds(getDoc(doc(as('d', DESK), 'arrival_cards/c1')));
});
test('unknown collections are closed', async () => {
  await assertFails(getDoc(doc(as('d', DESK), 'secrets/x')));
});

// ---------- Flyvis Credits ----------
test('wallets are read-only from every browser, including admins', async () => {
  await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), 'wallets/alice'), { available: 100, pending: 0 }); });
  const alice = as('alice', { email: 'a@x.com', email_verified: true });
  await assertSucceeds(getDoc(doc(alice, 'wallets/alice')));
  await assertFails(getDoc(doc(as('bob', { email: 'b@x.com', email_verified: true }), 'wallets/alice')));
  await assertFails(setDoc(doc(alice, 'wallets/alice'), { available: 999999, pending: 0 }));
  await assertFails(setDoc(doc(alice, 'wallets/alice/ledger/x'), { deltaAvailable: 999999 }));
  await assertFails(setDoc(doc(as('b', ADMIN), 'wallets/alice'), { available: 999999, pending: 0 }));
  await assertFails(setDoc(doc(as('b', ADMIN), 'wallet_settings/config'), { enabled: true, sharePercent: 100 }));
  await assertFails(setDoc(doc(alice, 'wallet_credits/b1'), { uid: 'alice', amountPaise: 999999 }));
});
test('customers cannot create a booking that is already booked or paid', async () => {
  const alice = as('alice', { email: 'a@x.com', email_verified: true });
  await assertSucceeds(setDoc(doc(alice, 'flight_bookings/ok1'), { userId: 'alice', status: 'Awaiting booking', pnr: '', ticketingStatus: 'Pending', amount: 5000 }));
  await assertFails(setDoc(doc(alice, 'flight_bookings/f1'), { userId: 'alice', status: 'Booked', pnr: 'AB12CD' }));
  await assertFails(setDoc(doc(alice, 'flight_bookings/f2'), { userId: 'alice', status: 'Awaiting booking', pnr: '', paymentVerified: { amountPaise: 9999999 } }));
  await assertFails(setDoc(doc(alice, 'flight_bookings/f3'), { userId: 'alice', status: 'Awaiting booking', pnr: '', bookedFare: 1 }));
});
test('payment confirmation can only come from the server', async () => {
  await assertFails(updateDoc(doc(as('d', DESK), 'flight_bookings/b1'), { paymentVerified: { amountPaise: 100 } }));
  // "Booked" and its ticket and money fields only come from the server too (markBooked / booking engine, 27 Nov 2026)
  await assertFails(updateDoc(doc(as('d', DESK), 'flight_bookings/b1'), { pnr: 'AB12CD', status: 'Booked' }));
  await assertFails(updateDoc(doc(as('d', DESK), 'flight_bookings/b1'), { status: 'Booked' }));
  for (const k of ['pnr', 'ticketNumber', 'bookedFarePaise', 'customerSavingPaise', 'priceAtPayment', 'engine']) {
    await assertFails(updateDoc(doc(as('d', DESK), 'flight_bookings/b1'), { [k]: 1 }));
  }
  await assertFails(setDoc(doc(as('d', DESK), 'flight_bookings/new1'), { userId: 'alice', status: 'Booked' }));
  // admins still add notes and cancel
  await assertSucceeds(updateDoc(doc(as('d', DESK), 'flight_bookings/b1'), { adminNotes: 'called the customer' }));
  await assertSucceeds(updateDoc(doc(as('d', DESK), 'flight_bookings/b1'), { status: 'Cancelled', ticketingStatus: 'Cancelled' }));
});
test('team-only booking records: customers never read them, only the server writes money', async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'flight_bookings/b1/team/money'), { priceAtPayment: { costPaise: 1296950, markupPaise: 50000, customerPricePaise: 1346950 } });
    await setDoc(doc(db, 'flight_bookings/b1/team/engine'), { state: 'needs_attention', history: [{ price: 12969.5 }] });
  });
  const alice = as('alice', { email: 'a@x.com', email_verified: true });
  await assertFails(getDoc(doc(alice, 'flight_bookings/b1/team/money')));      // the owner of the booking still can't
  await assertFails(getDoc(doc(alice, 'flight_bookings/b1/team/engine')));
  await assertSucceeds(getDoc(doc(as('d', DESK), 'flight_bookings/b1/team/money')));
  await assertFails(setDoc(doc(as('b', ADMIN), 'flight_bookings/b1/team/money'), { priceAtPayment: { costPaise: 1 } }));
  await assertFails(updateDoc(doc(as('b', ADMIN), 'flight_bookings/b1/team/money'), { bookedFarePaise: 1 }));
  // admins may pause, approve or ask the engine to check again; nothing else
  await assertSucceeds(updateDoc(doc(as('d', DESK), 'flight_bookings/b1/team/engine'), { paused: true, pausedBy: 'desk@flyvis.com', pausedAt: 1 }));
  await assertSucceeds(updateDoc(doc(as('d', DESK), 'flight_bookings/b1/team/engine'), { state: 'watching', nextCheckAt: 0, attention: null }));
  await assertFails(updateDoc(doc(as('d', DESK), 'flight_bookings/b1/team/engine'), { state: 'booked' }));
  await assertFails(updateDoc(doc(as('d', DESK), 'flight_bookings/b1/team/engine'), { history: [] }));
  await assertFails(updateDoc(doc(alice, 'flight_bookings/b1/team/engine'), { paused: true }));
  // the admin page's listeners across all bookings (needs-you alert, Engine paused label)
  await assertSucceeds(getDocs(query(collectionGroup(as('d', DESK), 'team'), where('state', '==', 'needs_attention'))));
  await assertFails(getDocs(query(collectionGroup(alice, 'team'), where('state', '==', 'needs_attention'))));
});
