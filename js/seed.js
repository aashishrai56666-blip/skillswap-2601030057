/*
 * Starting data for the demo. All members and offers are fictional.
 *
 * Times are set relative to the moment the demo starts, so there is always a
 * session in progress, one starting within 2 hours, and slots for the week.
 * Every past session goes through the same credit rules as a live one: the
 * learner is charged, and the mentor is paid on completion.
 */
var SkillSwapSeed = (function () {
  'use strict';

  var MIN = 60 * 1000, HOUR = 60 * MIN, DAY = 24 * HOUR;

  var MEMBERS = [
    { id: 'm1', name: 'Aarav Mehta', note: 'New member' },
    { id: 'm2', name: 'Diya Nair', note: 'Low on credits' },
    { id: 'm3', name: 'Kabir Sethi', note: 'Busy learner' },
    { id: 'm4', name: 'Meera Joshi', note: 'Programming mentor' },
    { id: 'm5', name: 'Rohan Das', note: 'Music mentor' },
    { id: 'm6', name: 'Zoya Khan', note: 'Design mentor' }
  ];

  // [id, mentor, title, category, level, minutes, credits, slots]
  // A slot is either [day, hour, minute] from today, or a number of minutes from now.
  var OFFERS = [
    ['o1', 'm4', 'Python Basics for Beginners', 'Programming', 'Beginner', 60, 3, [75, [1, 17, 0], [2, 18, 0], [4, 11, 0]]],
    ['o2', 'm6', 'UI Design in Figma', 'Design', 'Beginner', 60, 3, [305, [1, 17, 30], [3, 16, 0], [5, 15, 0]]],
    ['o3', 'm5', 'Acoustic Guitar: First Chords', 'Music', 'Beginner', 30, 2, [15, [1, 19, 0], [3, 18, 0], [5, 18, 0]]],
    ['o4', 'm4', 'Data Structures Deep Dive', 'Programming', 'Advanced', 60, 5, [[1, 20, 0], [3, 19, 0], [6, 10, 0]]],
    ['o5', 'm2', 'Conversational Spanish', 'Languages', 'Beginner', 30, 1, [[1, 10, 0], [2, 10, 0], [3, 10, 0], [4, 10, 0]]],
    ['o6', 'm3', 'Calculus Problem Solving', 'Academics', 'Intermediate', 60, 4, [[2, 15, 0], [4, 15, 0], [6, 15, 0]]],
    ['o7', 'm6', 'Portfolio Review for Designers', 'Design', 'Advanced', 60, 5, [[2, 12, 0], [4, 17, 0]]],
    ['o8', 'm5', 'Music Production in Ableton', 'Music', 'Intermediate', 60, 4, [[2, 20, 0], [4, 20, 0], [6, 17, 0]]],
    ['o9', 'm2', 'Business English Writing', 'Languages', 'Intermediate', 60, 3, [[1, 14, 0], [3, 14, 0], [5, 11, 0]]],
    ['o10', 'm3', 'Public Speaking with Confidence', 'Life Skills', 'Beginner', 30, 2, [[1, 12, 0], [2, 12, 30], [3, 12, 0], [5, 12, 0]]],
    ['o11', 'm4', 'JavaScript for the Web', 'Programming', 'Intermediate', 60, 4, [[2, 9, 0], [4, 19, 0], [6, 19, 0]]],
    ['o12', 'm6', 'Logo Design Essentials', 'Design', 'Intermediate', 30, 2, [-60, [2, 16, 0], [4, 12, 0], [6, 13, 0]]],
    ['o13', 'm5', 'Linear Algebra Made Visual', 'Academics', 'Advanced', 60, 5, [[3, 9, 0], [5, 9, 0]]],
    ['o14', 'm2', 'Home Cooking on a Budget', 'Life Skills', 'Beginner', 60, 2, [[2, 19, 0], [5, 19, 0]]],
    ['o15', 'm3', 'Git and GitHub Workflow', 'Programming', 'Beginner', 30, 1, [[1, 9, 0], [3, 20, 30], [5, 20, 0]]],
    ['o16', 'm1', 'Photo Editing on Your Phone', 'Design', 'Beginner', 30, 2, [[1, 16, 0], [3, 17, 0], [5, 16, 0]]]
  ];

  // Finished sessions: [offer, learner, days ago, hour, rating]. null = not rated yet.
  var HISTORY = [
    ['o5', 'm3', 20, 10, 5],
    ['o1', 'm2', 19, 17, 5],
    ['o2', 'm5', 19, 12, 4],
    ['o10', 'm4', 18, 12, 4],
    ['o3', 'm6', 17, 18, 5],
    ['o6', 'm5', 16, 15, 4],
    ['o9', 'm6', 15, 14, 4],
    ['o15', 'm2', 14, 9, 5],
    ['o4', 'm6', 13, 19, 5],
    ['o12', 'm2', 12, 16, 4],
    ['o14', 'm4', 11, 19, 5],
    ['o8', 'm2', 10, 20, 4],
    ['o13', 'm6', 9, 9, 4],
    ['o11', 'm5', 8, 19, 5],
    ['o7', 'm4', 6, 17, 5],
    ['o1', 'm6', 5, 17, 4],
    ['o2', 'm4', 4, 16, 5],
    ['o12', 'm5', 2, 16, null]
  ];

  function code(n) { // stable, readable IDs for the sample bookings
    return 'SS-DEMO' + (n < 10 ? '0' : '') + n;
  }

  function create(now) {
    var five = 5 * MIN;

    function at(day, hour, minute) {
      var d = new Date(now);
      d.setDate(d.getDate() + day);
      d.setHours(hour, minute || 0, 0, 0);
      return d.getTime();
    }
    function slotTime(s) {
      // Relative slots are rounded up to the next 5 minutes.
      return Array.isArray(s) ? at(s[0], s[1], s[2]) : Math.ceil((now + s * MIN) / five) * five;
    }

    var state = {
      version: 1,
      createdAt: now,
      members: MEMBERS.map(function (m) { return { id: m.id, name: m.name, note: m.note }; }),
      offers: OFFERS.map(function (o) {
        return {
          id: o[0], mentorId: o[1], title: o[2], category: o[3], level: o[4], duration: o[5], cost: o[6],
          slots: o[7].map(function (s, i) { return { id: o[0] + '-' + (i + 1), start: slotTime(s) }; }),
          createdAt: now - 30 * DAY
        };
      }),
      bookings: [],
      ledger: []
    };

    function offer(id) { return state.offers.filter(function (o) { return o.id === id; })[0]; }

    function addBooking(offerId, learnerId, start, slotId, createdAt) {
      var o = offer(offerId);
      var b = {
        id: code(state.bookings.length + 1), offerId: o.id, slotId: slotId, learnerId: learnerId, mentorId: o.mentorId,
        title: o.title, category: o.category, start: start, duration: o.duration, cost: o.cost,
        status: 'Booked', rating: null, refund: null, createdAt: createdAt
      };
      state.bookings.push(b);
      addEntry(learnerId, 'booking', -o.cost, b, createdAt);
      return b;
    }
    function addEntry(memberId, type, amount, b, time) {
      state.ledger.push({ id: 'TX-DEMO' + (state.ledger.length + 1), memberId: memberId, type: type, amount: amount, bookingId: b.id, at: time });
    }

    HISTORY.forEach(function (h) {
      var start = at(-h[2], h[3]);
      var b = addBooking(h[0], h[1], start, null, start - 20 * HOUR);
      b.status = 'Completed';
      b.rating = h[4];
      b.closedAt = start + b.duration * MIN;
      addEntry(b.mentorId, 'earning', b.cost, b, b.closedAt);
    });

    // Diya cancelled one session late: cost 3, refund 1, so 2 credits went to the community pool.
    var lateStart = at(-3, 18);
    var late = addBooking('o1', 'm2', lateStart, null, lateStart - 24 * HOUR);
    late.status = 'Cancelled';
    late.refund = 1;
    late.closedAt = lateStart - HOUR;
    addEntry('m2', 'refund', 1, late, late.closedAt);

    function bookSlot(offerId, learnerId, index, hoursAgo) {
      var s = offer(offerId).slots[index];
      addBooking(offerId, learnerId, s.start, s.id, now - hoursAgo * HOUR);
    }

    // Kabir: one session in progress, one starting in about 1 hour, one in about 5 hours.
    var running = Math.floor((now - 20 * MIN) / five) * five;
    offer('o1').slots.unshift({ id: 'o1-live', start: running });
    bookSlot('o1', 'm3', 0, 26);
    offer('o9').slots.unshift({ id: 'o9-soon', start: slotTime(60) });
    bookSlot('o9', 'm3', 0, 20);
    bookSlot('o2', 'm3', 0, 18);

    // Zoya's portfolio review is fully booked.
    bookSlot('o7', 'm5', 0, 16);
    bookSlot('o7', 'm4', 1, 12);

    state.ledger.sort(function (a, b) { return a.at - b.at; });
    return state;
  }

  return { create: create, MEMBERS: MEMBERS };
})();

if (typeof module !== 'undefined') module.exports = SkillSwapSeed;
