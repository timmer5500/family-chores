// Runs firestore.rules in Firebase's own emulator, with the template's logins.
import { initializeTestEnvironment, assertSucceeds as yes, assertFails as no } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, deleteDoc, collection, getDocs, serverTimestamp, Timestamp } from 'firebase/firestore';
import { readFileSync } from 'node:fs';

const env = await initializeTestEnvironment({ projectId: 'demo-family', firestore: { rules: readFileSync('../firestore.rules', 'utf8'), host: '127.0.0.1', port: 8085 } });
const as = (id, email) => env.authenticatedContext(id, { email }).firestore();
const dad = as('d', 'dad@example.com'), kid = as('a', 'kid1@example.com'), kid2 = as('b', 'kid2@example.com'), other = as('x', 'x@example.com'), out = env.unauthenticatedContext().firestore();
const cfg = { amount: 10, kids: [{ id: 'k0', name: 'One' }], dish: ['k0', 'p'], shift: 0 };
const W = 'weeks/2027-01-04', merge = { merge: true };
const tick = (db, k, key, v, more = {}) => setDoc(doc(db, W), { ticks: { [k]: { [key]: v } }, ...more }, merge);

await yes(setDoc(doc(dad, 'config/main'), cfg));
for (const db of [out, other]) { await no(getDoc(doc(db, 'config/main'))); await no(getDocs(collection(db, 'weeks'))); await no(setDoc(doc(db, W), { cfg, ticks: {} })); }
await yes(getDoc(doc(dad, 'roles/parent'))); await no(getDoc(doc(kid, 'roles/parent'))); await yes(getDoc(doc(kid, 'roles/k0'))); await no(getDoc(doc(kid, 'roles/k1'))); await no(getDoc(doc(other, 'roles/k0')));
await yes(getDocs(collection(kid, 'payouts')));
for (const p of ['config/main', 'events/e', 'payouts/p', 'roles/parent']) await no(setDoc(doc(kid, p), { a: 1 }));
await no(tick(kid, 'k0', 'room_k0', 1, { cfg: { ...cfg, amount: 99 } }));  // can't start a week with their own prices
await no(tick(kid, 'k1', 'room_k1', 1, { cfg }));                          // can't tick for someone else
await no(tick(kid, 'k0', 'room_k0', 2, { cfg }));                          // can't excuse themselves
await yes(tick(kid, 'k0', 'room_k0', 1, { cfg }));
await yes(tick(kid2, 'k1', 'room_k1', 1, { cfg }));                        // a second kid joins the same week
await yes(tick(kid, 'k0', 'room_k0', 0)); await yes(tick(kid, 'k0', 'room_k0', 3));
await no(tick(kid, 'k1', 'room_k1', 0)); await no(tick(kid, 'k0', 'room_k0', 2));
await no(setDoc(doc(kid, W), { approved: { k0: { amount: 10 } } }, merge)); await no(setDoc(doc(kid, W), { excused: { k0: { room_k0: 1 } } }, merge)); await no(deleteDoc(doc(kid, W)));
await yes(setDoc(doc(dad, W), { approved: { k0: { amount: 10 } }, excused: { k0: { dish_k0: 1 } } }, merge));
await no(tick(kid, 'k0', 'room_k0', 1)); await yes(tick(kid2, 'k1', 'room_k1', 0));   // an approved kid is locked, the others aren't
await yes(setDoc(doc(dad, W), { approved: { k0: null } }, merge)); await yes(tick(kid, 'k0', 'room_k0', 1));
// I'm done
await yes(setDoc(doc(kid, W), { asked: { k0: 1800000000000 } }, merge)); await no(setDoc(doc(kid, W), { asked: { k1: 5 } }, merge)); await no(setDoc(doc(kid, W), { asked: { k0: 'x' } }, merge));
await yes(tick(kid, 'k0', 'room_k0', 0, { asked: { k0: 0 } })); await yes(setDoc(doc(dad, W), { asked: { k0: -1 } }, merge)); await yes(tick(kid, 'k0', 'room_k0', 1));

// The wheel
const slices = [{ id: 'a', name: 'A', kind: 'none', odds: 50, amount: 0 }, { id: 'b', name: 'B', kind: 'money', odds: 2.5, amount: 10 }], at = serverTimestamp(), S = 'spins/2027-01-04_k0', spin = { kid: 'k0', week: '2027-01-04', slices, at };
await no(setDoc(doc(kid, S), spin));                                                   // no wheel saved yet
await yes(setDoc(doc(dad, 'config/wheel'), { on: true, slices }));
await no(setDoc(doc(kid, S), spin));                                                   // week not approved
await yes(setDoc(doc(dad, W), { approved: { k0: { amount: 8, missed: 1, full: false } } }, merge)); await no(setDoc(doc(kid, S), spin)); // not a full week
await yes(setDoc(doc(dad, W), { approved: { k0: { amount: 10, missed: 0, full: true } } }, merge));
await no(setDoc(doc(kid, S), { ...spin, at: Timestamp.fromMillis(1800000000000) }));   // can't pick the moment
await no(setDoc(doc(kid, S), { ...spin, slices: [{ ...slices[1], odds: 100 }] }));     // or the wheel
await no(setDoc(doc(kid, S), { ...spin, gift: { week: '2027-01-11', key: 'room_k0', to: 'k1' } }));
await no(setDoc(doc(kid, 'spins/2027-01-04_x'), spin)); await no(setDoc(doc(kid2, S), spin)); await no(setDoc(doc(kid2, 'spins/2027-01-04_k1'), { ...spin, kid: 'k1' })); await no(setDoc(doc(out, S), spin));
await no(setDoc(doc(kid, 'spins/2027-01-11_k0'), { ...spin, week: '2027-01-11' }));    // a week that doesn't exist
await yes(setDoc(doc(kid, S), spin));
await no(setDoc(doc(kid, S), spin)); await no(deleteDoc(doc(kid, S)));                 // no second try
const gift = g => setDoc(doc(kid, S), { gift: { week: '2027-01-11', key: 'room_k0', to: 'k1', ...g } }, merge);
await no(gift({ to: 'k0' })); await no(gift({ to: 'zed' })); await no(gift({ key: 'room_k1' })); await no(gift({ week: '2027-01-04' })); await no(gift({ extra: 1 })); await no(setDoc(doc(kid, S), { used: '', gift: { week: '2027-01-11', key: 'room_k0', to: 'k1' } }, merge));
await no(setDoc(doc(kid2, S), { gift: { week: '2027-01-11', key: 'room_k0', to: 'k1' } }, merge));
await yes(gift({ to: 'mom' })); await no(gift({ to: 'k1' }));
await yes(setDoc(doc(dad, S), { used: '2027-01-12', void: true }, merge)); await yes(getDocs(collection(kid2, 'spins'))); await no(getDocs(collection(other, 'spins')));

// Sunday takeovers. The rules look at the real clock, so use the week whose Sunday is now, or prove that other days are refused.
const day = 864e5, central = new Date(Date.now() - 6 * 36e5), back = (central.getUTCDay() + 6) % 7, iso = t => new Date(t).toISOString().slice(0, 10), kid3 = as('c', 'kid3@example.com');
const thisMon = iso(central.getTime() - back * day), isSun = back === 6;
const offer = (w, h, o, more = {}) => ({ week: w, helper: h, owner: o, key: 'room_' + o, name: 'Room', state: 'asked', at: 1, ...more });
await no(setDoc(doc(kid, `offers/2020-01-06_k0`), offer('2020-01-06', 'k0', 'k1')));    // long past
if (!isSun) await no(setDoc(doc(kid, `offers/${thisMon}_k0`), offer(thisMon, 'k0', 'k1'))); // not Sunday
const src = readFileSync('../firestore.rules', 'utf8'); // the same rules with the day check opened, so the rest can be tried on any day
const open = await initializeTestEnvironment({ projectId: 'demo-sunday', firestore: { rules: src.replace(/function sunday\(w\) \{ return .*? \}/, 'function sunday(w) { return true; }'), host: '127.0.0.1', port: 8085 } });
if (src.match(/function sunday\(w\) \{ return .*? \}/) === null) throw new Error('day check not found');
const on = (id, email) => open.authenticatedContext(id, { email }).firestore(), D = on('d', 'dad@example.com'), K0 = on('a', 'kid1@example.com'), K1 = on('b', 'kid2@example.com'), K2 = on('c', 'kid3@example.com');
await yes(setDoc(doc(D, W), { cfg, ticks: {} })); const O = 'offers/2027-01-04_k0', w4 = '2027-01-04';
await no(setDoc(doc(K0, O), offer(w4, 'k0', 'k0'))); await no(setDoc(doc(K0, O), offer(w4, 'k0', 'k1', { state: 'yes' }))); await no(setDoc(doc(K1, O), offer(w4, 'k0', 'k1'))); await no(setDoc(doc(K0, O), offer(w4, 'k0', 'k1', { key: 'room_k2' })));
await yes(setDoc(doc(K0, O), offer(w4, 'k0', 'k1')));
await no(setDoc(doc(K0, O), { state: 'yes' }, merge)); await no(setDoc(doc(K2, O), { state: 'yes' }, merge)); await no(setDoc(doc(K1, O), { state: 'yes', key: 'dish0_k1' }, merge)); // only the owner answers
await yes(setDoc(doc(K1, O), { state: 'no' }, merge)); await no(setDoc(doc(K1, O), { state: 'yes' }, merge));
await yes(setDoc(doc(K0, O), offer(w4, 'k0', 'k1'))); await yes(setDoc(doc(K1, O), { state: 'yes' }, merge)); await no(deleteDoc(doc(K0, O))); await no(setDoc(doc(K0, O), offer(w4, 'k0', 'k2'))); // one takeover a week
await yes(setDoc(doc(K2, 'offers/2027-01-04_k2'), offer(w4, 'k2', 'k1'))); await no(setDoc(doc(K1, 'offers/2027-01-04_k2'), { state: 'yes' }, merge)); // and only one chore given up
await yes(deleteDoc(doc(K2, 'offers/2027-01-04_k2')));
await yes(setDoc(doc(K0, W), { ticks: { k0: { 'room~k1_k0': 1 } } }, merge)); await no(setDoc(doc(K1, W), { ticks: { k0: { 'room~k1_k0': 0 } } }, merge)); // the helper ticks it
await yes(setDoc(doc(D, W), { approved: { k1: { amount: 5, full: false } } }, merge)); await no(setDoc(doc(K2, 'offers/2027-01-04_k2'), offer(w4, 'k2', 'k1')));
await open.cleanup();

// Alerts
const dev = { who: 'k0', endpoint: 'https://x', p256dh: 'a', auth: 'b' };
await yes(setDoc(doc(kid, 'devices/k0_1'), dev)); await no(setDoc(doc(kid, 'devices/parent_1'), { ...dev, who: 'parent' })); await no(setDoc(doc(kid, 'devices/k1_1'), dev)); await no(setDoc(doc(kid2, 'devices/k0_1'), { ...dev, who: 'k1' })); await no(deleteDoc(doc(kid2, 'devices/k0_1'))); await yes(deleteDoc(doc(kid, 'devices/k0_1'))); await yes(setDoc(doc(dad, 'devices/parent_1'), { ...dev, who: 'parent' }));
await no(setDoc(doc(kid, 'config/alerts'), { url: 'x' })); await yes(getDoc(doc(kid, 'config/alerts'))); await no(setDoc(doc(kid, 'config/wheel'), { on: true, slices }));
await env.cleanup(); console.log('Rules OK'); process.exit(0);
