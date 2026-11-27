// Minimal in-memory Firestore for unit tests: docs, sub-collections, simple queries,
// and transactions that apply ALL writes only if the callback succeeds (like the real thing).
'use strict';
const SERVER_TS = { __serverTimestamp: true };
function makeFake() {
  const docs = new Map(); // path -> data
  let auto = 0;
  const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  function snap(path) { const d = docs.get(path); return { exists: d !== undefined, id: path.split('/').pop(), ref: docRef(path), data: () => clone(d) }; }
  function resolve(v) { if (v && v.__serverTimestamp) return Date.now(); if (v && v.__arrayUnion) return v; return v; }
  function writeSet(path, data) { const o = {}; for (const k in data) o[k] = resolve(data[k]); docs.set(path, clone(o)); }
  function writeUpdate(path, data) { const cur = docs.get(path); if (cur === undefined) throw new Error('not_found ' + path); const o = { ...cur }; for (const k in data) { const v = data[k]; o[k] = v && v.__arrayUnion ? [...(o[k] || []), ...v.items] : resolve(v); } docs.set(path, clone(o)); }
  function docRef(path) {
    return { path, id: path.split('/').pop(),
      get: async () => snap(path), set: async d => writeSet(path, d), update: async d => writeUpdate(path, d), delete: async () => docs.delete(path),
      collection: name => colRef(`${path}/${name}`) };
  }
  function colRef(path, filters = [], lim = Infinity) {
    const api = {
      path,
      doc: id => docRef(`${path}/${id || 'auto' + (++auto)}`),
      where: (f, op, v) => colRef(path, filters.concat([[f, op, v]]), lim),
      limit: n => colRef(path, filters, n),
      get: async () => {
        const depth = path.split('/').length + 1;
        let list = [...docs.keys()].filter(k => k.startsWith(path + '/') && k.split('/').length === depth).map(snap);
        list = list.filter(s => filters.every(([f, op, v]) => { const x = s.data()[f]; return op === '==' ? x === v : op === '<=' ? x <= v : op === '>=' ? x >= v : op === '<' ? x < v : x > v; }));
        list = list.slice(0, lim);
        return { docs: list, size: list.length, empty: !list.length };
      },
      add: async d => { const r = docRef(`${path}/auto${++auto}`); writeSet(r.path, d); return r; }
    };
    return api;
  }
  const db = {
    collection: name => colRef(name),
    batch() { const ops = []; return { set: (r, d) => ops.push(() => writeSet(r.path, d)), commit: async () => ops.forEach(f => f()) }; },
    async runTransaction(fn) {
      const ops = [];
      const tx = {
        get: async r => snap(r.path),
        set: (r, d) => { ops.push(() => writeSet(r.path, d)); return tx; },
        update: (r, d) => { ops.push(() => writeUpdate(r.path, d)); return tx; },
        create: (r, d) => { ops.push(() => { if (docs.has(r.path)) throw new Error('exists'); writeSet(r.path, d); }); return tx; }
      };
      const result = await fn(tx);          // throws -> nothing written
      ops.forEach(f => f());
      return result;
    }
  };
  const admin = { firestore: { FieldValue: { serverTimestamp: () => SERVER_TS, arrayUnion: (...items) => ({ __arrayUnion: true, items }) } } };
  return { db, admin, docs, raw: path => clone(docs.get(path)) };
}
module.exports = { makeFake };
