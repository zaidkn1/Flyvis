/**
 * Team alerts and document clean-up (14 Nov 2026).
 *
 * Alerts: an email to the team when a visa application, a booking or an arrival card arrives, or when the
 * booking engine needs a person. The email carries NO passport or contact details: only what happened and a
 * reference, so nothing sensitive sits in anyone's inbox. Recipients and switches live in system_settings/alerts
 * (edited on the admin Settings page).
 *
 * Clean-up: passport copies sent with a visa application live in users/{uid}/applications/{appId}/ and are deleted a set
 * number of days after the application is finished (or after a maximum number of days), and the passport copy
 * stored inside a booking record is cleared a set number of days after the trip. Wallet files (users/{uid}/documents/)
 * belong to the customer and are never touched here. Settings live in system_settings/retention.
 */
'use strict';

const DAY = 86400000;
const EMAIL_RE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]{2,}$/;

const DEFAULT_ALERTS = { enabled: true, emails: [], visa: true, booking: true, attention: true, arrival: true, customerTicket: true, adminUrl: '', from: '' };
const DEFAULT_RETENTION = { enabled: true, afterDoneDays: 30, maxDays: 180, bookingDays: 30 };
const DONE_RE = /^(approved|rejected|cancelled)$/i;

const asInt = (v, lo, hi, dflt) => { const n = Number(v); return Number.isInteger(n) && n >= lo && n <= hi ? n : dflt; };

function cleanAlerts(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const emails = [...new Set((Array.isArray(r.emails) ? r.emails : []).map(e => String(e || '').trim().toLowerCase()).filter(e => EMAIL_RE.test(e)))].slice(0, 10);
  const url = String(r.adminUrl || '').trim();
  return {
    enabled: r.enabled !== false, emails,
    visa: r.visa !== false, booking: r.booking !== false, attention: r.attention !== false, arrival: r.arrival !== false, customerTicket: r.customerTicket !== false,
    from: EMAIL_RE.test(String(r.from || '').trim()) ? String(r.from).trim().toLowerCase() : '',
    adminUrl: /^https:\/\/[^\s]+$/.test(url) ? url.replace(/\/+$/, '') : ''
  };
}
function cleanRetention(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    enabled: r.enabled !== false,
    afterDoneDays: asInt(r.afterDoneDays, 1, 365, DEFAULT_RETENTION.afterDoneDays),
    maxDays: asInt(r.maxDays, 7, 730, DEFAULT_RETENTION.maxDays),
    bookingDays: asInt(r.bookingDays, 1, 365, DEFAULT_RETENTION.bookingDays)
  };
}

const ms = v => {
  if (!v) return null;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v.toDate === 'function') return v.toDate().getTime();
  const t = typeof v === 'number' ? v : Date.parse(v);
  return Number.isFinite(t) ? t : null;
};
const travelTime = b => {
  const d = String(b && b.travelDate || '');
  const t = /^\d{4}-\d{2}-\d{2}$/.test(d) ? Date.parse(d + 'T23:59:59+05:30') : Date.parse(d);
  return Number.isFinite(t) ? t : null;
};
const clip = (s, n) => String(s == null ? '' : s).replace(/[\r\n]+/g, ' ').slice(0, n);

/** The words of each alert. Only non-sensitive facts. */
function describe(kind, id, d, adminUrl) {
  const data = d || {};
  const link = page => adminUrl ? `\n\nOpen it: ${adminUrl}/admin.html#${page}/${encodeURIComponent(id)}` : '\n\nOpen the Flyvo admin to see it.';
  if (kind === 'visa') {
    const n = Number(data.travellerCount) || (Array.isArray(data.travelers) ? data.travelers.length : 1);
    return { subject: `New visa application: ${clip(data.country || 'visa', 40)}${data.ref ? ' (' + clip(data.ref, 20) + ')' : ''}`,
      text: `A customer sent a visa application for ${clip(data.country || 'a country', 40)}, ${clip(data.visaType || 'visa', 60)}, ${n} traveller${n === 1 ? '' : 's'}.${link('visaapps')}` };
  }
  if (kind === 'booking') {
    const route = data.origin && data.destination ? `${clip(data.origin, 10)} to ${clip(data.destination, 10)}` : 'a flight';
    return { subject: `New booking: ${route}${data.travelDate ? ' on ' + clip(data.travelDate, 12) : ''}`,
      text: `A customer secured a fare for ${route}${data.travelDate ? ' on ' + clip(data.travelDate, 12) : ''}. It is waiting for the team to book the ticket.${link('bookings')}` };
  }
  if (kind === 'attention') {
    return { subject: `Booking needs a person${data.bookingId ? ': ' + clip(data.bookingId, 30) : ''}`,
      text: `The automatic booking engine stopped on a booking and needs the team to look at it.${link('bookings')}` };
  }
  if (kind === 'arrival') {
    return { subject: `New arrival card${data.country ? ': ' + clip(data.country, 40) : ''}`,
      text: `A customer asked for an arrival card${data.country ? ' for ' + clip(data.country, 40) : ''}.${link('arrival')}` };
  }
  return null;
}

/** The email a customer gets once their ticket is booked. No fare amounts and no passport or contact details. */
function ticketEmail(b, teamEmail) {
  const first = clip((String(b.customer || b.passengerName || '').trim().split(/\s+/)[0]) || 'there', 40);
  const route = b.origin && b.destination ? `${clip(b.origin, 10)} to ${clip(b.destination, 10)}` : 'your flight';
  const when = (() => { const d = String(b.travelDate || ''); const t = /^\d{4}-\d{2}-\d{2}$/.test(d) ? Date.parse(d + 'T12:00:00Z') : NaN; return Number.isFinite(t) ? new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : clip(d, 20); })();
  const pax = (Array.isArray(b.passengerList) ? b.passengerList : []).map(p => clip([p && p.title, p && p.firstName, p && p.lastName].filter(Boolean).join(' '), 60)).filter(Boolean);
  const flight = [b.airline, b.flightNumber].filter(Boolean).map(x => clip(x, 30)).join(' ');
  const lines = [`Hi ${first},`, '', `Good news: your flight ${route}${when ? ' on ' + when : ''} is booked.`, '',
    `PNR (booking reference): ${clip(b.pnr, 12)}`];
  if (flight) lines.push(`Flight: ${flight}`);
  if (pax.length) lines.push(`Travellers: ${pax.join(', ')}`);
  if (b.ticketNumber) lines.push(`Ticket number: ${clip(b.ticketNumber, 60)}`);
  lines.push('', 'What to do next:', '- Keep this PNR handy. You can use it with your last name to manage the booking or check in on the airline’s website.',
    '- Carry the passport you used for this booking. Check the airline’s baggage and check-in rules before you fly.');
  if (teamEmail) lines.push(`- Questions? Just reply to this email or write to ${teamEmail}.`);
  lines.push('', 'Have a great trip,', 'Team Flyvo');
  return { subject: `Your Flyvo flight ${route} is booked (PNR ${clip(b.pnr, 12)})`, text: lines.join('\n') };
}
const ticketed = b => !!b && String(b.pnr || '').trim() !== '' && /^booked$/i.test(String(b.status || ''));

function makeAlerts({ admin, db, sendMail, deleteFile, now }) {
  const clock = now || (() => Date.now());
  const FV = admin.firestore.FieldValue;

  async function config(name, clean, extra) {
    let raw = null;
    try { const s = await db.collection('system_settings').doc(name).get(); raw = s.exists ? s.data() : null; } catch (e) { console.error('config', name, e && e.message); }
    return clean(raw, extra);
  }
  async function recipients(cfg) {
    if (cfg.emails.length) return cfg.emails;
    try {
      const s = await db.collection('settings').doc('admin_info').get();
      const e = s.exists ? String(s.data().email || '').trim().toLowerCase() : '';
      return EMAIL_RE.test(e) ? [e] : [];
    } catch (e) { return []; }
  }

  /** Sends one alert. `eventId` makes it safe against the platform delivering the same event twice. */
  async function notify(kind, id, data, eventId) {
    const cfg = await config('alerts', cleanAlerts);
    if (!cfg.enabled || !cfg[kind]) return { sent: false, why: 'off' };
    const msg = describe(kind, id, data, cfg.adminUrl); if (!msg) return { sent: false, why: 'unknown' };
    const logRef = db.collection('alert_log').doc(String(eventId || `${kind}_${id}_${clock()}`).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 120));
    const first = await db.runTransaction(async tx => {
      const cur = await tx.get(logRef); if (cur.exists) return false;
      tx.create(logRef, { kind, target: id, subject: msg.subject, status: 'sending', at: clock() }); return true;
    });
    if (!first) return { sent: false, why: 'duplicate' };
    const to = await recipients(cfg);
    if (!to.length) { await logRef.update({ status: 'no_recipient' }); return { sent: false, why: 'no_recipient' }; }
    try {
      await sendMail({ to, from: cfg.from, subject: msg.subject, text: msg.text });
      await logRef.update({ status: 'sent', to: to.length });
      return { sent: true };
    } catch (e) {
      console.error('alert email failed', kind, id, e && e.message);
      await logRef.update({ status: 'failed', error: clip(e && e.message, 200) }).catch(() => {});
      return { sent: false, why: 'failed' };
    }
  }


  /** Emails the customer once, the first time a booking becomes Booked with a PNR (by the booking engine or the team). */
  async function notifyTicketed(id, before, after, eventId) {
    if (!ticketed(after) || ticketed(before)) return { sent: false, why: 'not_new' };
    const cfg = await config('alerts', cleanAlerts);
    if (!cfg.enabled || !cfg.customerTicket) return { sent: false, why: 'off' };
    const ref = db.collection('flight_bookings').doc(id);
    const mark = (status, extra) => ref.update({ ticketEmail: { status, at: new Date(clock()).toISOString(), ...(extra || {}) } }).catch(e => console.error('mark', e && e.message));
    const to = String(after.email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(to)) { await mark('no_email'); return { sent: false, why: 'no_email' }; }
    const logRef = db.collection('customer_mail_log').doc(`${id}_ticket`.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 120));
    const first = await db.runTransaction(async tx => {
      const cur = await tx.get(logRef); if (cur.exists) return false;
      tx.create(logRef, { kind: 'ticket', booking: id, event: String(eventId || ''), at: clock() }); return true;
    });
    if (!first) return { sent: false, why: 'duplicate' };
    let team = '';
    try { const t = await db.collection('settings').doc('admin_info').get(); const e = t.exists ? String(t.data().email || '').trim().toLowerCase() : ''; team = EMAIL_RE.test(e) ? e : ''; } catch (e) { team = ''; }
    const msg = ticketEmail(after, team);
    try {
      await sendMail({ to: [to], from: cfg.from, replyTo: team || undefined, subject: msg.subject, text: msg.text });
      await mark('sent', { to });
      return { sent: true };
    } catch (e) {
      console.error('ticket email failed', id, e && e.message);
      await logRef.delete().catch(() => {});      // nothing went out; the booking shows 'failed' so the team can message the customer by hand
      await mark('failed');
      return { sent: false, why: 'failed' };
    }
  }

  /* ---------- clean-up ---------- */
  const PREFIX = (uid, appId) => `users/${uid}/applications/${appId}/`;

  async function purgeApplications(cfg) {
    const t = clock(), out = { checked: 0, cleaned: 0, files: 0, failed: 0 };
    const snap = await db.collection('visa_applications').get();
    for (const s of snap.docs) {
      const a = s.data(); out.checked++;
      if (a.docsRemovedAt) continue;
      const done = DONE_RE.test(String(a.status || '')) ? ms(a.completedAt) : null;
      const created = ms(a.createdAt);
      const due = (done !== null && t >= done + cfg.afterDoneDays * DAY) || (created !== null && t >= created + cfg.maxDays * DAY);
      if (!due) continue;
      const travelers = Array.isArray(a.travelers) ? a.travelers : [];
      const next = []; let failed = 0, removed = 0;
      for (const tr of travelers) {
        const p = tr && tr.storagePath;
        if (p && typeof a.userId === 'string' && p.startsWith(PREFIX(a.userId, s.id)) && !p.slice(PREFIX(a.userId, s.id).length).includes('..')) {
          try { await deleteFile(p); removed++; next.push({ ...tr, storagePath: '', fileRemoved: true }); }
          catch (e) { failed++; next.push(tr); console.error('purge file', s.id, e && e.message); }
        } else next.push(tr);   // wallet copies and anything else: left alone
      }
      out.files += removed; out.failed += failed;
      if (failed) continue;     // try again tomorrow; nothing is marked done until every file is gone
      await s.ref.update({ travelers: next, docsRemovedAt: new Date(t).toISOString(),
        history: FV.arrayUnion({ at: new Date(t).toISOString(), by: 'Automatic clean-up', text: removed ? `Passport copies deleted (${removed})` : 'Retention period reached; no passport copies were held for this application' }) });
      out.cleaned++;
    }
    return out;
  }

  async function purgeBookings(cfg) {
    const t = clock(), out = { checked: 0, cleaned: 0 };
    const snap = await db.collection('flight_bookings').get();
    for (const s of snap.docs) {
      const b = s.data(); out.checked++;
      const docs = Array.isArray(b.documents) ? b.documents : [];
      if (!docs.some(d => d && d.fileData)) continue;
      const trip = travelTime(b), cancelled = /cancel|void|refund/i.test(`${b.status || ''} ${b.ticketingStatus || ''}`), cAt = ms(b.cancelledAt);
      const due = (trip !== null && t >= trip + cfg.bookingDays * DAY) || (cancelled && cAt !== null && t >= cAt + cfg.bookingDays * DAY);
      if (!due) continue;
      await s.ref.update({ documents: docs.map(d => d && d.fileData ? { ...d, fileData: null, fileRemoved: true } : d), docsClearedAt: new Date(t).toISOString(),
        history: FV.arrayUnion({ at: new Date(t).toISOString(), by: 'Automatic clean-up', text: 'Passport copy stored in this booking was deleted' }) });
      out.cleaned++;
    }
    return out;
  }

  async function purgeDue() {
    const cfg = await config('retention', cleanRetention);
    if (!cfg.enabled) return { skipped: true };
    const applications = await purgeApplications(cfg).catch(e => { console.error('purge applications', e && e.message); return { error: true }; });
    const bookings = await purgeBookings(cfg).catch(e => { console.error('purge bookings', e && e.message); return { error: true }; });
    return { applications, bookings };
  }

  return { notify, notifyTicketed, purgeDue, config };
}

module.exports = { ticketEmail, makeAlerts, cleanAlerts, cleanRetention, describe, DEFAULT_ALERTS, DEFAULT_RETENTION, DONE_RE };
