/*
 * Tests for the rules engine. Run with:  node --test
 * Each scenario from the problem statement has its own test, and the clock is
 * passed in, so "1 hour before start" is tested exactly.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../js/engine.js');
const Seed = require('../js/seed.js');

const NOW = new Date(2026, 5, 10, 10, 0).getTime();
const { HOUR, MIN, DAY } = E;

// Two mentors and three learners, all starting with 10 credits.
function world() {
  const s = { version: 1, createdAt: NOW, members: [], offers: [], bookings: [], ledger: [] };
  ['ann', 'ben', 'cat', 'dev', 'eve'].forEach((id) => s.members.push({ id, name: id, note: '' }));
  return s;
}
function offer(s, mentor, cost, starts, duration = 60, extra = {}) {
  const r = E.createOffer(s, mentor, { title: 'Offer by ' + mentor, category: 'Music', level: 'Beginner', duration, cost, slots: starts, ...extra }, NOW);
  assert.ok(r.ok, JSON.stringify(r.errors));
  return r.offer;
}
const codes = (r) => r.errors.map((e) => e.code);
function honest(s) {
  for (const m of s.members) {
    const sum = s.ledger.filter((e) => e.memberId === m.id).reduce((a, e) => a + e.amount, 0);
    assert.equal(E.balance(s, m.id), 10 + sum);
    assert.ok(E.balance(s, m.id) >= 0);
  }
  assert.ok(E.audit(s).balanced, JSON.stringify(E.audit(s)));
}

test('booking a 3-credit session with 10 credits leaves 7 and writes a ledger entry', () => {
  const s = world(); const o = offer(s, 'ann', 3, [NOW + DAY]);
  const r = E.book(s, 'cat', o.id, o.slots[0].id, NOW);
  assert.ok(r.ok);
  assert.match(r.booking.id, /^SS-[A-Z0-9]{6}$/);
  assert.equal(E.balance(s, 'cat'), 7);
  assert.equal(E.balance(s, 'ann'), 10, 'mentor is not paid at booking time');
  assert.deepEqual(s.ledger.map((e) => [e.memberId, e.type, e.amount, e.bookingId]), [['cat', 'booking', -3, r.booking.id]]);
  honest(s);
});

test('not enough credits: a 5-credit session with 4 credits is blocked', () => {
  const s = world();
  const a = offer(s, 'ann', 5, [NOW + DAY, NOW + 2 * DAY]), b = offer(s, 'ben', 1, [NOW + 3 * DAY]);
  E.book(s, 'cat', a.id, a.slots[0].id, NOW); E.book(s, 'cat', b.id, b.slots[0].id, NOW);
  assert.equal(E.balance(s, 'cat'), 4);
  const r = E.book(s, 'cat', a.id, a.slots[1].id, NOW);
  assert.deepEqual(codes(r), ['CREDITS']);
  assert.equal(E.balance(s, 'cat'), 4); assert.equal(s.bookings.length, 2);
});

test('spending exactly all credits is allowed', () => {
  const s = world(); const a = offer(s, 'ann', 5, [NOW + DAY, NOW + 2 * DAY]);
  assert.ok(E.book(s, 'cat', a.id, a.slots[0].id, NOW).ok);
  assert.ok(E.book(s, 'cat', a.id, a.slots[1].id, NOW).ok);
  assert.equal(E.balance(s, 'cat'), 0);
});

test('own offer is blocked', () => {
  const s = world(); const o = offer(s, 'ann', 2, [NOW + DAY]);
  assert.deepEqual(codes(E.book(s, 'ann', o.id, o.slots[0].id, NOW)), ['OWN_OFFER']);
});

test('taken slot, past slot and missing slot are blocked', () => {
  const s = world(); const o = offer(s, 'ann', 2, [NOW + HOUR, NOW + DAY]);
  E.book(s, 'cat', o.id, o.slots[1].id, NOW);
  assert.deepEqual(codes(E.book(s, 'dev', o.id, o.slots[1].id, NOW)), ['SLOT_TAKEN']);
  assert.deepEqual(codes(E.book(s, 'cat', o.id, o.slots[1].id, NOW)), ['SLOT_TAKEN']);
  assert.deepEqual(codes(E.book(s, 'dev', o.id, o.slots[0].id, NOW + HOUR)), ['SLOT_PAST']);
  assert.deepEqual(codes(E.book(s, 'dev', o.id, null, NOW)), ['NO_SLOT']);
});

test('fourth active booking is blocked, and allowed again after a cancellation', () => {
  const s = world(); const o = offer(s, 'ann', 1, [1, 2, 3, 4].map((d) => NOW + d * DAY));
  const ids = [0, 1, 2].map((i) => E.book(s, 'cat', o.id, o.slots[i].id, NOW).booking.id);
  assert.deepEqual(codes(E.book(s, 'cat', o.id, o.slots[3].id, NOW)), ['LIMIT']);
  E.cancel(s, 'cat', ids[0], NOW);
  assert.ok(E.book(s, 'cat', o.id, o.slots[3].id, NOW).ok);
});

test('overlapping sessions are blocked, back-to-back sessions are not', () => {
  const s = world(); const t = NOW + DAY;
  const a = offer(s, 'ann', 1, [t]), b = offer(s, 'ben', 1, [t + 30 * MIN]), c = offer(s, 'eve', 1, [t + 60 * MIN]);
  assert.ok(E.book(s, 'cat', a.id, a.slots[0].id, NOW).ok);
  assert.deepEqual(codes(E.book(s, 'cat', b.id, b.slots[0].id, NOW)), ['OVERLAP']);
  assert.ok(E.book(s, 'cat', c.id, c.slots[0].id, NOW).ok);
});

test('a mentor cannot be booked twice for the same time through two offers', () => {
  const s = world(); const t = NOW + DAY;
  const a = offer(s, 'ann', 1, [t]), b = offer(s, 'ann', 1, [t]);
  E.book(s, 'cat', a.id, a.slots[0].id, NOW);
  assert.equal(E.openSlots(s, b, NOW).length, 0);
  assert.deepEqual(codes(E.book(s, 'dev', b.id, b.slots[0].id, NOW)), ['SLOT_TAKEN']);
});

test('cancelling follows the 2-hour rule and reopens the slot', () => {
  for (const [before, cost, refund] of [[5 * HOUR, 3, 3], [2 * HOUR, 3, 3], [2 * HOUR - 1, 3, 1], [HOUR, 3, 1], [HOUR, 1, 0], [HOUR, 2, 1], [HOUR, 4, 2], [HOUR, 5, 2]]) {
    const s = world(); const o = offer(s, 'ann', cost, [NOW + 6 * HOUR]);
    const b = E.book(s, 'cat', o.id, o.slots[0].id, NOW).booking;
    const r = E.cancel(s, 'cat', b.id, b.start - before);
    assert.equal(r.refund.amount, refund, `${before / HOUR} h before, cost ${cost}`);
    assert.equal(E.balance(s, 'cat'), 10 - cost + refund);
    assert.equal(s.ledger.at(-1).type, 'refund');
    assert.equal(E.slotStatus(s, o, o.slots[0], b.start - before), 'open');
    assert.ok(E.book(s, 'dev', o.id, o.slots[0].id, b.start - before).ok, 'someone else can book it');
    honest(s);
  }
});

test('invalid cancellations are rejected', () => {
  const s = world(); const o = offer(s, 'ann', 3, [NOW + HOUR, NOW + DAY]);
  const b = E.book(s, 'cat', o.id, o.slots[0].id, NOW).booking;
  const c = E.book(s, 'cat', o.id, o.slots[1].id, NOW).booking;
  assert.deepEqual(codes(E.cancel(s, 'dev', b.id, NOW)), ['NOT_YOURS']);
  assert.deepEqual(codes(E.cancel(s, 'cat', b.id, NOW + HOUR)), ['STARTED']);
  E.complete(s, 'ann', b.id, NOW + 2 * HOUR);
  assert.deepEqual(codes(E.cancel(s, 'cat', b.id, NOW + 2 * HOUR)), ['STATUS']);
  E.cancel(s, 'cat', c.id, NOW);
  assert.deepEqual(codes(E.cancel(s, 'cat', c.id, NOW)), ['STATUS'], 'no second refund');
  honest(s);
});

test('a session can be completed only by its mentor, after it starts, once', () => {
  const s = world(); const o = offer(s, 'ann', 4, [NOW + HOUR, NOW + DAY]);
  const b = E.book(s, 'cat', o.id, o.slots[0].id, NOW).booking;
  assert.deepEqual(codes(E.complete(s, 'ann', b.id, b.start - 1)), ['NOT_STARTED']);
  assert.deepEqual(codes(E.complete(s, 'cat', b.id, b.start)), ['NOT_YOURS']);
  assert.equal(E.balance(s, 'ann'), 10);
  assert.ok(E.complete(s, 'ann', b.id, b.start).ok);
  assert.equal(E.balance(s, 'ann'), 14);
  assert.equal(s.ledger.at(-1).type, 'earning');
  assert.deepEqual(codes(E.complete(s, 'ann', b.id, b.start + 1)), ['STATUS'], 'not paid twice');
  const c = E.book(s, 'cat', o.id, o.slots[1].id, NOW).booking;
  E.cancel(s, 'cat', c.id, NOW);
  assert.deepEqual(codes(E.complete(s, 'ann', c.id, c.start + 1)), ['STATUS'], 'cancelled cannot be completed');
  assert.equal(E.balance(s, 'ann'), 14);
  honest(s);
});

test('a completed session is rated once, from 1 to 5, and the average updates', () => {
  const s = world(); const o = offer(s, 'ann', 1, [NOW + HOUR, NOW + 3 * HOUR]);
  const b = E.book(s, 'cat', o.id, o.slots[0].id, NOW).booking, c = E.book(s, 'dev', o.id, o.slots[1].id, NOW).booking;
  assert.deepEqual(codes(E.rate(s, 'cat', b.id, 5)), ['STATUS']);
  E.complete(s, 'ann', b.id, NOW + DAY); E.complete(s, 'ann', c.id, NOW + DAY);
  for (const bad of [0, 6, 2.5, '4', undefined]) assert.deepEqual(codes(E.rate(s, 'cat', b.id, bad)), ['SCORE']);
  assert.deepEqual(codes(E.rate(s, 'dev', b.id, 5)), ['NOT_YOURS']);
  assert.ok(E.rate(s, 'cat', b.id, 5).ok);
  assert.deepEqual(codes(E.rate(s, 'cat', b.id, 1)), ['RATED']);
  E.rate(s, 'dev', c.id, 2);
  assert.deepEqual(E.rating(s, o.id), { count: 2, average: 3.5 });
});

test('invalid offers are rejected with one message per field', () => {
  const s = world();
  const good = { title: 'Chess openings', category: 'Music', level: 'Beginner', duration: '30', cost: '2', slots: [NOW + DAY] };
  const bad = (change) => codes(E.createOffer(s, 'ann', { ...good, ...change }, NOW));
  assert.deepEqual(codes(E.createOffer(s, 'ann', {}, NOW)), ['TITLE', 'CATEGORY', 'LEVEL', 'DURATION', 'COST', 'SLOTS']);
  for (const title of ['', '   ', 'ab', '12345', 'x'.repeat(61)]) assert.deepEqual(bad({ title }), ['TITLE']);
  for (const cost of ['', '0', '6', '-1', '2.5', 'abc']) assert.deepEqual(bad({ cost }), ['COST']);
  assert.deepEqual(bad({ duration: '45' }), ['DURATION']);
  for (const slots of [[], [''], [NaN], [NOW], [NOW - 1], [NOW + 7 * DAY + 1], [NOW + DAY, NOW + DAY], [NOW + DAY, NOW + DAY + 29 * MIN]]) assert.deepEqual(bad({ slots }), ['SLOTS']);
  assert.equal(s.offers.length, 0);
  assert.ok(E.createOffer(s, 'ann', good, NOW).ok);
});

test('search, both filters and sorting work together', () => {
  const s = Seed.create(NOW);
  const titles = (q) => E.searchOffers(s, q, NOW).map((o) => o.title);
  assert.ok(titles({}).length >= 12);
  assert.deepEqual(titles({ text: '  ZOYA ', category: 'Design', level: 'Intermediate' }), ['Logo Design Essentials']);
  assert.deepEqual(titles({ text: 'meera', category: 'Programming', sort: 'cost-desc' }), ['Data Structures Deep Dive', 'JavaScript for the Web', 'Python Basics for Beginners']);
  assert.deepEqual(titles({ text: 'nothing like this' }), []);
  const up = E.searchOffers(s, { sort: 'rating-asc' }, NOW), down = E.searchOffers(s, { sort: 'rating-desc' }, NOW);
  assert.equal(up.at(-1).id, 'o16'); assert.equal(down.at(-1).id, 'o16');
});

test('the starting data is valid at any time of day', () => {
  for (let h = 0; h < 24; h++) {
    const now = new Date(2026, 11, 15, h, 37).getTime(); const s = Seed.create(now);
    honest(s);
    assert.deepEqual(s.members.map((m) => E.activeCount(s, m.id)), [0, 0, 3, 1, 1, 0]);
    assert.equal(E.balance(s, 'm1'), 10); assert.equal(E.balance(s, 'm2'), 4);
    const full = s.offers.filter((o) => !E.openSlots(s, o, now).length).map((o) => o.id);
    assert.deepEqual(full, ['o7']);
    for (const o of s.offers) for (const x of o.slots) assert.ok(x.start < now + 7 * DAY);
    const kabir = s.bookings.filter((b) => b.learnerId === 'm3' && b.status === 'Booked' && b.start > now);
    assert.deepEqual(kabir.map((b) => E.refundFor(b, now).amount).sort(), [1, 3]);
    assert.deepEqual(codes(E.book(s, 'm5', 'o10', 'o10-2', now)), ['OVERLAP']);
    assert.deepEqual(codes(E.book(s, 'm2', 'o4', 'o4-1', now)), ['CREDITS']);
    assert.deepEqual(codes(E.book(s, 'm3', 'o3', 'o3-2', now)), ['LIMIT']);
    assert.ok(E.book(s, 'm1', 'o1', 'o1-2', now).ok);
  }
});

test('credits stay balanced through 20,000 random actions', () => {
  let now = NOW; const s = Seed.create(now);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  let done = 0;
  for (let i = 0; i < 20000; i++) {
    now += Math.floor(Math.random() * 20 * MIN);
    const who = pick(s.members).id, o = pick(s.offers.slice(-40)), b = pick(s.bookings.slice(-12));
    const r = pick([
      () => E.book(s, who, o.id, pick(o.slots).id, now),
      () => E.book(s, who, o.id, pick(o.slots).id, now),
      () => E.cancel(s, Math.random() < .5 ? b.learnerId : who, b.id, now),
      () => E.complete(s, b.mentorId, b.id, now),
      () => E.rate(s, b.learnerId, b.id, 1 + Math.floor(Math.random() * 5)),
      () => E.createOffer(s, who, { title: 'Random', category: 'Music', level: 'Beginner', duration: pick([30, 60]), cost: pick([1, 2, 3, 4, 5]), slots: [now + Math.random() * 7 * DAY] }, now)
    ])();
    if (r.ok) done++;
    if (i % 100 === 0) {
      honest(s);
      for (const m of s.members) assert.ok(E.activeCount(s, m.id) <= 3);
      assert.equal(new Set(s.bookings.map((x) => x.id)).size, s.bookings.length);
      const live = s.bookings.filter((x) => x.slotId && x.status !== 'Cancelled').map((x) => x.slotId);
      assert.equal(new Set(live).size, live.length, 'one learner per slot');
    }
  }
  assert.ok(done > 1000, 'enough actions succeeded: ' + done);
  honest(s);
});

test('the CSV export escapes commas, quotes and formulas', () => {
  const s = world(); const o = offer(s, 'ann', 2, [NOW + DAY], 60, { title: '=SUM(A1), "hi"' });
  E.book(s, 'cat', o.id, o.slots[0].id, NOW);
  const csv = E.ledgerCsv(s, 'cat');
  assert.ok(csv.includes('"\'=SUM(A1), ""hi"""'));
  assert.ok(csv.trim().endsWith(',-2,8'));
});
