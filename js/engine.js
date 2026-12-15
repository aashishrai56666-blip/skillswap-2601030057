/*
 * SkillSwap rules engine
 * ----------------------
 * Every rule about bookings, cancellations, completions, ratings and credits
 * lives in this file. The screens never change data themselves: they call a
 * function here, and it either applies the whole change or rejects it with
 * a message.
 *
 * Two ideas keep the credits honest:
 *   1. A balance is never stored. It is always 10 + the sum of ledger entries.
 *   2. Slot availability and average ratings are never stored either. They are
 *      worked out from the bookings, so they cannot go out of date.
 *
 * `now` is passed in (milliseconds) so the tests can control the clock.
 * The app always passes the real current time, Date.now().
 */
var SkillSwapEngine = (function () {
  'use strict';

  var MIN = 60 * 1000;
  var HOUR = 60 * MIN;
  var DAY = 24 * HOUR;

  var STARTING_CREDITS = 10;
  var MAX_ACTIVE = 3;
  var FULL_REFUND_WINDOW = 2 * HOUR;
  var SLOT_WINDOW_DAYS = 7;
  var MAX_SLOTS_PER_OFFER = 10;

  var CATEGORIES = ['Programming', 'Design', 'Languages', 'Music', 'Academics', 'Life Skills'];
  var LEVELS = ['Beginner', 'Intermediate', 'Advanced'];
  var DURATIONS = [30, 60];

  var BOOKED = 'Booked';
  var COMPLETED = 'Completed';
  var CANCELLED = 'Cancelled';

  // ---------- small helpers ----------

  function ok(data) { return Object.assign({ ok: true }, data); }
  function fail(errors) { return { ok: false, errors: [].concat(errors) }; }
  function issue(code, message, field) { return { code: code, message: message, field: field }; }
  function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }

  function find(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function randomCode(length) {
    // No 0/O or 1/I, so an ID is easy to read aloud.
    var alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    var out = '';
    for (var i = 0; i < length; i++) out += alphabet[Math.floor(Math.random() * alphabet.length)];
    return out;
  }

  function uniqueId(prefix, length, list) {
    var id;
    do { id = prefix + randomCode(length); } while (find(list, id));
    return id;
  }

  function formatWhen(ms) {
    return new Date(ms).toLocaleString('en-IN', {
      weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true
    });
  }

  // Two time ranges overlap when each one starts before the other ends.
  // Back-to-back sessions (5:00-6:00 and 6:00-7:00) do not overlap.
  function overlaps(startA, minutesA, startB, minutesB) {
    return startA < startB + minutesB * MIN && startB < startA + minutesA * MIN;
  }

  // ---------- reading the state ----------

  function ledgerFor(state, memberId) {
    return state.ledger.filter(function (e) { return e.memberId === memberId; });
  }

  function balance(state, memberId) {
    return ledgerFor(state, memberId).reduce(function (sum, e) { return sum + e.amount; }, STARTING_CREDITS);
  }

  function bookingsAsLearner(state, memberId) {
    return state.bookings.filter(function (b) { return b.learnerId === memberId; });
  }

  function bookingsAsMentor(state, memberId) {
    return state.bookings
      .filter(function (b) { return b.mentorId === memberId; })
      .sort(function (a, b) { return a.start - b.start; });
  }

  function activeCount(state, memberId) {
    return bookingsAsLearner(state, memberId).filter(function (b) { return b.status === BOOKED; }).length;
  }

  // A session (as learner or mentor) that this member has at the given time.
  function clashFor(state, memberId, start, minutes) {
    for (var i = 0; i < state.bookings.length; i++) {
      var b = state.bookings[i];
      if (b.status === CANCELLED) continue;
      if (b.learnerId !== memberId && b.mentorId !== memberId) continue;
      if (overlaps(start, minutes, b.start, b.duration)) return b;
    }
    return null;
  }

  // 'past' | 'taken' | 'busy' | 'open'
  function slotStatus(state, offer, slot, now) {
    if (slot.start <= now) return 'past';
    var taken = state.bookings.some(function (b) { return b.slotId === slot.id && b.status !== CANCELLED; });
    if (taken) return 'taken';
    // The same mentor may be teaching or learning somewhere else at this time.
    if (clashFor(state, offer.mentorId, slot.start, offer.duration)) return 'busy';
    return 'open';
  }

  function openSlots(state, offer, now) {
    return offer.slots.filter(function (s) { return slotStatus(state, offer, s, now) === 'open'; });
  }

  function rating(state, offerId) {
    var scores = state.bookings
      .filter(function (b) { return b.offerId === offerId && b.rating; })
      .map(function (b) { return b.rating; });
    var total = scores.reduce(function (a, b) { return a + b; }, 0);
    return { count: scores.length, average: scores.length ? total / scores.length : 0 };
  }

  // Search, both filters and the sort always apply together.
  function searchOffers(state, query, now) {
    var text = (query.text || '').trim().toLowerCase();
    var list = state.offers.filter(function (o) {
      var mentor = find(state.members, o.mentorId);
      var matchesText = !text ||
        o.title.toLowerCase().indexOf(text) !== -1 ||
        mentor.name.toLowerCase().indexOf(text) !== -1;
      return matchesText &&
        (!query.category || o.category === query.category) &&
        (!query.level || o.level === query.level);
    });

    function byRating(direction) {
      return function (a, b) {
        var ra = rating(state, a.id), rb = rating(state, b.id);
        // Offers without a rating always go last, whichever way we sort.
        if (!ra.count || !rb.count) return (rb.count ? 1 : 0) - (ra.count ? 1 : 0);
        return direction * (ra.average - rb.average) || rb.count - ra.count;
      };
    }
    var sorts = {
      'rating-desc': byRating(-1),
      'rating-asc': byRating(1),
      'cost-asc': function (a, b) { return a.cost - b.cost; },
      'cost-desc': function (a, b) { return b.cost - a.cost; }
    };
    return list.sort(sorts[query.sort] || sorts['rating-desc']);
  }

  // ---------- booking ----------

  // Returns every reason a booking is not allowed (an empty list means it is).
  function bookingProblems(state, learnerId, offerId, slotId, now) {
    var learner = find(state.members, learnerId);
    var offer = find(state.offers, offerId);
    if (!learner) return [issue('MEMBER', 'Choose a member before booking.')];
    if (!offer) return [issue('OFFER', 'This offer no longer exists.')];

    var problems = [];
    if (offer.mentorId === learnerId) {
      problems.push(issue('OWN_OFFER', 'This is your own offer. You cannot book a session with yourself.'));
    }

    var slot = find(offer.slots, slotId);
    if (!slot) {
      problems.push(issue('NO_SLOT', 'Choose a time slot first.'));
    } else {
      var status = slotStatus(state, offer, slot, now);
      if (status === 'past') {
        problems.push(issue('SLOT_PAST', 'Slot unavailable: ' + formatWhen(slot.start) + ' is in the past.'));
      } else if (status === 'taken') {
        problems.push(issue('SLOT_TAKEN', 'Slot unavailable: this time is already booked.'));
      } else if (status === 'busy' && offer.mentorId !== learnerId) {
        problems.push(issue('SLOT_TAKEN', 'Slot unavailable: the mentor has another session at this time.'));
      }
    }

    var active = activeCount(state, learnerId);
    if (active >= MAX_ACTIVE) {
      problems.push(issue('LIMIT', 'Booking limit reached: you already have ' + active + ' active bookings (maximum ' + MAX_ACTIVE + ').'));
    }

    if (slot && slot.start > now) {
      var clash = clashFor(state, learnerId, slot.start, offer.duration);
      // If the learner already holds this exact slot, "already booked" says it all.
      if (clash && clash.slotId !== slot.id) {
        problems.push(issue('OVERLAP', 'Time clash: this overlaps your session "' + clash.title + '" at ' + formatWhen(clash.start) + '.'));
      }
    }

    var credits = balance(state, learnerId);
    if (credits < offer.cost) {
      problems.push(issue('CREDITS', 'Not enough credits: this costs ' + offer.cost + ' and you have ' + credits + '.'));
    }
    return problems;
  }

  function book(state, learnerId, offerId, slotId, now) {
    var problems = bookingProblems(state, learnerId, offerId, slotId, now);
    if (problems.length) return fail(problems);

    var offer = find(state.offers, offerId);
    var slot = find(offer.slots, slotId);
    var booking = {
      id: uniqueId('SS-', 6, state.bookings),
      offerId: offer.id,
      slotId: slot.id,
      learnerId: learnerId,
      mentorId: offer.mentorId,
      title: offer.title,
      category: offer.category,
      start: slot.start,
      duration: offer.duration,
      cost: offer.cost,
      status: BOOKED,
      rating: null,
      refund: null,
      createdAt: now
    };
    state.bookings.push(booking);
    addEntry(state, learnerId, 'booking', -offer.cost, booking, now);
    return ok({ booking: booking });
  }

  // The only function that moves credits.
  function addEntry(state, memberId, type, amount, booking, now) {
    state.ledger.push({
      id: uniqueId('TX-', 8, state.ledger),
      memberId: memberId,
      type: type,
      amount: amount,
      bookingId: booking.id,
      at: now
    });
  }

  // ---------- cancelling ----------

  function refundFor(booking, now) {
    var early = booking.start - now >= FULL_REFUND_WINDOW;
    return { full: early, amount: early ? booking.cost : Math.floor(booking.cost / 2) };
  }

  function cancelProblem(state, learnerId, bookingId, now) {
    var b = find(state.bookings, bookingId);
    if (!b) return issue('BOOKING', 'This booking does not exist.');
    if (b.learnerId !== learnerId) return issue('NOT_YOURS', 'Only the learner who booked this session can cancel it.');
    if (b.status === COMPLETED) return issue('STATUS', 'Not allowed: a completed session cannot be cancelled.');
    if (b.status === CANCELLED) return issue('STATUS', 'Not allowed: this session is already cancelled.');
    if (b.start <= now) return issue('STARTED', 'Not allowed: this session has already started, so it can no longer be cancelled.');
    return null;
  }

  function cancel(state, learnerId, bookingId, now) {
    var problem = cancelProblem(state, learnerId, bookingId, now);
    if (problem) return fail(problem);
    var b = find(state.bookings, bookingId);
    var refund = refundFor(b, now);
    b.status = CANCELLED; // this alone frees the slot, see slotStatus()
    b.refund = refund.amount;
    b.closedAt = now;
    addEntry(state, learnerId, 'refund', refund.amount, b, now);
    return ok({ booking: b, refund: refund });
  }

  // ---------- completing ----------

  function completeProblem(state, mentorId, bookingId, now) {
    var b = find(state.bookings, bookingId);
    if (!b) return issue('BOOKING', 'This booking does not exist.');
    if (b.mentorId !== mentorId) return issue('NOT_YOURS', 'Only the mentor of this session can mark it completed.');
    if (b.status === CANCELLED) return issue('STATUS', 'Not allowed: a cancelled session cannot be marked completed.');
    if (b.status === COMPLETED) return issue('STATUS', 'Not allowed: this session is already completed and paid.');
    if (b.start > now) return issue('NOT_STARTED', 'Not allowed yet: this session starts ' + formatWhen(b.start) + '. You can mark it completed after that.');
    return null;
  }

  function complete(state, mentorId, bookingId, now) {
    var problem = completeProblem(state, mentorId, bookingId, now);
    if (problem) return fail(problem);
    var b = find(state.bookings, bookingId);
    b.status = COMPLETED;
    b.closedAt = now;
    addEntry(state, mentorId, 'earning', b.cost, b, now);
    return ok({ booking: b });
  }

  // ---------- rating ----------

  function rate(state, learnerId, bookingId, score) {
    var b = find(state.bookings, bookingId);
    if (!b) return fail(issue('BOOKING', 'This booking does not exist.'));
    if (b.learnerId !== learnerId) return fail(issue('NOT_YOURS', 'Only the learner of this session can rate it.'));
    if (b.status !== COMPLETED) return fail(issue('STATUS', 'You can rate a session only after it is completed.'));
    if (b.rating) return fail(issue('RATED', 'Already rated: you gave this session ' + b.rating + ' out of 5, and each session can be rated only once.'));
    if ([1, 2, 3, 4, 5].indexOf(score) === -1) return fail(issue('SCORE', 'Choose a rating from 1 to 5 stars.'));
    b.rating = score;
    return ok({ booking: b, offerRating: rating(state, b.offerId) });
  }

  // ---------- creating an offer ----------

  function createOffer(state, mentorId, input, now) {
    var problems = [];
    var title = String(input.title || '').trim().replace(/\s+/g, ' ');
    var cost = input.cost === '' || input.cost == null ? NaN : Number(input.cost);
    var duration = Number(input.duration);

    if (!find(state.members, mentorId)) problems.push(issue('MEMBER', 'Choose a member first.'));
    if (!title) problems.push(issue('TITLE', 'Enter a title.', 'title'));
    else if (title.length < 3 || title.length > 60 || !/[a-zÀ-￿]/i.test(title)) {
      problems.push(issue('TITLE', 'Use a title of 3 to 60 characters that contains letters.', 'title'));
    }
    if (CATEGORIES.indexOf(input.category) === -1) problems.push(issue('CATEGORY', 'Choose a category.', 'category'));
    if (LEVELS.indexOf(input.level) === -1) problems.push(issue('LEVEL', 'Choose a level.', 'level'));
    if (DURATIONS.indexOf(duration) === -1) problems.push(issue('DURATION', 'Choose 30 or 60 minutes.', 'duration'));
    if (!(cost % 1 === 0 && cost >= 1 && cost <= 5)) {
      problems.push(issue('COST', 'Enter a whole number of credits from 1 to 5.', 'cost'));
    }

    var starts = (input.slots || []).filter(function (s) { return s !== '' && s != null; });
    if (!starts.length) {
      problems.push(issue('SLOTS', 'Add at least one time slot.', 'slots'));
    } else if (starts.some(function (s) { return typeof s !== 'number' || !isFinite(s); })) {
      problems.push(issue('SLOTS', 'One of the time slots is not a valid date and time.', 'slots'));
    } else if (starts.length > MAX_SLOTS_PER_OFFER) {
      problems.push(issue('SLOTS', 'Add at most ' + MAX_SLOTS_PER_OFFER + ' time slots.', 'slots'));
    } else {
      starts = starts.slice().sort(function (a, b) { return a - b; });
      if (starts[0] <= now) {
        problems.push(issue('SLOTS', 'Time slots must be in the future. ' + formatWhen(starts[0]) + ' has passed.', 'slots'));
      }
      if (starts[starts.length - 1] > now + SLOT_WINDOW_DAYS * DAY) {
        problems.push(issue('SLOTS', 'Time slots must be within the next ' + SLOT_WINDOW_DAYS + ' days.', 'slots'));
      }
      if (DURATIONS.indexOf(duration) !== -1) {
        for (var i = 1; i < starts.length; i++) {
          if (overlaps(starts[i - 1], duration, starts[i], duration)) {
            problems.push(issue('SLOTS', 'Two of your time slots overlap: ' + formatWhen(starts[i - 1]) + ' and ' + formatWhen(starts[i]) + '.', 'slots'));
            break;
          }
        }
        for (var j = 0; j < starts.length; j++) {
          var clash = clashFor(state, mentorId, starts[j], duration);
          if (clash) {
            problems.push(issue('SLOTS', 'You already have the session "' + clash.title + '" at ' + formatWhen(clash.start) + '.', 'slots'));
            break;
          }
        }
      }
    }
    if (problems.length) return fail(problems);

    var offer = {
      id: uniqueId('OF-', 5, state.offers),
      mentorId: mentorId,
      title: title,
      category: input.category,
      level: input.level,
      duration: duration,
      cost: cost,
      slots: [],
      createdAt: now
    };
    starts.forEach(function (start, index) { offer.slots.push({ id: offer.id + '-' + (index + 1), start: start }); });
    state.offers.push(offer);
    return ok({ offer: offer });
  }

  // ---------- credit audit ----------

  // Every credit ever issued must be in exactly one of three places.
  function audit(state) {
    var wallets = state.members.reduce(function (sum, m) { return sum + balance(state, m.id); }, 0);
    var held = 0, pool = 0;
    state.bookings.forEach(function (b) {
      if (b.status === BOOKED) held += b.cost;              // paid, session not finished yet
      if (b.status === CANCELLED) pool += b.cost - b.refund; // the part a late cancellation keeps
    });
    var issued = state.members.length * STARTING_CREDITS;
    return { wallets: wallets, held: held, pool: pool, issued: issued, balanced: wallets + held + pool === issued };
  }

  // ---------- extras ----------

  // Bookable offers in the categories this member has booked before, best rated first.
  function recommend(state, memberId, now, limit) {
    var mine = bookingsAsLearner(state, memberId);
    var counts = {}, seen = {};
    mine.forEach(function (b) {
      counts[b.category] = (counts[b.category] || 0) + 1;
      seen[b.offerId] = true;
    });
    return state.offers
      .filter(function (o) {
        return counts[o.category] && !seen[o.id] && o.mentorId !== memberId && openSlots(state, o, now).length;
      })
      .sort(function (a, b) {
        return rating(state, b.id).average - rating(state, a.id).average || counts[b.category] - counts[a.category];
      })
      .slice(0, limit || 3);
  }

  function leaderboard(state) {
    return state.members.map(function (m) {
      var done = state.bookings.filter(function (b) { return b.mentorId === m.id && b.status === COMPLETED; });
      var rated = done.filter(function (b) { return b.rating; });
      return {
        member: m,
        completed: done.length,
        earned: done.reduce(function (sum, b) { return sum + b.cost; }, 0),
        average: rated.length ? rated.reduce(function (sum, b) { return sum + b.rating; }, 0) / rated.length : 0
      };
    }).filter(function (row) { return row.completed > 0; })
      .sort(function (a, b) { return b.completed - a.completed || b.average - a.average; });
  }

  function ledgerCsv(state, memberId) {
    function cell(value) {
      var text = String(value);
      // A leading = + - @ in a title would run as a formula in a spreadsheet.
      if (typeof value === 'string' && /^[=+\-@]/.test(text)) text = "'" + text;
      return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
    }
    var running = STARTING_CREDITS;
    var rows = [['Date', 'Type', 'Session', 'Booking ID', 'Amount', 'Balance'], ['', 'Starting credits', '', '', STARTING_CREDITS, running]];
    ledgerFor(state, memberId).forEach(function (e) {
      running += e.amount;
      rows.push([new Date(e.at).toLocaleString('en-IN'), e.type, find(state.bookings, e.bookingId).title, e.bookingId, e.amount, running]);
    });
    return rows.map(function (r) { return r.map(cell).join(','); }).join('\r\n');
  }

  return {
    MIN: MIN, HOUR: HOUR, DAY: DAY,
    STARTING_CREDITS: STARTING_CREDITS, MAX_ACTIVE: MAX_ACTIVE, SLOT_WINDOW_DAYS: SLOT_WINDOW_DAYS,
    MAX_SLOTS_PER_OFFER: MAX_SLOTS_PER_OFFER,
    CATEGORIES: CATEGORIES, LEVELS: LEVELS, DURATIONS: DURATIONS,
    BOOKED: BOOKED, COMPLETED: COMPLETED, CANCELLED: CANCELLED,
    find: find, plural: plural, formatWhen: formatWhen,
    ledgerFor: ledgerFor, balance: balance, activeCount: activeCount,
    bookingsAsLearner: bookingsAsLearner, bookingsAsMentor: bookingsAsMentor,
    slotStatus: slotStatus, openSlots: openSlots, rating: rating, searchOffers: searchOffers,
    bookingProblems: bookingProblems, book: book,
    refundFor: refundFor, cancelProblem: cancelProblem, cancel: cancel,
    completeProblem: completeProblem, complete: complete,
    rate: rate, createOffer: createOffer,
    audit: audit, recommend: recommend, leaderboard: leaderboard, ledgerCsv: ledgerCsv
  };
})();

if (typeof module !== 'undefined') module.exports = SkillSwapEngine;
