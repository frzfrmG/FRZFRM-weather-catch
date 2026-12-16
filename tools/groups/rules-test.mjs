// Checks firestore.rules against the emulator with real anonymous players.
// Usage, from tools/groups: npm run rules (with npm run emu running in another terminal).
import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInAnonymously } from 'firebase/auth';
import * as fs from 'firebase/firestore';

const PID = 'demo-jarful';
await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${PID}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PID}/accounts`, { method: 'DELETE' });

let n = 0;
async function player(name) {
  const app = initializeApp({ apiKey: 'demo-key', projectId: PID, authDomain: 'demo-jarful.firebaseapp.com' }, name + (n++));
  const au = getAuth(app); connectAuthEmulator(au, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = fs.getFirestore(app); fs.connectFirestoreEmulator(db, '127.0.0.1', 8080);
  const u = await signInAnonymously(au);
  return { name, uid: u.user.uid, db };
}
const g = (p, gid) => fs.doc(p.db, 'jarful_groups', gid);
const c = (p, code) => fs.doc(p.db, 'jarful_codes', code);
const w = (p, gid, wk) => fs.doc(p.db, 'jarful_groups', gid, 'weeks', wk);
const d = (p, gid, day) => fs.doc(p.db, 'jarful_groups', gid, 'days', day);
const P = (...a) => new fs.FieldPath(...a);

let pass = 0, fail = 0;
async function expect(label, ok, fn) {
  let got;
  try { await fn(); got = true; } catch (e) { got = false; if (ok) console.log('   ', e.code || e.message); }
  if (got === ok) { pass++; console.log('ok  ', label); } else { fail++; console.log('FAIL', label, '(expected ' + (ok ? 'allowed' : 'denied') + ')'); }
}

const A = await player('A'), B = await player('B'), C = await player('C'), D = await player('D'), X = await player('X');
const GID = 'grp1', CODE = 'K7Q2MX', NOW = Date.now();
const seat = (n, c, k) => ({ n, c, j: Math.round(NOW), k });

await expect('A starts a group (group + code in one batch)', true, async () => {
  const b = fs.writeBatch(A.db);
  b.set(g(A, GID), { name: 'The Smiths', code: CODE, owner: A.uid, ts: NOW, m: { [A.uid]: seat('Mum', 0, CODE) } });
  b.set(c(A, CODE), { g: GID, n: 'The Smiths', p: [{ n: 'Mum', c: 0 }] });
  await b.commit();
});
await expect('X cannot take a code that is already used (points it at its own group)', false, async () => {
  const b = fs.writeBatch(X.db);
  b.set(g(X, 'grpX'), { name: 'Hijack', code: CODE, owner: X.uid, ts: NOW, m: { [X.uid]: seat('X', 0, CODE) } });
  b.set(c(X, CODE), { g: 'grpX', n: 'Hijack', p: [] });
  await b.commit();
});
await expect('a code doc for a group you do not own is refused', false, async () => {
  await fs.setDoc(c(X, 'ZZZZZZ'), { g: GID, n: 'The Smiths', p: [] });
});
await expect('B looks up the invite code', true, async () => { const s = await fs.getDoc(c(B, CODE)); if (!s.exists() || s.data().g !== GID) throw new Error('bad'); });
await expect('B cannot list all invite codes', false, async () => { await fs.getDocs(fs.collection(B.db, 'jarful_codes')); });
await expect('B cannot read the group before joining', false, async () => { await fs.getDoc(g(B, GID)); });
await expect('B cannot read the week before joining', false, async () => { await fs.getDoc(w(B, GID, '2026-12-14')); });
await expect('B cannot join with the wrong code', false, async () => {
  await fs.updateDoc(g(B, GID), P('m', B.uid), seat('Dad', 1, 'AAAAAA'));
});
await expect('B cannot join with no code', false, async () => {
  await fs.updateDoc(g(B, GID), P('m', B.uid), { n: 'Dad', c: 1, j: Math.round(NOW) });
});
await expect('B joins with the code (seat + invite names in one batch)', true, async () => {
  const b = fs.writeBatch(B.db);
  b.update(g(B, GID), P('m', B.uid), seat('Dad', 1, CODE));
  b.update(c(B, CODE), { p: fs.arrayUnion({ n: 'Dad', c: 1 }) });
  await b.commit();
});
await expect('B reads the group now', true, async () => { const s = await fs.getDoc(g(B, GID)); if (!s.data().m[B.uid]) throw new Error('no seat'); });
await expect('B cannot rename the group', false, async () => { await fs.updateDoc(g(B, GID), { name: 'Dad rules' }); });
await expect('B cannot change the invite code', false, async () => { await fs.updateDoc(g(B, GID), { code: 'BBBBBB' }); });
await expect('B cannot make itself the owner', false, async () => { await fs.updateDoc(g(B, GID), { owner: B.uid }); });
await expect('B cannot change Mum’s seat', false, async () => { await fs.updateDoc(g(B, GID), P('m', A.uid, 'n'), 'Nan'); });
await expect('B cannot remove Mum', false, async () => { await fs.updateDoc(g(B, GID), P('m', A.uid), fs.deleteField()); });
await expect('B changes its own name', true, async () => { await fs.updateDoc(g(B, GID), P('m', B.uid, 'n'), 'Dad 🚛'); });
await expect('B cannot give itself a bad colour', false, async () => { await fs.updateDoc(g(B, GID), P('m', B.uid, 'c'), 99); });
await expect('B cannot rename the group on the invite', false, async () => { await fs.updateDoc(c(B, CODE), { n: 'Dad rules' }); });
await expect('B can refresh the invite’s names', true, async () => { await fs.updateDoc(c(B, CODE), { p: [{ n: 'Mum', c: 0 }, { n: 'Dad 🚛', c: 1 }] }); });
await expect('B cannot point the invite at another group', false, async () => { await fs.updateDoc(c(B, CODE), { g: 'grpX' }); });
await expect('B cannot delete the invite', false, async () => { await fs.deleteDoc(c(B, CODE)); });

const WK = '2026-12-14', DAY = '2026-12-16';
const line = (p) => ({ p, k: 3, b: { id: 'thunderstorm', v: 'c', s: 123, st: 4 }, t: Math.round(NOW) });
await expect('B writes its own line on the week', true, async () => { await fs.setDoc(w(B, GID, WK), { s: { [B.uid]: line(2140) } }, { mergeFields: [P('s', B.uid)] }); });
await expect('A writes its own line on the week', true, async () => { await fs.setDoc(w(A, GID, WK), { s: { [A.uid]: line(340) } }, { mergeFields: [P('s', A.uid)] }); });
await expect('B cannot write Mum’s line', false, async () => { await fs.setDoc(w(B, GID, WK), { s: { [A.uid]: line(0) } }, { mergeFields: [P('s', A.uid)] }); });
await expect('B cannot post negative points', false, async () => { await fs.setDoc(w(B, GID, WK), { s: { [B.uid]: line(-5) } }, { mergeFields: [P('s', B.uid)] }); });
await expect('B cannot post points as text', false, async () => { await fs.setDoc(w(B, GID, WK), { s: { [B.uid]: { p: '9999', k: 1, b: null, t: 1 } } }, { mergeFields: [P('s', B.uid)] }); });
await expect('B cannot post silly points', false, async () => { await fs.setDoc(w(B, GID, WK), { s: { [B.uid]: line(99999999) } }, { mergeFields: [P('s', B.uid)] }); });
await expect('B cannot add extra fields to its line', false, async () => { await fs.setDoc(w(B, GID, WK), { s: { [B.uid]: { ...line(10), lat: 51.5 } } }, { mergeFields: [P('s', B.uid)] }); });
await expect('X (not in the group) cannot write a line', false, async () => { await fs.setDoc(w(X, GID, WK), { s: { [X.uid]: line(1) } }, { mergeFields: [P('s', X.uid)] }); });
await expect('B reads the week', true, async () => { const s = await fs.getDoc(w(B, GID, WK)); if (Object.keys(s.data().s).length !== 2) throw new Error('lines'); });

const item = { id: 'thunderstorm', v: 'c', s: 5, st: 4, p: 200, t: Math.round(NOW), d: 0 };
await expect('B posts a catch', true, async () => { await fs.setDoc(d(B, GID, DAY), { c: { [B.uid]: { k1_thunderstorm: item } } }, { mergeFields: [P('c', B.uid, 'k1_thunderstorm')] }); });
await expect('A posts a catch on the same day', true, async () => { await fs.setDoc(d(A, GID, DAY), { c: { [A.uid]: { k2_windy: { ...item, id: 'windy' } } } }, { mergeFields: [P('c', A.uid, 'k2_windy')] }); });
await expect('B cannot post a catch as Mum', false, async () => { await fs.setDoc(d(B, GID, DAY), { c: { [A.uid]: { k3_fog: item } } }, { mergeFields: [P('c', A.uid, 'k3_fog')] }); });
await expect('A reacts to B’s catch', true, async () => { await fs.setDoc(d(A, GID, DAY), { x: { [A.uid]: { [B.uid + '_k1_thunderstorm']: { o: B.uid, c: 'k1_thunderstorm', e: 'e0', t: Math.round(NOW) } } } }, { mergeFields: [P('x', A.uid, B.uid + '_k1_thunderstorm')] }); });
await expect('B cannot write a reaction as Mum', false, async () => { await fs.setDoc(d(B, GID, DAY), { x: { [A.uid]: { z: { o: B.uid, c: 'k', e: 'e1', t: 1 } } } }, { mergeFields: [P('x', A.uid, 'z')] }); });
await expect('B takes its catch back', true, async () => { await fs.updateDoc(d(B, GID, DAY), P('c', B.uid, 'k1_thunderstorm'), fs.deleteField()); });
await expect('B cannot add other fields to a day', false, async () => { await fs.setDoc(d(B, GID, DAY), { chat: 'hello' }, { merge: true }); });
await expect('X cannot read the day', false, async () => { await fs.getDoc(d(X, GID, DAY)); });

// C joins, then Mum takes C out: a new code, and C's seat goes, in one batch
await expect('C joins', true, async () => {
  const b = fs.writeBatch(C.db);
  b.update(g(C, GID), P('m', C.uid), seat('Sam', 2, CODE));
  b.update(c(C, CODE), { p: fs.arrayUnion({ n: 'Sam', c: 2 }) });
  await b.commit();
});
const CODE2 = 'P4W8HT';
await expect('A removes C with a new code', true, async () => {
  const b = fs.writeBatch(A.db);
  b.update(g(A, GID), 'code', CODE2, P('m', C.uid), fs.deleteField());
  b.set(c(A, CODE2), { g: GID, n: 'The Smiths', p: [{ n: 'Mum', c: 0 }, { n: 'Dad', c: 1 }] });
  b.delete(c(A, CODE));
  await b.commit();
});
await expect('C cannot read the group any more', false, async () => { await fs.getDoc(g(C, GID)); });
await expect('C cannot come back with the old code', false, async () => { await fs.updateDoc(g(C, GID), P('m', C.uid), seat('Sam', 2, CODE)); });
await expect('the old code is gone', true, async () => { const s = await fs.getDoc(c(C, CODE)); if (s.exists()) throw new Error('still there'); });
await expect('C cannot post to the group', false, async () => { await fs.setDoc(d(C, GID, DAY), { c: { [C.uid]: { k9_fog: item } } }, { mergeFields: [P('c', C.uid, 'k9_fog')] }); });

// names with emoji: 24 characters as people see them
const emo = '😀'.repeat(12);
await expect('D joins with a 12-emoji name (24 units, the most)', true, async () => {
  const b = fs.writeBatch(D.db);
  b.update(g(D, GID), P('m', D.uid), seat(emo, 3, CODE2));
  b.update(c(D, CODE2), { p: fs.arrayUnion({ n: emo, c: 3 }) });
  await b.commit();
});
await expect('13 emoji is too long', false, async () => { await fs.updateDoc(g(D, GID), P('m', D.uid, 'n'), '😀'.repeat(13)); });
await expect('a 25-letter name is refused', false, async () => { await fs.updateDoc(g(D, GID), P('m', D.uid, 'n'), 'abcdefghijklmnopqrstuvwxy'); });

// B leaves: invite names first, then the seat
await expect('B leaves', true, async () => {
  await fs.updateDoc(c(B, CODE2), { p: [{ n: 'Mum', c: 0 }, { n: emo, c: 3 }] });
  await fs.updateDoc(g(B, GID), P('m', B.uid), fs.deleteField());
});
// Mum leaves: D runs it next
await expect('A leaves and hands the group to D', true, async () => {
  await fs.updateDoc(c(A, CODE2), { p: [{ n: emo, c: 3 }] });
  await fs.updateDoc(g(A, GID), 'owner', D.uid, P('m', A.uid), fs.deleteField());
});
await expect('the owner cannot hand the group to someone outside it', false, async () => { await fs.updateDoc(g(D, GID), 'owner', X.uid); });
await expect('D (now running it) renames the group', true, async () => { await fs.updateDoc(g(D, GID), { name: 'D’s lot' }); });
await expect('D closes it as the last one out (code, then seat)', true, async () => {
  await fs.deleteDoc(c(D, CODE2));
  await fs.updateDoc(g(D, GID), P('m', D.uid), fs.deleteField());
});

// 20 people at most
const G2 = 'grp2', K2 = 'TTTTTT';
await expect('A starts a second group', true, async () => {
  const b = fs.writeBatch(A.db);
  b.set(g(A, G2), { name: 'Full house', code: K2, owner: A.uid, ts: NOW, m: { [A.uid]: seat('Mum', 0, K2) } });
  b.set(c(A, K2), { g: G2, n: 'Full house', p: [{ n: 'Mum', c: 0 }] });
  await b.commit();
});
const crowd = [];
for (let i = 0; i < 19; i++) crowd.push(await player('p' + i));
let joined = 0;
for (const p of crowd) { try { await fs.updateDoc(g(p, G2), P('m', p.uid), seat('P' + joined, 0, K2)); joined++; } catch (e) { console.log('    join failed', e.code); } }
await expect('19 more people join (20 in all)', true, async () => { if (joined !== 19) throw new Error('only ' + joined); });
await expect('the 21st is refused', false, async () => { await fs.updateDoc(g(X, G2), P('m', X.uid), seat('X', 0, K2)); });

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
