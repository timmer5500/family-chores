// Runs firestore.rules in Firebase's own emulator, with the template's logins.
import { initializeTestEnvironment, assertSucceeds as yes, assertFails as no } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, deleteDoc, collection, getDocs } from 'firebase/firestore';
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
await env.cleanup(); console.log('Rules OK'); process.exit(0);
