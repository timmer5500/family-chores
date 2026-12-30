// Temporary: shows the pages with made-up data to check how they look. Nothing is saved.
import { readWeek, writeWeek } from './store.js';
import { WHEEL as OLD, prize, withQuiz } from './extras.js';
const WHEEL = withQuiz(OLD), q = new URLSearchParams(location.search), kid = q.get('kid'), now = q.get('now');
if (now) { const R = Date, off = new R(now) - R.now(); window.Date = class extends R { constructor(...a) { a.length ? super(...a) : super(R.now() + off); } static now() { return R.now() + off; } }; }
const html = await (await fetch('index.html')).text(); document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('<script'));
const { start } = await import('./app.js');
const cfg = { kids: [['k0', 'Robin'], ['k1', 'Sam'], ['k2', 'Jordan']].map(([id, name]) => ({ id, name })), amount: 10, dock: 2, take: 5, mull: true, sPer: 2, sAfter: 4, sGrow: true, sCap: 0, start: '2027-01-04', shift: 0, dish: ['k0', 'k1', 'k2', 'k0', 'k1', 'k2', 'p'], dishRotate: false, chores: [['garbage', 'Garbage and recycling', 'rotate'], ['vacuum', 'Vacuum', 'rotate'], ['bathshared', 'Clean your shared bathroom', 'k0+k2'], ['bathown', 'Clean your bathroom', 'k1'], ['room', 'Tidy your room', 'all'], ['laundry', 'Do your own laundry', 'all']].map(([id, name, who]) => ({ id, name, who, day: -1 })) };
const D = new Map([['config/main', cfg], ['config/wheel', WHEEL], ['config/alerts', { url: 'https://script.google.com/macros/s/x/exec', key: 'k' }], ['config/quiz', { ids: ['q1'], money: 2, entries: 5 }], ['questions/q1', { subject: 'Science', q: 'A made-up question to see how long questions look on a phone?', options: ['First answer', 'A second answer that is longer', 'Third', 'Fourth'] }], ['answers/q1', { a: 1 }]]), subs = [];
const all = (k, ...xs) => ({ [k]: Object.fromEntries(xs.map(x => [`${x}_${k}`, 1])) });
if (q.get('data')) {
  D.set('weeks/2027-01-04', { cfg, ticks: { ...all('k0', 'dish0', 'dish3', 'garbage', 'bathshared', 'room', 'laundry'), ...all('k1', 'dish1', 'dish4', 'bathown', 'laundry'), ...all('k2', 'dish2', 'dish5', 'bathshared', 'room') }, asked: { k0: Date.now() - 36e5 }, approved: q.get('data') === '2' ? { k0: { amount: 10, missed: 0, full: true, bonus: 0, on: '2027-01-10', at: 1 } } : {} });
  if (kid === 'k1') D.set('offers/2027-01-04_k0', { week: '2027-01-04', helper: 'k0', owner: 'k1', key: 'vacuum_k1', name: 'Vacuum', state: 'asked', at: 1 });
  for (const [i, k] of [[1, 'k1'], [2, 'k2'], [3, 'k0'], [4, 'k1'], [5, 'k2'], [6, 'k0']]) D.set(`spins/2026-0${i}-01_${k}`, { kid: k, week: `2026-0${i}-01`, slices: WHEEL.slices, at: 1799700000000 + i * 7777 });
}
if (q.get('ask')) {
  const r = (id, k, title, date, time, place, more = {}) => D.set('requests/' + id, { kid: k, title, kids: [k], date, time, end: '', place, state: 'asked', at: 1, ...more });
  D.set('events/e1', { title: 'Dentist', kids: ['k1'], date: '2027-01-09', repeat: 'none', time: '09:00', end: '', last: '', place: '', skip: [] });
  r('k0_a', 'k0', 'Soccer practice with the new team', '2027-01-09', '10:00', 'The park by school'); r('k1_b', 'k1', 'Movie night', '2027-01-08', '', ''); r('k0_c', 'k0', 'Sleepover', '2027-01-15', '17:00', '', { state: 'no', by: 'mom', said: Date.now() });
}
if (q.get('year')) {
  const C = { ...cfg, dish: Array(7).fill('p'), chores: ['a', 'b', 'c', 'd'].map(id => ({ id, name: 'Job ' + id, who: 'all', day: -1 })) }, did = { k0: 41, k1: 31, k2: 20 };
  for (let i = 0; i < 12; i++) D.set('weeks/' + new Date(Date.UTC(2027, 0, 4 + 7 * i)).toISOString().slice(0, 10), { cfg: C, ticks: Object.fromEntries(Object.entries(did).map(([k, n]) => [k, Object.fromEntries(['a', 'b', 'c', 'd'].flatMap((x, j) => i * 4 + j < n ? [[`${x}_${k}`, 1]] : []))])) });
  if (q.get('year') === '2') D.set('config/sweeps', { y2027: { winner: { kid: 'k1', on: '2027-12-31', entries: {}, done: 31, all: 48, level: 'mid', prize: '$100' } } });
}
const fire = () => subs.forEach(f => setTimeout(f, 5)), mix = (a, b) => { for (const k in b) a[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? mix({ ...a[k] }, b[k]) : b[k]; return a; };
const role = kid ? 'kid' : 'parent', get = p => { const d = D.get(p); return d && p.startsWith('weeks/') ? readWeek(d) : d; }, snap = p => ({ id: p.split('/')[1], exists: D.has(p), data: () => get(p), metadata: { fromCache: false } });
const doc = p => { const put = async (d, m) => { const b = p.startsWith('weeks/') ? writeWeek(d, role) : d; D.set(p, m && D.has(p) ? mix({ ...D.get(p) }, b) : b); fire(); }; return { id: p.split('/')[1], get: async () => snap(p), set: d => put(d), update: d => put(d, true), delete: async () => { D.delete(p); fire(); }, onSnapshot: f => { const g = () => f(snap(p)); subs.push(g); g(); } }; };
document.querySelector('nav').hidden = document.querySelector('#foot').hidden = false;
start({ doc, many: async l => { for (const [p, d] of l) d ? D.set(p, d) : D.delete(p); fire(); }, openQuiz: async (id, d) => { D.set('quizzes/' + id, { ...d, opened: Date.now() }); fire(); }, spin: async (id, d) => { let at = Date.now(); const want = q.get('want'); while (want && prize({ id, at, slices: d.slices }).id !== want) at++; D.set('spins/' + id, { ...d, at }); fire(); }, collection: c => ({ doc: i => doc(c + '/' + (i || Math.random().toString(36).slice(2))), onSnapshot: f => { const g = () => f({ docs: [...D.keys()].filter(k => k.startsWith(c + '/')).map(snap), metadata: { fromCache: false } }); subs.push(g); g(); } }) }, { role, kid, name: kid || 'dad' });
