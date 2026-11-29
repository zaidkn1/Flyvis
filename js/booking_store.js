/* Compact, account-scoped booking summaries shared by checkout and My Flights. */
(function () {
  'use strict';
  const PREFIX = 'flyvis_bookings_v1_';
  const read = (key, storage) => { try { const a = JSON.parse(storage.getItem(key) || '[]'); return Array.isArray(a) ? a : []; } catch (_) { return []; } };
  function guestId() {
    try {
      let id = localStorage.getItem('flyvis_booking_guest_id');
      if (!id) { id = window.crypto?.randomUUID?.() || `guest-${Date.now()}-${Math.random().toString(36).slice(2)}`; localStorage.setItem('flyvis_booking_guest_id', id); }
      return id;
    } catch (_) {
      try { let id = sessionStorage.getItem('flyvis_booking_guest_id'); if (!id) { id = `guest-${Date.now()}-${Math.random().toString(36).slice(2)}`; sessionStorage.setItem('flyvis_booking_guest_id', id); } return id; } catch (_) { return null; }
    }
  }
  function key(user) { return PREFIX + (user?.uid || guestId() || 'unavailable'); }
  function owns(b, user, legacy) {
    if (!b || typeof b !== 'object') return false;
    const uid = b.userId || b.uid || b.customerUid;
    if (user?.uid) return uid ? uid === user.uid : !!(legacy && user.emailVerified && user.email && String(b.email || '').trim().toLowerCase() === user.email.toLowerCase());
    return !uid && !!b.guestId && b.guestId === guestId();
  }
  function summary(b) {
    if (!b || typeof b !== 'object') return {id:'',bookingId:'',passengers:[]};
    const s = {};
    ['id','bookingId','userId','guestId','recordOrigin','source','bookingDate','status','statusDetail','paymentStatus','ticketingStatus','pnr','ticketNumber','ticketUrl','eTicketUrl','origin','destination','originName','destinationName','travelDate','returnDate','departureTime','arrivalTime','arrivalDate','duration','stops','airline','flightNumber','paxCount','cabin','baggageAllowance','transferProtection','amount','currency','passengerName'].forEach(k => {
      if (typeof b[k] === 'string') s[k] = b[k].slice(0, 2000);
      else if (typeof b[k] === 'number' && Number.isFinite(b[k])) s[k] = b[k];
    });
    s.id = String(b.id || b.bookingId || ''); s.bookingId = String(b.bookingId || s.id);
    const names = Array.isArray(b.passengerList) ? b.passengerList : (Array.isArray(b.passengers) ? b.passengers : []);
    s.passengers = names.slice(0, 30).filter(p => p && (typeof p === 'string' || typeof p === 'object')).map(p => String(typeof p === 'string' ? p : p.name || [p.firstName,p.lastName].filter(Boolean).join(' ')).slice(0,200));
    return s;
  }
  function merge(...lists) {
    const map = new Map();
    lists.forEach(list => (Array.isArray(list) ? list : []).forEach(b => { const s = summary(b); if (s.id) map.set(s.id, s); }));
    return [...map.values()];
  }
  function cache(list, user) {
    const safe = merge(list.filter(b => owns(b,user))).sort((a,b) => String(b.bookingDate || '').localeCompare(String(a.bookingDate || '')));
    let ok = false;
    try { localStorage.setItem(key(user), JSON.stringify(safe)); sessionStorage.removeItem(key(user)); ok = true; } catch (_) {}
    // Fall back only when durable storage fails; avoid stale session data on another tab.
    if (!ok) { try { sessionStorage.setItem(key(user), JSON.stringify(safe)); ok = true; } catch (_) {} }
    return ok;
  }
  function load(user) {
    const k = key(user);
    const legacy = read('flyvis_confirmed_bookings', localStorage).filter(b => owns(b,user,true)).map(b => user?.uid && !b.userId ? {...b,userId:user.uid} : b);
    return merge(legacy, read(k,localStorage), read(k,sessionStorage)).filter(b => owns(b,user));
  }
  function record(payload, user, flight = {}, route = {}) {
    payload.userId = user?.uid || '';
    payload.guestId = user?.uid ? '' : (guestId() || '');
    payload.recordOrigin = 'client_checkout';
    // This checkout saves a request; supplier ticket issuance has not been integrated.
    payload.status = 'Booking recorded'; payload.paymentStatus = 'Pending verification';
    payload.ticketingStatus = 'pending'; payload.statusDetail = 'Awaiting payment and airline confirmation'; payload.pnr = '';
    payload.originName = route.origCity || route.origName || '';
    payload.destinationName = route.destCity || route.destName || '';
    const times = String(flight.departureTime || '').split(/\s*[–—]\s*/);
    payload.departureTime = times[0] || '';
    payload.arrivalTime = flight.arrivalTime || times[1] || '';
    payload.arrivalDate = flight.arrivalDate || '';
    payload.returnDate = route.returnDate || '';
    payload.duration = flight.duration || '';
    payload.stops = String(flight.stops ?? '');
    payload.flightNumber = flight.flightNum || flight.flightNumber || '';
    payload.baggageAllowance = payload.baggageAllowance || (flight.selectedBaggageKg != null ? `${flight.selectedBaggageKg} kg checked` : '');
    const saved = cache(merge(load(user),[summary(payload)]),user);
    window.dispatchEvent(new CustomEvent('flyvis:booking-saved',{detail:{id:payload.id,saved}}));
    return saved;
  }
  window.FlyvisBookings = {summary,merge,owns,load,cache,record,key};
})();
