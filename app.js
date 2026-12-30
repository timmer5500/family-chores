// The family chart itself. main.js signs people in, store.js saves, this file draws.
// ---------- Dates: plain local dates as YYYY-MM-DD, weeks start Monday ----------
const DAYS = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const LONG = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const num = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
const str = n => new Date(n * 864e5).toISOString().slice(0, 10); // n is a UTC day number, so this is exact
const dow = s => (num(s) + 3) % 7; // 0 = Monday
const monday = s => str(num(s) - dow(s));
const addDays = (s, n) => str(num(s) + n);
const nice = s => new Date(num(s) * 864e5).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

// ---------- Starting setup. It is saved only when someone changes something ----------
const START = '2026-12-28';
const DEFAULT = {
  kids: [{ id: 'k0', name: 'Kid 1' }, { id: 'k1', name: 'Kid 2' }, { id: 'k2', name: 'Kid 3' }],
  amount: 10, dock: 2, mull: true, sPer: 2, sAfter: 4, sGrow: true, sCap: 0, start: START, shift: 0,
  dish: ['k0', 'k1', 'k2', 'k0', 'k1', 'k2', 'p'], dishRotate: false,
  chores: [
    { id: 'garbage', name: 'Garbage and recycling', who: 'rotate', day: -1 },
    { id: 'vacuum', name: 'Vacuum', who: 'rotate', day: -1 },
    { id: 'bathshared', name: 'Clean your shared bathroom', who: 'k0+k2', day: -1 },
    { id: 'bathown', name: 'Clean your bathroom', who: 'k1', day: -1 },
    { id: 'room', name: 'Tidy your room', who: 'all', day: -1 },
    { id: 'laundry', name: 'Do your own laundry', who: 'all', day: -1 }
  ]
};
const copy = o => JSON.parse(JSON.stringify(o));
const cfg = () => S.cfg || DEFAULT;

const S = { tab: 'chores', kid: 'k0', week: monday(today()), cfg: null, weeks: {}, pays: [], events: [], month: today().slice(0, 7), day: today(), only: '', form: null, draft: {}, ready: false, off: false, busy: false };
let db = null, me = { role: 'kid', kid: null, name: '' };
const boss = () => can() && me.role === 'parent';          // parents change setup, money and events
const mine = kid => can() && (me.role === 'parent' || me.kid === kid); // a kid ticks only their own chores

// ---------- Who does what ----------
const turn = (c, mon) => (num(mon) - num(c.start)) / 7 + (c.shift || 0);
const at = (c, i) => c.kids[((i % c.kids.length) + c.kids.length) % c.kids.length].id;
const dishKid = (c, mon, d) => c.dish[d] === 'p' ? 'p' : c.dishRotate ? at(c, c.kids.findIndex(k => k.id === c.dish[d]) + turn(c, mon)) : c.dish[d];
const jobKid = (c, mon, id) => at(c, c.chores.filter(x => x.who === 'rotate').findIndex(x => x.id === id) + turn(c, mon));
function plan(c, mon) {
  const out = [];
  c.dish.forEach((_, d) => { const k = dishKid(c, mon, d); if (k !== 'p') out.push({ key: `dish${d}_${k}`, kid: k, name: 'Dishes', day: d }); });
  for (const x of c.chores) {
    const who = x.who === 'all' ? c.kids.map(k => k.id) : x.who === 'rotate' ? [jobKid(c, mon, x.id)] : x.who.split('+'); // 'k0+k2' means both of them
    for (const k of who) out.push({ key: `${x.id}_${k}`, kid: k, name: x.name, day: x.day });
  }
  return out;
}
const weekCfg = mon => S.weeks[mon]?.cfg || cfg(); // a week keeps the setup it was ticked under
const mark = (mon, key) => S.weeks[mon]?.ticks?.[key] || 0; // 0 open, 1 done, 2 excused, 3 mulligan
const okd = (mon, kid) => S.weeks[mon]?.approved?.[kid] || null;
const score = (mon, kid) => { const p = plan(weekCfg(mon), mon).filter(x => x.kid === kid); return { p, all: p.length, done: p.filter(x => mark(mon, x.key)).length }; };
const dock = c => c.dock ?? 2; // dollars off for each missed chore
const earn = (mon, q) => { const c = weekCfg(mon); return !q.all ? 0 : cents(Math.max(0, c.amount - dock(c) * (q.all - q.done))); };
// Mulligan: one per kid for each month, by the month the week starts in. Unused ones don't carry over.
const rule = (k, c = cfg()) => c[k] ?? DEFAULT[k];
function mulligan(mon, kid) {
  for (const w of Object.keys(S.weeks)) if (w.slice(0, 7) === mon.slice(0, 7)) { const x = plan(weekCfg(w), w).find(y => y.kid === kid && mark(w, y.key) === 3); if (x) return { week: w, name: x.name }; }
  return null;
}
// Streak: full weeks in a row. The bonus starts once sAfter of them are behind the kid.
const isFull = (w, kid) => { const a = okd(w, kid), q = score(w, kid); return a ? !a.missed : q.all > 0 && q.done === q.all; };
function streak(mon, kid) { let n = 0; for (let w = addDays(mon, -7); w >= cfg().start && S.weeks[w] && isFull(w, kid); w = addDays(w, -7)) n++; return n; } // before this week
function bonusFor(before, c) { const k = before + 1 - rule('sAfter', c); if (k < 1) return 0; const b = cents(rule('sPer', c) * (rule('sGrow', c) ? k : 1)), cap = rule('sCap', c); return cap ? Math.min(cap, b) : b; }
const bonus = (mon, kid) => isFull(mon, kid) ? bonusFor(streak(mon, kid), weekCfg(mon)) : 0;
const pay = (mon, kid) => cents(earn(mon, score(mon, kid)) + bonus(mon, kid));
const total = kid => cents(Object.values(S.weeks).reduce((t, w) => t + (w.approved?.[kid]?.amount || 0), 0));

const cents = n => Math.round(n * 100) / 100;
const money = n => (n < 0 ? '-' : '') + '$' + (Math.abs(n) % 1 ? Math.abs(n).toFixed(2) : Math.abs(n));
const balance = kid => cents(total(kid) - S.pays.filter(p => p.kid === kid).reduce((t, p) => t + p.amount, 0));

// ---------- Events: one saved item each, repeats worked out here ----------
const REPEAT = { none: 'Doesn’t repeat', week: 'Every week', two: 'Every 2 weeks', year: 'Every year' };
function falls(e, d) {
  if (d < e.date || e.skip?.includes(d) || (e.last && d > e.last)) return false;
  const n = num(d) - num(e.date);
  return e.repeat === 'week' ? n % 7 === 0 : e.repeat === 'two' ? n % 14 === 0 : e.repeat === 'year' ? d.slice(5) === e.date.slice(5) : d <= (e.last || e.date);
}
const isFor = (e, kid) => !kid || !e.kids.length || e.kids.includes(kid); // no kids chosen means the whole family
const on = (d, kid) => S.events.filter(e => isFor(e, kid) && falls(e, d)).sort((a, b) => (a.time || '').localeCompare(b.time || '') || a.title.localeCompare(b.title));
const clock = t => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}${m ? ':' + pad(m) : ''} ${h < 12 ? 'AM' : 'PM'}`; };
const when = e => e.time ? clock(e.time) + (e.end ? ' to ' + clock(e.end) : '') : 'All day';
const shiftMonth = (m, n) => { const [y, k] = m.split('-').map(Number), i = y * 12 + k - 1 + n; return `${Math.floor(i / 12)}-${pad(i % 12 + 1)}`; };

// ---------- Saving: one write at a time ----------
let line = Promise.resolve();
function save(job, msg, undo) {
  if (!S.ready || S.off) return toast('This page can’t save right now.');
  if (navigator.onLine === false) return toast('You’re offline. Try again once you’re connected.');
  const p = line.then(job).then(() => { if (msg) toast(msg, undo); }, e => {
    if (e?.code === 'invalid_argument' || e?.code === 'revoked' || e?.code === 'not_granted') { S.off = true; note('Changes can’t be saved from this account. You can still look.'); }
    else toast('That didn’t save. Please try again.');
    S.failed = true;
    draw();
  });
  line = p; draw(); return p;
}
async function putWeek(mon, part) {
  const ref = db.doc('weeks/' + mon);
  if (S.weeks[mon]) return ref.update(part);
  const snap = await ref.get();
  return snap.exists ? ref.update(part) : ref.set({ cfg: copy(cfg()), ticks: {}, approved: {}, ...part });
}
const setTick = (mon, key, v, msg, undo) => save(() => putWeek(mon, { ticks: { [key]: v } }), msg, undo);
function setCfg(edit, msg) {
  let before; // read when its turn comes, so two quick changes both stick
  const write = async c => {
    await db.doc('config/main').set(c);
    S.cfg = c;
    const mon = monday(today());
    if (S.weeks[mon]) await db.doc('weeks/' + mon).update({ cfg: c }); // this week follows the new setup, earlier weeks don't
  };
  save(() => { before = copy(cfg()); const next = copy(cfg()); edit(next); return write(next); }, msg, msg ? () => save(() => write(before), 'Put back.') : null);
}

// ---------- Drawing ----------
const $ = q => document.querySelector(q);
const esc = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const colour = id => id === 'p' ? 'var(--p)' : `var(--k${Math.max(0, cfg().kids.findIndex(k => k.id === id)) % 3})`;
const kidName = (id, c = cfg()) => id === 'p' ? 'Mom and Dad' : (cfg().kids.find(k => k.id === id) || c.kids.find(k => k.id === id))?.name || 'Kid';
const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 13l5 5L20 6"/></svg>';
const plate = on => `<svg viewBox="0 0 84 84" aria-hidden="true"><ellipse cx="44" cy="47" rx="37" ry="35" fill="#1b1f3b" opacity=".22"/><circle cx="41" cy="41" r="38" fill="${on ? '#fff' : 'none'}" stroke="#1b1f3b" stroke-width="3" ${on ? '' : 'stroke-dasharray="7 6"'}/>${on ? '<circle cx="41" cy="41" r="25" fill="#eceaf8" stroke="#1b1f3b" stroke-width="2"/><path d="M29 42l9 9 16-19" fill="none" stroke="#1b1f3b" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>' : ''}</svg>`;
const can = () => S.ready && !S.off && (S.cfg || me.role === 'parent');
const dis = no => no ? ' disabled' : '';

const weekBar = () => {
  const now = monday(today()), diff = (num(S.week) - num(now)) / 7;
  const word = diff === 0 ? 'This week' : diff === -1 ? 'Last week' : diff === 1 ? 'Next week' : 'Week';
  return `<div class="week"><button class="arrow" id="prev" data-do="week" data-v="-7" aria-label="Week before"${dis(S.week <= cfg().start)}>‹</button><b>${word}, ${nice(S.week)} to ${nice(addDays(S.week, 6))}</b><button class="arrow" id="next" data-do="week" data-v="7" aria-label="Week after"${dis(diff >= 8)}>›</button>${diff ? '<button id="back" data-do="week" data-v="0">Back to this week</button>' : ''}</div>`;
};

const who = e => `<span class="who">${(e.kids.length ? e.kids : ['']).map(k => `<span><i style="--c:${k ? colour(k) : 'var(--p)'}"></i>${k ? esc(kidName(k)) : 'Whole family'}</span>`).join('')}</span>`;
const evRow = (e, d, tag, showDay) => `<li><div><b>${esc(e.title)}</b><small>${showDay ? DAYS[dow(d)] + ', ' + nice(d) + ' · ' : ''}${when(e)}${e.place ? ' · ' + esc(e.place) : ''}</small>${who(e)}</div>${tag && me.role === 'parent' ? `<button class="quiet" id="ev-${tag}-${esc(e.id)}-${d}" data-do="edit" data-v="${esc(e.id)}|${d}" aria-label="Edit ${esc(e.title)}"${dis(!can())}>Edit</button>` : ''}</li>`;
const span = (from, n, kid) => Array.from({ length: n }, (_, i) => addDays(from, i)).flatMap(d => on(d, kid).map(e => [e, d]));

// Everyone's running total: solid is approved, striped is this week so far
function race() {
  const now = monday(today()), rows = cfg().kids.map(k => { const q = score(now, k.id), a = okd(now, k.id); return { k, sum: total(k.id), soon: a ? 0 : pay(now, k.id), full: streak(now, k.id) + (isFull(now, k.id) ? 1 : 0) }; });
  const top = Math.max(1, ...rows.map(x => x.sum + x.soon));
  rows.sort((a, b) => b.sum + b.soon - a.sum - a.soon);
  return `<section class="race"><h2>What everyone has earned</h2>${rows.map(x => `<div style="--c:${colour(x.k.id)}"><b>${esc(x.k.name)}</b><b class="sum">${money(x.sum)}</b><div class="track"><i style="width:${x.sum / top * 100}%"></i><i class="soon" style="width:${x.soon / top * 100}%"></i></div><small class="soft">${x.soon ? `+${money(x.soon)} so far this week` : 'Nothing waiting this week'}${x.full ? `, ${x.full} full week${x.full > 1 ? 's in a row' : ''}` : ''}</small></div>`).join('')}<p class="soft">Striped money counts once a parent approves the week.</p></section>`;
}

const owed = () => { const b = balance(S.kid); return b > 0 ? `<section><h2>Allowance owed</h2><p class="big">${money(b)}</p><p class="soft">Approved and not paid out yet.</p></section>` : ''; };

const views = {
  calendar() {
    const m = S.month, first = monday(m + '-01'), now = today(), f = S.form, no = dis(!boss());
    const len = (num(shiftMonth(m, 1) + '-01') - num(first)), cells = Math.ceil(len / 7) * 7;
    const name = new Date(num(m + '-01') * 864e5).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const band = `<div class="week"><button class="arrow" id="mprev" data-do="month" data-v="-1" aria-label="Month before">‹</button><button class="arrow" id="mnext" data-do="month" data-v="1" aria-label="Month after">›</button><button id="mnow" data-do="month" data-v="0">Today</button></div><h1>${name}</h1><div class="week filter" style="margin:14px 0 0">${[{ id: '', name: 'Everyone' }, ...cfg().kids].map(k => `<button id="only-${k.id}" data-do="only" data-v="${k.id}" aria-pressed="${S.only === k.id}">${esc(k.name)}</button>`).join('')}</div>`;
    const grid = DAYS.map(d => `<span>${d}</span>`).join('') + Array.from({ length: cells }, (_, i) => {
      const d = addDays(first, i), es = on(d, S.only), cs = [...new Set(es.flatMap(e => e.kids.length ? e.kids.map(colour) : ['var(--p)']))];
      return `<button id="d-${d}" data-do="day" data-v="${d}" class="${d.slice(0, 7) === m ? '' : 'out '}${d === now ? 'now' : ''}" aria-pressed="${d === S.day}" aria-label="${LONG[i % 7]}, ${nice(d)}, ${es.length} event${es.length === 1 ? '' : 's'}">${+d.slice(8)}<span class="dots">${cs.map(c => `<i style="--c:${c}"></i>`).join('')}</span></button>`;
    }).join('');
    const here = on(S.day, S.only), soon = span(now, 30, S.only).slice(0, 20);
    const saved = f?.id && S.events.find(e => e.id === f.id);
    const field = (k, label, type, extra = '') => `<label class="${type === 'text' ? '' : 'half'}">${label}<input type="${type}" id="f-${k}" data-ev="${k}" value="${esc(f[k] || '')}" autocomplete="off" ${extra}${no}></label>`;
    const form = !f ? '' : `<h2 id="formhead">${f.id ? 'Change this event' : 'Add an event'}</h2><form id="evform" class="form" novalidate>${field('title', 'What is it?', 'text', 'maxlength="80" placeholder="Dentist, soccer practice"')}
      <fieldset><legend>Who is it for? Leave all empty for the whole family.</legend>${cfg().kids.map(k => `<label class="check"><input type="checkbox" id="f-kid-${k.id}" data-ev="kids" value="${k.id}"${f.kids.includes(k.id) ? ' checked' : ''}${no}>${esc(k.name)}</label>`).join('')}</fieldset>
      ${field('date', f.repeat === 'none' ? 'Date' : 'First date', 'date')}<label class="half">Repeats<select id="f-repeat" data-ev="repeat"${no}>${Object.entries(REPEAT).map(([a, b]) => `<option value="${a}"${a === f.repeat ? ' selected' : ''}>${b}</option>`).join('')}</select></label>
      ${field('time', 'Starts', 'time')}${field('end', 'Ends', 'time')}${field('last', f.repeat === 'none' ? 'Last day, if it runs several days' : 'Repeat until, if it stops', 'date')}${field('place', 'Place or note', 'text', 'maxlength="120"')}
      ${saved && saved.repeat !== 'none' ? '<p class="soft">Changes here apply to every date in this series.</p>' : ''}
      <div class="bar"><button class="go" id="f-save"${no}>Save</button><button type="button" id="f-cancel" data-do="cancel">Cancel</button>${saved && saved.repeat !== 'none' ? `<button type="button" id="f-skip" data-do="skip"${no}>Skip only ${nice(f.at)}</button>` : ''}${saved ? `<button type="button" class="quiet" id="f-del" data-do="remove"${no}>Delete${saved.repeat !== 'none' ? ' every date' : ''}</button>` : ''}</div></form>`;
    return ['var(--p)', band, `<div class="two"><section><div class="month">${grid}</div></section><section>${form || `<h2>${LONG[dow(S.day)]}, ${nice(S.day)}</h2>${here.length ? `<ul class="evs">${here.map(e => evRow(e, S.day, 'a')).join('')}</ul>` : '<p class="soft">Nothing on this day.</p>'}${me.role === 'parent' ? `<div class="bar"><button class="go" id="f-new" data-do="fresh"${no}>Add an event</button></div>` : ''}`}<h2>Next 30 days</h2>${soon.length ? `<ul class="evs">${soon.map(([e, d]) => evRow(e, d, 'b', true)).join('')}</ul>` : '<p class="soft">Nothing coming up yet.</p>'}</section></div>`];
  },

  chores() {
    const c = cfg(), mon = S.week, now = monday(today()), t = mon === now ? dow(today()) : mon < now ? 7 : -1;
    const s = score(mon, S.kid), won = okd(mon, S.kid), left = s.all - s.done, full = weekCfg(mon).amount, amt = won ? won.amount : pay(mon, S.kid), before = streak(mon, S.kid), extra = bonusFor(before, weekCfg(mon)), off = dock(weekCfg(mon));
    const lead = won ? `Approved. ${money(won.amount)} earned!` : !s.all ? 'No chores this week.' : !left ? `All done! The full ${money(cents(full + extra))} is waiting for a parent’s check.` : `${s.done} of ${s.all} done. Finish them all for ${money(cents(full + extra))}. Each one missed takes ${money(off)} off.`;
    const band = weekBar() + `<div class="kids">${c.kids.map(k => { const q = score(mon, k.id); return `<button id="pick-${k.id}" data-do="kid" data-v="${k.id}" aria-pressed="${k.id === S.kid}">${esc(k.name)}<small>${q.done} of ${q.all}</small></button>`; }).join('')}</div><h1>${esc(kidName(S.kid))}</h1><p class="lead">${lead}</p><div class="plates">${s.p.map(x => plate(mark(mon, x.key))).join('')}<span class="coin${won ? ' won' : ''}" aria-label="Earned so far">${won || mon <= now ? money(amt) : money(full)}</span></div>`;
    const groups = [
      ['Today', x => x.day === t],
      ['Catch up before Sunday’s check', x => x.day >= 0 && x.day < t],
      ['Any day this week', x => x.day < 0],
      ['Later this week', x => x.day > t && x.day >= 0]
    ];
    if (t === 7) groups[1][0] = 'Dish nights and set days';
    if (t === -1) groups[3][0] = 'Set days';
    const box = ([title, f]) => { const xs = s.p.filter(f); return xs.length ? `<section><h2>${title}</h2><ul class="list">${xs.map(x => { const m = mark(mon, x.key); return `<li><button class="tick" style="--c:${colour(S.kid)}" id="t-${esc(x.key)}" data-do="tick" data-v="${esc(x.key)}" aria-pressed="${!!m}"${dis(!mine(S.kid) || mon > now)}><i>${CHECK}</i><span><span class="n">${esc(x.name)}</span><small>${m === 2 ? 'Excused by a parent' : m === 3 ? 'Mulligan used. Tap to take it back.' : x.day < 0 ? 'By Sunday' : LONG[x.day]}</small></span></button></li>`; }).join('')}</ul></section>` : ''; };
    const evs = span(mon, 7, S.kid);
    const mu = mulligan(mon, S.kid), openOnes = s.p.filter(x => !mark(mon, x.key)), month = new Date(num(mon) * 864e5).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' });
    const mull = !rule('mull') || mon > now ? '' : `<section><h2>Mulligan</h2>${mu ? `<p>${esc(kidName(S.kid))} used ${month}’s mulligan on ${esc(mu.name.toLowerCase())}, week of ${nice(mu.week)}.</p>` : won ? `<p>${month}’s mulligan wasn’t used this week.</p>` : S.pickMull && openOnes.length ? `<p>Which chore should it cover this week?</p><ul class="list">${openOnes.map(x => `<li><button class="tick" id="mu-${esc(x.key)}" data-do="useMull" data-v="${esc(x.key)}"${dis(!mine(S.kid))}><span>${esc(x.name)}<small>${x.day < 0 ? 'By Sunday' : LONG[x.day]}</small></span></button></li>`).join('')}</ul><div class="bar"><button id="mu-no" data-do="pickMull" data-v="">Keep it for later</button></div>` : `<p>One chore can be skipped in ${month}, and it still counts as done. If it isn’t used, it’s gone at the end of the month.</p><div class="bar"><button id="mu-go" data-do="pickMull" data-v="1"${dis(!mine(S.kid) || !openOnes.length)}>Use ${month}’s mulligan</button></div>`}</section>`;
    const run = before + (isFull(mon, S.kid) ? 1 : 0), need = rule('sAfter', weekCfg(mon)), per = rule('sPer', weekCfg(mon));
    const run2 = !per ? '' : `<section><h2>Streak</h2><div class="pips" role="img" aria-label="${run} full weeks in a row">${Array.from({ length: Math.max(need, Math.min(run, 12)) }, (_, i) => `<i${i < run ? ' class="on"' : ''} style="--c:${colour(S.kid)}"></i>`).join('')}<b>${run} full week${run === 1 ? '' : 's'} in a row</b></div><p>${won ? (won.bonus ? `This week’s pay includes a ${money(won.bonus)} streak bonus.` : '') : extra ? `A full week now adds a ${money(extra)} streak bonus.` : run >= need ? `The streak bonus starts next week, with ${money(bonusFor(run, cfg()))} for another full week.` : `${need - run} more full week${need - run === 1 ? '' : 's'}, then every full week after that adds a bonus.`}</p></section>`;
    return [colour(S.kid), band, `<div class="two">${groups.map(box).join('')}${mon > now ? '' : run2}${mull}${evs.length ? `<section><h2>On the calendar</h2><ul class="evs">${evs.map(([e, d]) => evRow(e, d, '', true)).join('')}</ul></section>` : ''}</div>${mon > now ? '<p class="soft">This week hasn’t started, so there’s nothing to tick yet.</p>' : ''}${owed()}${race()}`];
  },

  week() {
    const mon = S.week, c = weekCfg(mon), isNow = mon === monday(today()), d0 = dow(today());
    const tick = key => mark(mon, key) ? (['', 'Done', 'Excused', 'Mulligan'][mark(mon, key)]) : '';
    const days = DAYS.map((d, i) => { const k = dishKid(c, mon, i); return `<li style="--c:${colour(k)}"${isNow && i === d0 ? ' class="now"' : ''}><b>${d}</b><span>${esc(kidName(k, c))}</span><em>${k === 'p' ? '' : tick(`dish${i}_${k}`)}</em></li>`; }).join('');
    const rot = c.chores.filter(x => x.who === 'rotate'), rest = c.chores.filter(x => x.who !== 'rotate');
    const wk = [0, 7, 14].map(n => addDays(mon, n));
    const dayWord = x => x.day < 0 ? '' : ` <span class="soft">${DAYS[x.day]}</span>`;
    const jobs = rot.length ? `<table class="jobs"><thead><tr><th>Job</th>${wk.map(w => `<th>${nice(w)}</th>`).join('')}</tr></thead><tbody>${rot.map(x => `<tr><td>${esc(x.name)}${dayWord(x)}</td>${wk.map((w, i) => { const q = i ? cfg() : c, live = q.chores.some(y => y.id === x.id && y.who === 'rotate');
      if (!live) return '<td></td>'; const k = jobKid(q, w, x.id); return `<td><b style="--c:${colour(k)}">${esc(kidName(k, c))}</b>${i ? '' : `<br>${tick(`${x.id}_${k}`)}`}</td>`; }).join('')}</tr>`).join('')}</tbody></table>` : '<p class="soft">No rotating jobs yet. Add one in Setup.</p>';
    const own = rest.length ? `<h2>Each kid’s own chores</h2><table><thead><tr><th>Chore</th>${c.kids.map(k => `<th>${esc(kidName(k.id))}</th>`).join('')}</tr></thead><tbody>${rest.map(x => `<tr><td>${esc(x.name)}${dayWord(x)}</td>${c.kids.map(k => `<td>${x.who === 'all' || x.who.split('+').includes(k.id) ? tick(`${x.id}_${k.id}`) || '<span class="soft">To do</span>' : ''}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '';
    return ['var(--p)', weekBar() + '<h1>Whose turn is it?</h1>', `<div class="two"><section><h2>Dishes</h2><ul class="days">${days}</ul></section><section><h2>Rotating jobs</h2>${jobs}${own}</section></div>${(xs => xs.length ? `<h2>Events this week</h2><ul class="evs">${xs.map(([e, d]) => evRow(e, d, '', true)).join('')}</ul>` : '')(span(mon, 7, ''))}`];
  },

  payday() {
    const mon = S.week, now = monday(today()), wc = weekCfg(mon);
    const wait = Object.keys(S.weeks).filter(w => w < now && w !== mon).sort().flatMap(w => weekCfg(w).kids.filter(k => { const q = score(w, k.id); return q.all && !okd(w, k.id); }).map(k => [w, k.id]));
    const cards = cfg().kids.map(k => {
      const q = score(mon, k.id), a = okd(mon, k.id), open = q.p.filter(x => !mark(mon, x.key)), got = pay(mon, k.id), bon = bonus(mon, k.id), mull = q.p.find(x => mark(mon, x.key) === 3), due = !open.length || mon < now || dow(today()) === 6;
      return `<section class="card" style="--c:${colour(k.id)}"><h3>${esc(k.name)}</h3><div>${a ? `<p><b>Approved, ${money(a.amount)} earned</b></p>${a.missed ? `<p class="soft">${a.missed} missed</p>` : a.bonus ? `<p class="soft">Includes a ${money(a.bonus)} streak bonus</p>` : ''}<button id="un-${k.id}" data-do="unapprove" data-v="${k.id}"${dis(!can())}>Undo approval</button>`
        : mon > now ? '<p class="soft">Not started yet.</p>'
        : `<p>${q.done} of ${q.all} done${mull ? `, with a mulligan on ${esc(mull.name.toLowerCase())}` : ''}</p>${bon ? `<p class="soft">${money(wc.amount)} plus a ${money(bon)} streak bonus</p>` : ''}${open.length ? `<ul>${open.map(x => `<li><span>${esc(x.name)}${x.day < 0 ? '' : ', ' + DAYS[x.day]}</span><button class="quiet" id="ex-${esc(x.key)}" data-do="excuse" data-v="${esc(x.key)}"${dis(!can())}>Excuse</button></li>`).join('')}</ul>` : ''}${open.length ? `<p class="soft">${money(wc.amount)} less ${money(wc.amount - got)} for ${open.length} not done</p>` : ''}<button${due ? ' class="go"' : ''} id="ok-${k.id}" data-do="approve" data-v="${k.id}"${dis(!can() || !q.all)}>${due ? `Approve ${money(got)}` : `Close the week early at ${money(got)}`}</button>`}</div></section>`;
    }).join('');
    const bals = cfg().kids.map(k => { const b = balance(k.id), v = S.draft['pay-' + k.id] ?? (b > 0 ? b : ''); return `<section class="card" style="--c:${colour(k.id)}"><h3>${esc(k.name)}</h3><div><p class="big">${money(b)}</p><p class="soft">earned and not paid out yet</p><div class="pay"><label>Amount you gave<input id="pay-${k.id}" data-draft inputmode="decimal" autocomplete="off" value="${esc(v)}"${dis(!can() || b <= 0)}></label><button id="paid-${k.id}" data-do="payout" data-v="${k.id}"${dis(!can() || b <= 0 || S.busy)}>Record it</button></div></div></section>`; }).join('');
    const hist = [
      ...Object.entries(S.weeks).flatMap(([w, d]) => Object.entries(d.approved || {}).filter(([, a]) => a).map(([kid, a]) => ({ on: a.on, at: a.at || 0, kid, c: d.cfg, text: `${a.missed ? `missed ${a.missed} in` : 'finished'} the week of ${nice(w)}${a.bonus ? `, with a ${money(a.bonus)} streak bonus` : ''}`, n: a.amount }))),
      ...S.pays.map(p => ({ on: p.on, at: p.at || 0, kid: p.kid, c: cfg(), text: 'was paid', n: -p.amount, id: p.id }))
    ].sort((a, b) => b.at - a.at);
    return ['var(--p)', weekBar() + '<h1>Payday</h1><p class="lead">Sunday is check day. Look the work over, then approve what each kid earned.</p>',
      `${wait.length ? `<h2>Still waiting for a check</h2><div class="bar">${wait.map(([w, k]) => `<button id="w-${w}-${k}" data-do="goto" data-v="${w}">${esc(kidName(k))}, week of ${nice(w)}</button>`).join('')}</div>` : ''}<h2>Check the week</h2><div class="cards">${cards}</div>${race()}<h2>Allowance owed</h2><div class="cards">${bals}</div><h2>Record</h2>${hist.length ? `<ul class="list hist">${hist.map(h => `<li><span>${esc(kidName(h.kid, h.c))} ${h.text}<br><small class="soft">${nice(h.on)}</small></span><b>${h.n > 0 ? '+' : ''}${money(h.n)}</b>${h.id ? `<button class="quiet" id="del-${esc(h.id)}" data-do="unpay" data-v="${esc(h.id)}"${dis(!can())}>Remove</button>` : ''}</li>`).join('')}</ul>` : '<p class="soft">Nothing earned yet. The first approved week shows here.</p>'}`];
  },

  setup() {
    const c = cfg(), now = monday(today()), no = dis(!boss());
    const whoOpts = v => [['rotate', 'Rotates weekly'], ['all', 'Every kid'], ...c.kids.map(k => [k.id, `Always ${k.name}`]), ...c.kids.flatMap((k, i) => c.kids.slice(i + 1).map(q => [`${k.id}+${q.id}`, `${k.name} and ${q.name}`]))].map(([a, b]) => `<option value="${a}"${a === v ? ' selected' : ''}>${esc(b)}</option>`).join('');
    const dayOpts = v => [[-1, 'Any day'], ...LONG.map((d, i) => [i, d])].map(([a, b]) => `<option value="${a}"${a === +v ? ' selected' : ''}>${b}</option>`).join('');
    const nights = c.dish.map((k, i) => `<label>${LONG[i]}<select id="dish-${i}" data-set="dish" data-v="${i}"${no}>${[...c.kids.map(q => [q.id, q.name]), ['p', 'Mom and Dad']].map(([a, b]) => `<option value="${a}"${a === k ? ' selected' : ''}>${esc(b)}</option>`).join('')}</select></label>`).join('');
    const rows = c.chores.map(x => `<div class="row"><label>Chore<input id="cn-${esc(x.id)}" data-set="cname" data-v="${esc(x.id)}" maxlength="60" value="${esc(x.name)}"${no}></label><label>Who<select id="cw-${esc(x.id)}" data-set="cwho" data-v="${esc(x.id)}"${no}>${whoOpts(x.who)}</select></label><label>When<select id="cd-${esc(x.id)}" data-set="cday" data-v="${esc(x.id)}"${no}>${dayOpts(x.day)}</select></label><button class="quiet" id="cx-${esc(x.id)}" data-do="drop" data-v="${esc(x.id)}" aria-label="Remove ${esc(x.name)}"${no}>Remove</button>${x.who === 'rotate' ? `<p class="soft">This week: ${esc(kidName(jobKid(c, now, x.id)))}</p>` : ''}</div>`).join('');
    const d = S.draft;
    return S.ready && !S.cfg && !Object.keys(S.weeks).length ? ['var(--p)', '<h1>Set up your family</h1><p class="lead">Type the kids’ names in the same order as their logins in the Firebase rules. Chores and amounts can be changed after this.</p>', `<form id="names" style="margin-top:20px"><div class="kid3">${c.kids.map((k, i) => `<label>${['First', 'Second', 'Third'][i]} kid<input id="first-${k.id}" maxlength="24" autocomplete="off"></label>`).join('')}</div><div class="bar"><button class="go">Start the chart</button></div></form><details><summary>I have saved setup text</summary><form id="load" class="rows" style="margin-top:10px"><label>Setup text<textarea id="load-text" spellcheck="false" autocomplete="off"></textarea></label><div class="bar"><button>Load it</button></div></form></details>`] : ['var(--p)', '<h1>Setup</h1><p class="lead">Changes save as you make them and apply from this week on.</p>',
      `<h2>Kids and allowance</h2><div class="kid3">${c.kids.map((k, i) => `<label>Kid ${i + 1}<input id="kn-${k.id}" data-set="kname" data-v="${k.id}" maxlength="24" autocomplete="off" value="${esc(k.name)}"${no}></label>`).join('')}<label>Allowance for a full week, in dollars<input id="amount" data-set="amount" inputmode="decimal" autocomplete="off" value="${esc(c.amount)}"${no}></label><label>Dollars off for each missed chore<input id="dock" data-set="dock" inputmode="decimal" autocomplete="off" value="${esc(dock(c))}"${no}></label></div>
      <h2>Streak bonus and mulligans</h2><div class="kid3"><label>Bonus for a full week, in dollars<input id="sPer" data-set="rule" data-v="sPer" inputmode="decimal" autocomplete="off" value="${esc(rule('sPer'))}"${no}></label><label>Full weeks in a row before it starts<input id="sAfter" data-set="rule" data-v="sAfter" inputmode="numeric" autocomplete="off" value="${esc(rule('sAfter'))}"${no}></label><label>Most the bonus can reach, 0 for no limit<input id="sCap" data-set="rule" data-v="sCap" inputmode="decimal" autocomplete="off" value="${esc(rule('sCap'))}"${no}></label></div><p class="soft">Weekly bonus after ${rule('sAfter')} full weeks: ${[1, 2, 3, 4].map(i => money(bonusFor(rule('sAfter') + i - 1, cfg()))).join(', ')} and so on.</p><label class="check"><input type="checkbox" id="sGrow" data-set="flag" data-v="sGrow"${rule('sGrow') ? ' checked' : ''}${no}>The bonus grows with each full week in a row</label><label class="check"><input type="checkbox" id="mull" data-set="flag" data-v="mull"${rule('mull') ? ' checked' : ''}${no}>Each kid gets one mulligan a month</label>
      <h2>Dish nights</h2><div class="bar"><span>Nights for Mom and Dad:</span><button id="p1" data-do="nights" data-v="1"${no}>One, Sunday</button><button id="p2" data-do="nights" data-v="2"${no}>Two, Saturday and Sunday</button></div><div class="nights">${nights}</div><label class="check"><input type="checkbox" id="drot" data-set="drot"${c.dishRotate ? ' checked' : ''}${no}>Move the kids’ nights to the next kid each week</label>
      <h2>Other chores</h2><div class="rows">${rows}</div><div class="bar"><button id="shift" data-do="shift"${no}>Move this week’s turns to the next kid</button></div>
      <h2>Add a chore</h2><form id="add" class="row"><label>Chore<input id="add-name" data-draft maxlength="60" autocomplete="off" value="${esc(d['add-name'] || '')}"${no}></label><label>Who<select id="add-who" data-draft${no}>${whoOpts(d['add-who'] || 'rotate')}</select></label><label>When<select id="add-day" data-draft${no}>${dayOpts(d['add-day'] ?? -1)}</select></label><button class="go" id="add-go"${no}>Add</button></form>`];
  }
};

let timer = 0, held = false;
const typing = () => document.activeElement?.matches?.('#main input:not([type=checkbox]), #main textarea');
function draw() { clearTimeout(timer); timer = setTimeout(paint, 20); }
function paint() {
  if (held || typing()) return void (draw.due = true); // never rebuild a field someone is typing in, or a button mid-press
  draw.due = false;
  if (!cfg().kids.some(k => k.id === S.kid)) S.kid = cfg().kids[0].id;
  const id = document.activeElement?.id, [bg, band, main] = views[S.tab]();
  $('#band').style.background = bg; $('#band .wrap').innerHTML = band; $('#main').innerHTML = main;
  if (id && document.activeElement?.id !== id) document.getElementById(id)?.focus({ preventScroll: true });
  for (const a of document.querySelectorAll('nav a')) a.hash === '#' + S.tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
}
const catchUp = () => { if (draw.due) draw(); };
addEventListener('pointerdown', () => { held = true; }, true);
for (const e of ['pointerup', 'pointercancel']) addEventListener(e, () => setTimeout(() => { held = false; catchUp(); }, 40), true);
addEventListener('focusout', () => setTimeout(catchUp, 60));

function note(text) { $('#note').hidden = !text; $('#note p').textContent = text || ''; }
let gone = 0;
function toast(text, undo) {
  clearTimeout(gone);
  $('#toast span').textContent = text; $('#toast button').hidden = !undo; $('#toast').hidden = false;
  $('#toast button').onclick = () => { $('#toast').hidden = true; undo(); };
  gone = setTimeout(() => { $('#toast').hidden = true; }, 7000);
}

// ---------- Actions ----------
const amountOf = v => { const n = Number(String(v).replace(/[$,\s]/g, '')); return String(v).trim() && Number.isFinite(n) ? cents(n) : NaN; };
const okDate = v => /^\d{4}-\d\d-\d\d$/.test(v || '');
function saveEvent() {
  const f = S.form, title = f.title.trim();
  if (!title) return toast('Type what the event is first.');
  if (!okDate(f.date)) return toast('Pick a date for it.');
  if (f.last && (!okDate(f.last) || f.last < f.date)) return toast('The last day has to be on or after the first.');
  if (f.end && !f.time) return toast('Add a start time too, or clear the end time.');
  if (f.end && f.end <= f.time) return toast('The end time has to be after the start.');
  const old = f.id && S.events.find(e => e.id === f.id), ref = f.id ? db.doc('events/' + f.id) : db.collection('events').doc();
  const next = { title, kids: f.kids, date: f.date, repeat: f.repeat, time: f.time || '', end: f.end || '', last: f.last || '', place: (f.place || '').trim(), skip: old?.skip || [] };
  S.failed = false; S.form = null; S.day = f.id && falls(next, f.at) ? f.at : f.date; S.month = S.day.slice(0, 7);
  if (S.only && next.kids.length && !next.kids.includes(S.only)) S.only = '';
  save(() => ref.set(next), old ? `Changed ${title}.` : `Added ${title}.`, () => save(() => old ? ref.set(bare(old)) : ref.delete(), old ? 'Put back.' : 'Removed.'))
    ?.then(() => { if (S.failed) { S.failed = false; S.form ||= f; draw(); } });
}
const bare = ({ id, ...e }) => copy(e);
async function loadAll(text) {
  let d; try { d = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); } catch { return toast('That text isn’t complete. Copy all of it and try again.'); }
  if (!Array.isArray(d.config?.kids) || !Array.isArray(d.config?.chores) || d.config.dish?.length !== 7) return toast('That isn’t the setup text for this chart.');
  await save(async () => {
    for (const col of ['weeks', 'events', 'payouts']) for (const [id, x] of Object.entries(d[col] || {})) await db.doc(col + '/' + id).set(x);
    await db.doc('config/main').set(d.config); // last, so a half-finished load can be run again
  }, 'Your family’s setup is loaded.');
}
const acts = {
  month(v) { S.month = +v ? shiftMonth(S.month, +v) : today().slice(0, 7); if (!+v) S.day = today(); draw(); },
  day(v) { S.day = v; S.month = v.slice(0, 7); if (S.form && !S.form.id) S.form.date = v; else S.form = null; draw(); },
  only(v) { S.only = v; draw(); },
  fresh() { S.form = { title: '', kids: S.only ? [S.only] : [], date: S.day, repeat: 'none', time: '', end: '', last: '', place: '' }; draw(); setTimeout(() => $('#f-title')?.focus(), 60); },
  edit(v) { const [id, d] = v.split('|'), e = S.events.find(x => x.id === id); if (!e) return; S.form = { ...copy(e), at: d }; draw(); setTimeout(() => $('#formhead')?.scrollIntoView?.({ block: 'center' }), 60); },
  cancel() { S.form = null; draw(); },
  skip() { const { id, at: d } = S.form, e = S.events.find(x => x.id === id); if (!e) return; S.form = null; save(() => db.doc('events/' + id).update({ skip: [...(e.skip || []), d] }), `Skipped ${e.title} on ${nice(d)}.`, () => save(() => db.doc('events/' + id).update({ skip: e.skip || [] }), 'Put back.')); },
  remove() { const e = S.events.find(x => x.id === S.form.id); S.form = null; if (e) save(() => db.doc('events/' + e.id).delete(), `Deleted ${e.title}.`, () => save(() => db.doc('events/' + e.id).set(bare(e)), 'Put back.')); else draw(); },
  week(v) { S.week = +v ? addDays(S.week, +v) : monday(today()); S.pickMull = false; draw(); },
  goto(v) { S.week = v; draw(); scrollTo(0, 0); },
  kid(v) { S.kid = v; S.pickMull = false; try { localStorage.setItem('chores-kid', v); } catch {} draw(); },
  tick(key) {
    const mon = S.week, was = mark(mon, key), kid = S.kid;
    if (okd(mon, kid)) return toast('This week is already approved. A parent can undo that on Payday.');
    if (!mine(kid)) return;
    if (was === 2) return toast('A parent excused this one.', me.role === 'parent' ? () => setTick(mon, key, 0) : null);
    if (was === 3) return setTick(mon, key, 0, 'Mulligan taken back. It can be used again this month.', () => setTick(mon, key, 3));
    setTick(mon, key, was ? 0 : 1, was ? 'Unticked.' : 'Ticked. Nice work!', () => setTick(mon, key, was));
  },
  pickMull(v) { S.pickMull = !!v; draw(); },
  useMull(key) {
    const mon = S.week, kid = S.kid;
    S.pickMull = false;
    if (okd(mon, kid) || mark(mon, key) || mulligan(mon, kid)) return draw();
    setTick(mon, key, 3, 'Mulligan used. That chore counts as done this week.', () => setTick(mon, key, 0));
  },
  excuse(key) { const mon = S.week; setTick(mon, key, 2, 'Excused. It no longer holds up the week.', () => setTick(mon, key, 0)); },
  approve(kid) {
    const mon = S.week, q = score(mon, kid);
    if (!q.all || okd(mon, kid)) return;
    const got = pay(mon, kid);
    save(() => putWeek(mon, { approved: { [kid]: { amount: got, missed: q.all - q.done, bonus: bonus(mon, kid), on: today(), at: Date.now() } } }), `Approved ${money(got)} for ${kidName(kid)}.`, () => acts.unapprove(kid, mon));
  },
  unapprove(kid, mon = S.week) { save(() => putWeek(mon, { approved: { [kid]: null } }), 'Approval undone.'); },
  payout(kid) {
    const el = document.getElementById('pay-' + kid), n = amountOf(el.value), b = balance(kid);
    if (!(n > 0)) return toast('Enter the amount you gave, like 10.');
    if (n > b) return toast(`${kidName(kid)} is owed ${money(b)}, so enter that or less.`);
    if (S.busy) return;
    S.busy = true; delete S.draft['pay-' + kid];
    const ref = db.collection('payouts').doc();
    save(() => ref.set({ kid, amount: n, on: today(), at: Date.now() }), `Recorded ${money(n)} paid to ${kidName(kid)}.`, () => save(() => ref.delete(), 'Payment removed.'))?.finally(() => { S.busy = false; draw(); });
  },
  unpay(id) {
    const { id: _, ...old } = S.pays.find(p => p.id === id) || {};
    if (!old.kid) return;
    save(() => db.doc('payouts/' + id).delete(), 'Payment removed.', () => save(() => db.doc('payouts/' + id).set(old), 'Put back.'));
  },
  nights(v) { setCfg(c => { const ks = c.kids.map(k => k.id), n = 7 - v; c.dish = DAYS.map((_, i) => i < n ? ks[i % ks.length] : 'p'); c.dishRotate = n % ks.length > 0; }, +v === 2 ? 'Five nights don’t split evenly, so the kids’ nights now move each week.' : 'Mom and Dad take Sunday. Two nights for each kid.'); },
  shift() { setCfg(c => { c.shift = (c.shift || 0) + 1; }, 'Turns moved by one kid.'); },
  drop(id) { const x = cfg().chores.find(y => y.id === id); if (x) setCfg(c => { c.chores = c.chores.filter(y => y.id !== id); }, `Removed ${x.name}.`); }
};
const sets = {
  kname(v, id) { if (v.trim()) setCfg(c => { c.kids.find(k => k.id === id).name = v.trim(); }); else draw(); },
  amount(v) { const n = amountOf(v); if (n > 0) setCfg(c => { c.amount = n; }); else { toast('Enter an amount above zero, like 10.'); draw(); } },
  dock(v) { const n = amountOf(v); if (n >= 0) setCfg(c => { c.dock = n; }); else { toast('Enter an amount like 2, or 0 for nothing off.'); draw(); } },
  rule(v, k) { const n = amountOf(v); if (n >= 0 && (k !== 'sAfter' || Number.isInteger(n))) setCfg(c => { c[k] = n; }); else { toast('Enter a number, 0 or more.'); draw(); } },
  flag(v, k) { setCfg(c => { c[k] = v; }); },
  dish(v, i) { setCfg(c => { c.dish[+i] = v; }); },
  drot(v) { setCfg(c => { c.dishRotate = v; }); },
  cname(v, id) { if (v.trim()) setCfg(c => { c.chores.find(x => x.id === id).name = v.trim(); }); else draw(); },
  cwho(v, id) { setCfg(c => { c.chores.find(x => x.id === id).who = v; }); },
  cday(v, id) { setCfg(c => { c.chores.find(x => x.id === id).day = +v; }); }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (!b || b.disabled) return; if (typing()) document.activeElement.blur(); acts[b.dataset.do](b.dataset.v); });
document.addEventListener('input', e => { const k = e.target.dataset.ev; if (k && S.form) { if (k === 'kids') S.form.kids = [...document.querySelectorAll('[data-ev=kids]:checked')].map(x => x.value); else S.form[k] = e.target.value; if (k === 'repeat') draw(); } if (e.target.matches('[data-draft]')) S.draft[e.target.id] = e.target.value; });
document.addEventListener('change', e => { const f = e.target.dataset.set; if (f) sets[f](e.target.type === 'checkbox' ? e.target.checked : e.target.value, e.target.dataset.v); });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('#main input[data-set]')) e.target.blur(); });
document.addEventListener('submit', e => {
  e.preventDefault();
  if (e.target.id === 'load') return void loadAll($('#load-text').value);
  if (e.target.id === 'names') {
    const names = cfg().kids.map(k => $('#first-' + k.id).value.trim());
    if (names.some(n => !n)) return toast('Type all three names first.');
    document.activeElement?.blur?.();
    return void setCfg(c => { c.kids.forEach((k, i) => { k.name = names[i]; }); }, null);
  }
  if (e.target.id === 'evform') { if (typing()) document.activeElement.blur(); return saveEvent(); }
  const name = $('#add-name').value.trim(), who = $('#add-who').value, day = +$('#add-day').value;
  if (!name) return toast('Type the chore’s name first.');
  document.activeElement?.blur?.(); $('#add-name').value = '';
  S.draft = Object.fromEntries(Object.entries(S.draft).filter(([k]) => !k.startsWith('add-')));
  setCfg(c => { c.chores.push({ id: 'c' + Date.now().toString(36), name, who, day }); }, `Added ${name}.`);
});
const route = () => { let h = location.hash.slice(1); if (me.role !== 'parent' && ['payday', 'setup'].includes(h)) h = 'chores'; if (views[h] && h !== S.tab) { S.tab = h; document.activeElement?.blur?.(); scrollTo(0, 0); } draw(); };
addEventListener('hashchange', route);
let day = today();
setInterval(() => { if (today() !== day) { if (S.week === monday(day)) S.week = monday(today()); day = today(); draw(); } }, 30000);

// ---------- Start ----------
export function start(store, person) {
  db = store; me = person;
  try { S.kid = localStorage.getItem('chores-kid') || S.kid; } catch {}
  if (me.kid) S.kid = me.kid;
  for (const a of document.querySelectorAll('nav a')) if (me.role !== 'parent' && ['#payday', '#setup'].includes(a.hash)) a.remove();
  $('nav div').style.gridTemplateColumns = `repeat(${document.querySelectorAll('nav a').length},minmax(0,1fr))`;
  route();
  const got = {}, slow = setTimeout(() => note('Your saved chores can’t be reached yet. Still trying.'), 10000);
  const seen = (what, snap) => { if (!snap.metadata.fromCache) got[what] = 1; if (!S.ready && got.c && got.w && got.p && got.e) { S.ready = true; clearTimeout(slow); note(''); }
    if (S.ready && !S.off) { note(!S.cfg && me.role !== 'parent' ? 'A parent needs to set up the chart first.' : ''); if (!S.cfg && me.role === 'parent' && !location.hash) location.hash = 'setup'; } draw(); };
  const dead = () => { clearTimeout(slow); S.off = true; note('The connection to your saved chores was lost. Close this page and open it again.'); draw(); };
  db.doc('config/main').onSnapshot(s => { S.cfg = s.exists ? s.data() : null; seen('c', s); }, dead);
  db.collection('weeks').onSnapshot(s => { S.weeks = Object.fromEntries(s.docs.map(d => [d.id, d.data()])); seen('w', s); }, dead);
  db.collection('events').onSnapshot(s => { S.events = s.docs.map(d => ({ ...d.data(), id: d.id, kids: d.data().kids || [] })); seen('e', s); }, dead);
  db.collection('payouts').onSnapshot(s => { S.pays = s.docs.map(d => ({ id: d.id, ...d.data() })); seen('p', s); }, dead);
}
