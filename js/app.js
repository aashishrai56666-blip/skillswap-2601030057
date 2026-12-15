/*
 * SkillSwap screens
 * -----------------
 * This file draws the pages and handles clicks. It holds no booking or credit
 * rules: every change goes through act(), which calls the rules engine on a
 * fresh copy of the saved data and saves only if the engine accepts it.
 */
(function () {
  'use strict';

  var E = SkillSwapEngine;
  var DATA_KEY = 'skillswap-data-v1';
  var MEMBER_KEY = 'skillswap-member';
  var THEME_KEY = 'skillswap-theme';

  var state;
  var memberId;
  var route = '';
  var modal = null;                 // what the open dialog is showing
  var query = { text: '', category: '', level: '', sort: 'rating-desc' };
  var sessionsView = 'list';
  var pickedStars = {};             // star choice per booking, before it is submitted
  var storageWorks = true;

  function $(id) { return document.getElementById(id); }

  // ---------- saving and loading ----------

  function load() {
    try {
      var saved = JSON.parse(localStorage.getItem(DATA_KEY));
      if (saved && saved.version === 1 && Array.isArray(saved.ledger) && Array.isArray(saved.bookings) && Array.isArray(saved.offers)) return saved;
    } catch (e) { /* unreadable data: start again below */ }
    return null;
  }

  function save() {
    try {
      localStorage.setItem(DATA_KEY, JSON.stringify(state));
      storageWorks = true;
    } catch (e) { storageWorks = false; }
  }

  function remember(key, value) {
    try { localStorage.setItem(key, value); } catch (e) { /* not essential */ }
  }

  function recall(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }

  // Runs one rule. Reading the saved data first means two open tabs cannot
  // both book the same slot.
  function act(rule) {
    if (storageWorks) state = load() || state;
    var result = rule(Date.now());
    if (result.ok) save();
    refresh();
    return result;
  }

  // ---------- text helpers ----------

  // Offer titles are typed by members, so all text is escaped before display.
  function esc(value) {
    return String(value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function member(id) { return E.find(state.members, id || memberId); }
  function credits(n) { return E.plural(n, 'credit'); }
  function signed(n) { return n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0'; }
  function signClass(n) { return n > 0 ? 'plus' : n < 0 ? 'minus' : ''; }
  function stars(r) {
    if (!r.count) return '<span class="muted">No ratings yet</span>';
    return '<span><span class="star" aria-hidden="true">★</span> <b class="num">' + r.average.toFixed(1) + '</b> <span class="muted">(' + E.plural(r.count, 'rating') + ')</span></span>';
  }
  function until(ms) {
    var minutes = Math.round((ms - Date.now()) / E.MIN);
    var ago = minutes < 0;
    minutes = Math.abs(minutes);
    var text;
    if (minutes < 1) return 'now';
    if (minutes < 60) text = minutes + ' min';
    else if (minutes < 24 * 60) text = Math.floor(minutes / 60) + ' h' + (minutes % 60 ? ' ' + (minutes % 60) + ' min' : '');
    else text = E.plural(Math.round(minutes / 1440), 'day');
    return ago ? text + ' ago' : 'in ' + text;
  }
  function emptyState(title, text, action) {
    return '<div class="empty"><h3>' + title + '</h3><p>' + text + '</p>' + (action || '') + '</div>';
  }
  function options(list, selected, first) {
    return '<option value="">' + first + '</option>' + list.map(function (v) {
      return '<option' + (v === selected ? ' selected' : '') + '>' + esc(v) + '</option>';
    }).join('');
  }
  function issueList(title, problems) {
    return '<div class="notice bad" role="alert"><strong>' + title + '</strong><ul>' +
      problems.map(function (p) { return '<li>' + esc(p.message) + '</li>'; }).join('') + '</ul></div>';
  }

  // Replaces a block only when it changed, and puts keyboard focus back.
  function setHTML(id, html) {
    var el = $(id);
    if (!el || el.lastHTML === html) return;
    var focused = el.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    el.innerHTML = html;
    el.lastHTML = html;
    if (focused) {
      var again = el.querySelector('[data-key="' + focused + '"]');
      if (again) again.focus({ preventScroll: true });
    }
  }

  function toast(message, bad) {
    var box = document.createElement('div');
    box.className = 'toast' + (bad ? ' bad' : '');
    box.innerHTML = '<span>' + esc(message) + '</span><button type="button" aria-label="Dismiss message">×</button>';
    box.querySelector('button').onclick = function () { box.remove(); };
    while ($('toasts').children.length > 2) $('toasts').firstChild.remove();
    $('toasts').appendChild(box);
    setTimeout(function () { box.remove(); }, bad ? 9000 : 6000);
  }
  function reject(result) { toast(result.errors.map(function (e) { return e.message; }).join(' '), true); }

  // ---------- pages ----------
  // Each page has a fixed frame and a refresh function for the parts that change.

  var pages = {};

  pages.home = {
    title: 'Home',
    frame: function () {
      return '<section class="hero"><div><h1>Teach one hour.<br>Learn one hour.</h1>' +
        '<p>SkillSwap is a peer skill exchange for students. Share a skill, earn time credits, and spend them learning something new.</p>' +
        '<a class="btn primary" href="#/market">Browse the marketplace</a></div>' +
        '<div class="roll"><span>Roll number</span><strong>' + rollNumber() + '</strong></div></section>' +
        '<section class="pick"><h2>Choose a member</h2>' +
        '<div class="members" id="home-members"></div></section>' +
        '<section class="section"><h2>Top mentors</h2><div id="home-leaders"></div></section>' +
        '<section class="section"><details class="tour"><summary>Try the rules <span>with a ready-made example of each one</span></summary><table><tbody>' + TOUR.map(function (t, i) {
          return '<tr><td><strong>' + t.title + '</strong><br><span class="muted small-text">' + t.text + '</span></td>' +
            '<td class="right"><button class="btn small" type="button" data-act="tour" data-i="' + i + '" aria-label="Try: ' + t.title + '">Try it</button></td></tr>';
        }).join('') + '</tbody></table></details></section>';
    },
    refresh: function () {
      setHTML('home-members', state.members.map(function (m) {
        return '<button type="button" class="member" data-act="member" data-id="' + m.id + '" data-key="m-' + m.id + '" aria-pressed="' + (m.id === memberId) + '">' +
          '<span><b>' + esc(m.name) + '</b><small>' + esc(m.note) + '</small></span>' +
          '<span class="credits num">' + E.balance(state, m.id) + '<small>credits</small></span></button>';
      }).join(''));
      var rows = E.leaderboard(state);
      setHTML('home-leaders', '<div class="panel table-panel"><table><thead><tr><th>Mentor</th><th class="right">Completed</th><th class="right">Rating</th></tr></thead><tbody>' +
        rows.map(function (r, i) {
          return '<tr><td><span class="num muted">' + (i + 1) + '.</span> ' + esc(r.member.name) + '</td><td class="right num">' + r.completed + '</td><td class="right num">' +
            (r.average ? '<span class="star" aria-hidden="true">★</span> ' + r.average.toFixed(1) : '–') + '</td></tr>';
        }).join('') + '</tbody></table></div>');
    }
  };

  var TOUR = [
    { title: 'Book a session', text: 'Aarav has 10 credits and books a 3-credit session.', member: 'm1', page: 'market', offer: 'o1' },
    { title: 'Not enough credits', text: 'Diya has 4 credits and this offer costs 5.', member: 'm2', page: 'market', offer: 'o4' },
    { title: 'Own offer', text: 'Aarav opens an offer that Aarav teaches.', member: 'm1', page: 'market', offer: 'o16' },
    { title: 'Slot taken', text: 'The first slot is already booked by Kabir.', member: 'm1', page: 'market', offer: 'o9' },
    { title: 'Slot in the past', text: 'The first slot started an hour before the demo data was created.', member: 'm1', page: 'market', offer: 'o12' },
    { title: 'Fourth active booking', text: 'Kabir already has three.', member: 'm3', page: 'market', offer: 'o3' },
    { title: 'Overlapping sessions', text: 'Rohan is busy in two days at 12:00. Choose the 12:30 slot.', member: 'm5', page: 'market', offer: 'o10' },
    { title: 'Full and 50% refunds', text: 'Kabir has one session in about 1 hour and one in about 5 hours.', member: 'm3', page: 'sessions' },
    { title: 'Complete a session', text: 'Meera is teaching now, so this one can be completed.', member: 'm4', page: 'mentor' },
    { title: 'Complete too early', text: 'Zoya’s sessions have not started yet.', member: 'm6', page: 'mentor' },
    { title: 'Rate once', text: 'Rohan has one finished session without a rating.', member: 'm5', page: 'sessions' }
  ];

  pages.market = {
    title: 'Marketplace',
    frame: function () {
      return '<div class="page-head"><div><h1>Skill Marketplace</h1><p>Choose a skill, pick a time, pay in credits.</p></div></div>' +
        '<div id="market-suggest"></div>' +
        '<form class="panel filters" id="filters" role="search" onsubmit="return false">' +
        '<div class="field"><label for="f-text">Search by title or mentor</label><input id="f-text" type="search" placeholder="Python, Zoya…" autocomplete="off" value="' + esc(query.text) + '"></div>' +
        '<div class="field"><label for="f-category">Category</label><select id="f-category">' + options(E.CATEGORIES, query.category, 'All categories') + '</select></div>' +
        '<div class="field"><label for="f-level">Level</label><select id="f-level">' + options(E.LEVELS, query.level, 'All levels') + '</select></div>' +
        '<div class="field"><label for="f-sort">Sort by</label><select id="f-sort">' +
        [['rating-desc', 'Rating: high to low'], ['rating-asc', 'Rating: low to high'], ['cost-asc', 'Credits: low to high'], ['cost-desc', 'Credits: high to low']].map(function (o) {
          return '<option value="' + o[0] + '"' + (o[0] === query.sort ? ' selected' : '') + '>' + o[1] + '</option>';
        }).join('') + '</select></div></form>' +
        '<div class="results-line" id="market-count"></div><div id="market-grid"></div>';
    },
    refresh: function () {
      var now = Date.now();
      var list = E.searchOffers(state, query, now);
      var filtered = query.text.trim() || query.category || query.level;
      setHTML('market-count', '<p role="status"><strong class="num">' + list.length + '</strong> of ' + state.offers.length + ' offers</p>' +
        (filtered ? '<button class="btn small" type="button" data-act="clear-filters">Clear filters</button>' : ''));

      var picks = filtered ? [] : E.recommend(state, memberId, now, 3);
      setHTML('market-suggest', !picks.length ? '' :
        '<div class="suggest"><span>Suggested from categories you booked before:</span>' + picks.map(function (o) {
          return '<button type="button" data-act="open-offer" data-id="' + o.id + '" data-key="s-' + o.id + '">' + esc(o.title) + '</button>';
        }).join('') + '</div>');

      setHTML('market-grid', list.length ? '<div class="grid">' + list.map(function (o) { return offerCard(o, now); }).join('') + '</div>' :
        emptyState('No offers match', 'Try a different word, or remove one of the filters.', '<button class="btn" type="button" data-act="clear-filters">Clear filters</button>'));
    }
  };

  function offerCard(o, now) {
    var mentor = member(o.mentorId);
    var open = E.openSlots(state, o, now).length;
    var own = o.mentorId === memberId;
    return '<article class="offer' + (open ? '' : ' full') + '"><div class="row"><span class="tag">' + esc(o.category) + '</span>' + stars(E.rating(state, o.id)) + '</div>' +
      '<div><h3>' + esc(o.title) + '</h3><p class="by">with ' + esc(mentor.name) + (own ? ' (you)' : '') + '</p></div>' +
      '<div class="row"><span>' + o.level + ', ' + o.duration + ' min</span>' +
      (open ? '<span class="open-slots">' + E.plural(open, 'open slot') + '</span>' : '<span class="full-tag">Fully Booked</span>') + '</div>' +
      '<div class="foot"><div class="cost num">' + credits(o.cost) + '</div>' +
      (open ? '<button class="btn ' + (own ? '' : 'primary') + '" type="button" data-act="open-offer" data-id="' + o.id + '" data-key="o-' + o.id + '" aria-label="' + (own ? 'View your offer ' : 'See times for ') + esc(o.title) + '">' + (own ? 'Your offer' : 'See times') + '</button>' :
        '<button class="btn" type="button" disabled>Fully Booked</button>') + '</div></article>';
  }

  pages.wallet = {
    title: 'Wallet',
    frame: function () {
      return '<div class="page-head"><div><h1>Credit Wallet</h1><p id="wallet-who"></p></div>' +
        '<button class="btn" type="button" data-act="csv">Download ledger (CSV)</button></div><div id="wallet-body"></div>';
    },
    refresh: function () {
      setHTML('wallet-who', 'Balance and full history for ' + esc(member().name) + '.');
      var entries = E.ledgerFor(state, memberId);
      var total = entries.reduce(function (s, e) { return s + e.amount; }, 0);
      var a = E.audit(state);
      var running = E.STARTING_CREDITS;
      var rows = entries.map(function (e) {
        running += e.amount;
        var b = E.find(state.bookings, e.bookingId);
        var note = e.type === 'refund' ? (b.refund === b.cost ? 'Full refund' : '50% refund, less than 2 hours before start') :
          e.type === 'earning' ? 'Taught ' + esc(member(b.learnerId).name) : 'With ' + esc(member(b.mentorId).name);
        return '<tr><td data-label="Date">' + E.formatWhen(e.at) + '</td><td data-label="Type">' + { booking: 'Booking', refund: 'Refund', earning: 'Earning' }[e.type] + '</td>' +
          '<td data-label="Session"><span>' + esc(b.title) + '<br><span class="muted small-text">' + note + ', <span class="code">' + b.id + '</span></span></span></td>' +
          '<td data-label="Amount" class="right num ' + signClass(e.amount) + '">' + signed(e.amount) + '</td><td data-label="Balance" class="right num">' + running + '</td></tr>';
      }).reverse();

      setHTML('wallet-body', '<div class="wallet-top"><div class="balance-card"><strong>Current balance</strong><div class="big num">' + E.balance(state, memberId) + ' <small>credits</small></div>' +
        '<p class="sum num"><b>' + E.STARTING_CREDITS + '</b> starting credits ' + (total < 0 ? '−' : '+') + ' <b>' + Math.abs(total) + '</b> from ' + E.plural(entries.length, 'ledger entry').replace('entrys', 'entries') + ' = <b>' + E.balance(state, memberId) + '</b></p></div>' +
        '<div class="panel audit"><h2>Where every credit is</h2><dl class="num">' +
        '<div><dt>In all members’ wallets</dt><dd>' + a.wallets + '</dd></div>' +
        '<div><dt>Held for booked sessions</dt><dd>' + a.held + '</dd></div>' +
        '<div><dt>Community pool (late cancellations)</dt><dd>' + a.pool + '</dd></div>' +
        '<div><dt>Total, ' + state.members.length + ' members × ' + E.STARTING_CREDITS + '</dt><dd>' + (a.wallets + a.held + a.pool) + (a.balanced ? ' <span class="plus">✓ matches</span>' : ' <span class="minus">does not match ' + a.issued + '</span>') + '</dd></div></dl></div></div>' +
        '<section class="section"><h2>Ledger</h2>' + (entries.length ? '' : '<p class="muted">No transactions yet. Book a session and it will appear here.</p>') +
        '<div class="panel table-panel"><table class="stack"><thead><tr><th>Date</th><th>Type</th><th>Session</th><th class="right">Amount</th><th class="right">Balance</th></tr></thead><tbody>' + rows.join('') +
        '<tr><td data-label="Date" class="muted">On joining</td><td data-label="Type">Starting credits</td><td data-label="Session" class="muted">Given to every new member</td><td data-label="Amount" class="right num plus">+10</td><td data-label="Balance" class="right num">10</td></tr>' +
        '</tbody></table></div></section>');
    }
  };

  pages.sessions = {
    title: 'My Sessions',
    frame: function () {
      return '<div class="page-head"><div><h1>My Sessions</h1><p id="sessions-who"></p></div><div class="seg" role="group" aria-label="View">' +
        '<button type="button" data-act="view" data-view="list" aria-pressed="' + (sessionsView === 'list') + '">List</button>' +
        '<button type="button" data-act="view" data-view="calendar" aria-pressed="' + (sessionsView === 'calendar') + '">Calendar</button></div></div><div id="sessions-body"></div>';
    },
    refresh: function () {
      var now = Date.now();
      var mine = E.bookingsAsLearner(state, memberId);
      setHTML('sessions-who', 'Sessions ' + esc(member().name) + ' is learning in. ' + E.activeCount(state, memberId) + ' of ' + E.MAX_ACTIVE + ' active bookings used.');
      if (sessionsView === 'calendar') { setHTML('sessions-body', calendar(now)); return; }
      var active = mine.filter(function (b) { return b.status === E.BOOKED; }).sort(function (a, b) { return a.start - b.start; });
      var past = mine.filter(function (b) { return b.status !== E.BOOKED; }).sort(function (a, b) { return b.start - a.start; });
      if (!mine.length) {
        setHTML('sessions-body', emptyState('No sessions yet', 'When you book a session it will appear here, and you can cancel or rate it.', '<a class="btn primary" href="#/market">Browse the marketplace</a>'));
        return;
      }
      setHTML('sessions-body', '<h2 class="group-title">Booked</h2>' +
        (active.length ? active.map(function (b) { return learnerSession(b, now); }).join('') : emptyState('Nothing booked', 'You have no upcoming sessions.', '<a class="btn" href="#/market">Find a session</a>')) +
        (past.length ? '<h2 class="group-title">Completed and cancelled</h2>' + past.map(function (b) { return learnerSession(b, now); }).join('') : ''));
    }
  };

  function learnerSession(b, now) {
    var action;
    if (b.status === E.BOOKED) {
      var blocked = E.cancelProblem(state, memberId, b.id, now);
      var refund = E.refundFor(b, now);
      action = blocked ? '<span>Already started. Waiting for the mentor to mark it completed.</span>' :
        '<button class="btn small danger" type="button" data-act="ask-cancel" data-id="' + b.id + '" data-key="c-' + b.id + '">Cancel session</button><br>' +
        '<span>Refund now: ' + refund.amount + ' of ' + b.cost + '</span>';
    } else if (b.status === E.COMPLETED) {
      var chosen = b.rating || pickedStars[b.id] || 0;
      var label = b.rating ? 'You rated this ' + b.rating + ' out of 5' : 'Rate this session';
      var buttons = '';
      for (var i = 1; i <= 5; i++) {
        buttons += '<button type="button" class="' + (i <= chosen ? 'on' : '') + '" data-act="star" data-id="' + b.id + '" data-score="' + i + '" data-key="r-' + b.id + '-' + i + '" aria-label="' + E.plural(i, 'star') + '" aria-pressed="' + (i === chosen) + '">★</button>';
      }
      action = '<div>' + label + '</div><div class="stars" role="group" aria-label="' + label + '">' + buttons + '</div>' +
        (b.rating ? '' : '<br><button class="btn small primary" type="button" data-act="rate" data-id="' + b.id + '" data-key="rs-' + b.id + '">Submit rating</button>') +
        ' <button class="btn small off" type="button" data-act="ask-cancel" data-id="' + b.id + '" data-key="c-' + b.id + '" aria-label="Cancel (not available for completed sessions)">Cancel</button>';
    } else {
      action = 'Refunded ' + b.refund + ' of ' + credits(b.cost);
    }
    return '<article class="session"><div><h3>' + esc(b.title) + '</h3><div class="meta">with ' + esc(member(b.mentorId).name) + ', <span class="code">' + b.id + '</span></div></div>' +
      '<div class="num">' + E.formatWhen(b.start) + '<div class="meta">' + b.duration + ' min' + (b.status === E.BOOKED ? ', ' + (b.start > now ? 'starts ' : 'started ') + until(b.start) : '') + '</div></div>' +
      '<div class="num">' + credits(b.cost) + '</div><div><span class="status ' + b.status + '">' + b.status + '</span></div><div class="act">' + action + '</div></article>';
  }

  function calendar(now) {
    var sessions = state.bookings.filter(function (b) {
      return b.status === E.BOOKED && (b.learnerId === memberId || b.mentorId === memberId);
    }).sort(function (a, b) { return a.start - b.start; });
    var html = '';
    for (var i = 0; i <= E.SLOT_WINDOW_DAYS; i++) {
      var day = new Date(now);
      day.setDate(day.getDate() + i);
      var items = sessions.filter(function (b) { return new Date(b.start).toDateString() === day.toDateString(); });
      html += '<section class="day' + (i ? '' : ' today') + '"><h3>' + (i === 0 ? 'Today, ' : '') + day.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }) + '</h3>' +
        (items.length ? items.map(function (b) {
          var teaching = b.mentorId === memberId;
          return '<div class="event' + (teaching ? ' teach' : '') + '"><b class="num">' + new Date(b.start).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }) + ', ' + b.duration + ' min</b>' +
            esc(b.title) + '<br><span class="muted">' + (teaching ? 'Teaching ' + esc(member(b.learnerId).name) : 'Learning from ' + esc(member(b.mentorId).name)) + '</span></div>';
        }).join('') : '<p class="muted small-text">Free</p>') + '</section>';
    }
    return '<div class="cal">' + html + '</div>';
  }

  pages.mentor = {
    title: 'Mentor Desk',
    frame: function () {
      return '<div class="page-head"><div><h1>Mentor Desk</h1><p id="mentor-who"></p></div></div>' +
        '<div class="desk"><div id="mentor-bookings"></div><aside>' +
        '<form class="panel form" id="offer-form" novalidate><h2>Create an offer</h2><div id="offer-errors"></div>' +
        '<div class="field" data-field="title"><label for="n-title">Title</label><input id="n-title" maxlength="80" autocomplete="off" aria-describedby="e-title"><div class="error" id="e-title"></div></div>' +
        '<div class="two"><div class="field" data-field="category"><label for="n-category">Category</label><select id="n-category" aria-describedby="e-category">' + options(E.CATEGORIES, '', 'Choose') + '</select><div class="error" id="e-category"></div></div>' +
        '<div class="field" data-field="level"><label for="n-level">Level</label><select id="n-level" aria-describedby="e-level">' + options(E.LEVELS, '', 'Choose') + '</select><div class="error" id="e-level"></div></div></div>' +
        '<div class="two"><div class="field" data-field="duration"><label for="n-duration">Duration</label><select id="n-duration" aria-describedby="e-duration"><option value="">Choose</option><option value="30">30 minutes</option><option value="60">60 minutes</option></select><div class="error" id="e-duration"></div></div>' +
        '<div class="field" data-field="cost"><label for="n-cost">Credits (1 to 5)</label><input id="n-cost" type="number" min="1" max="5" step="1" inputmode="numeric" aria-describedby="e-cost"><div class="error" id="e-cost"></div></div></div>' +
        '<div class="field" data-field="slots"><span class="label">Time slots, within the next 7 days</span><div id="slot-rows"></div>' +
        '<button class="btn small" type="button" data-act="add-slot">Add another slot</button><div class="error" id="e-slots"></div></div>' +
        '<button class="btn primary" type="submit">Create offer</button></form>' +
        '</aside></div>';
    },
    ready: function () { addSlotRow(); },
    refresh: function () {
      var now = Date.now();
      var all = E.bookingsAsMentor(state, memberId);
      var offers = state.offers.filter(function (o) { return o.mentorId === memberId; });
      var earned = E.ledgerFor(state, memberId).reduce(function (s, e) { return s + (e.type === 'earning' ? e.amount : 0); }, 0);
      setHTML('mentor-who', esc(member().name) + ' has earned ' + credits(earned) + ' from teaching.');
      var active = all.filter(function (b) { return b.status === E.BOOKED; });
      var closed = all.filter(function (b) { return b.status !== E.BOOKED; });
      setHTML('mentor-bookings', '<h2 class="group-title" style="margin-top:0">Booked sessions <span class="muted">sorted by start time</span></h2>' +
        (active.length ? active.map(function (b) { return mentorSession(b, now); }).join('') : emptyState('No booked sessions', 'When a learner books one of your slots, it will appear here.')) +
        '<h2 class="group-title">Your offers</h2>' +
        (offers.length ? '<div class="panel" style="padding-top:8px;padding-bottom:8px">' + offers.map(function (o) {
          var open = E.openSlots(state, o, now).length;
          return '<div class="my-offer"><div><strong>' + esc(o.title) + '</strong><br><span class="muted small-text">' + o.category + ', ' + o.level + ', ' + o.duration + ' min, ' + credits(o.cost) + '</span></div><div class="right small-text">' + stars(E.rating(state, o.id)) + '<br>' +
            (open ? '<span class="open-slots">' + E.plural(open, 'open slot') + '</span>' : '<span class="full-tag">Fully Booked</span>') + '</div></div>';
        }).join('') + '</div>' : emptyState('No offers yet', 'Use the form on this page to list a skill you can teach.')) +
        (closed.length ? '<h2 class="group-title">Completed and cancelled <span class="muted">sorted by start time</span></h2>' + closed.map(function (b) { return mentorSession(b, now); }).join('') : ''));
    }
  };

  function mentorSession(b, now) {
    var action;
    if (b.status === E.BOOKED) {
      var problem = E.completeProblem(state, memberId, b.id, now);
      action = '<span>' + (problem ? 'Can be completed after it starts' : 'Started ' + until(b.start)) + '</span>' +
        '<button class="btn small ' + (problem ? 'off' : 'primary') + '" type="button" data-act="complete" data-id="' + b.id + '" data-key="d-' + b.id + '">Mark completed</button>';
    } else if (b.status === E.COMPLETED) {
      action = '<span class="plus">+' + credits(b.cost) + ' earned</span><span>' + (b.rating ? 'Rated ' + b.rating + ' out of 5' : 'Not rated yet') + '</span>';
    } else {
      action = '<span>Cancelled by the learner. No credits earned.</span><button class="btn small off" type="button" data-act="complete" data-id="' + b.id + '" data-key="d-' + b.id + '" aria-label="Mark completed (not available for cancelled sessions)">Mark completed</button>';
    }
    return '<article class="session"><div><h3>' + esc(b.title) + '</h3><div class="meta num">' + E.formatWhen(b.start) + ', ' + b.duration + ' min, ' + credits(b.cost) + '</div>' +
      '<div class="meta">Learner: ' + esc(member(b.learnerId).name) + ', <span class="code">' + b.id + '</span></div></div><div><span class="status ' + b.status + '">' + b.status + '</span></div><div class="act">' + action + '</div></article>';
  }

  // ---------- create-offer form ----------

  function localInputValue(ms) {
    var d = new Date(ms);
    return new Date(ms - d.getTimezoneOffset() * E.MIN).toISOString().slice(0, 16);
  }

  function addSlotRow() {
    var rows = $('slot-rows');
    if (rows.children.length >= E.MAX_SLOTS_PER_OFFER) { toast('An offer can have at most ' + E.MAX_SLOTS_PER_OFFER + ' time slots.', true); return; }
    var now = Date.now();
    var row = document.createElement('div');
    row.className = 'slot-row';
    row.innerHTML = '<input type="datetime-local" aria-label="Time slot" aria-describedby="e-slots" min="' + localInputValue(now) + '" max="' + localInputValue(now + E.SLOT_WINDOW_DAYS * E.DAY) + '">' +
      '<button class="btn small" type="button" data-act="remove-slot" aria-label="Remove this time slot">Remove</button>';
    rows.appendChild(row);
  }

  function submitOffer() {
    var slots = [].map.call($('slot-rows').querySelectorAll('input'), function (input) {
      if (input.validity.badInput) return NaN; // half-filled date
      return input.value ? new Date(input.value).getTime() : '';
    });
    var result = act(function (now) {
      return E.createOffer(state, memberId, {
        title: $('n-title').value, category: $('n-category').value, level: $('n-level').value,
        duration: $('n-duration').value, cost: $('n-cost').value, slots: slots
      }, now);
    });
    showOfferErrors(result.ok ? [] : result.errors);
    if (!result.ok) {
      var first = document.querySelector('#offer-form .field.bad input, #offer-form .field.bad select');
      if (first) first.focus();
      return;
    }
    $('offer-form').reset();
    $('slot-rows').innerHTML = '';
    addSlotRow();
    toast('Offer created: "' + result.offer.title + '" is now in the marketplace with ' + E.plural(result.offer.slots.length, 'slot') + '.');
  }

  function showOfferErrors(problems) {
    [].forEach.call(document.querySelectorAll('#offer-form .field'), function (field) {
      var mine = problems.filter(function (p) { return p.field === field.dataset.field; });
      field.classList.toggle('bad', mine.length > 0);
      field.querySelector('.error').textContent = mine.map(function (p) { return p.message; }).join(' ');
      [].forEach.call(field.querySelectorAll('input, select'), function (el) { el.setAttribute('aria-invalid', mine.length > 0); });
    });
    $('offer-errors').innerHTML = problems.length ? '<div class="notice bad" role="alert"><strong>Offer not created.</strong> Fix ' + E.plural(problems.length, 'problem') + ' below.</div>' : '';
  }

  // ---------- dialogs ----------

  function openModal(next) {
    modal = next;
    $('modal').lastHTML = null;
    drawModal();
    if (!$('modal').open) $('modal').showModal();
    $('modal').scrollTop = 0;
  }
  function closeModal() { modal = null; if ($('modal').open) $('modal').close(); }

  function drawModal() {
    if (!modal) return;
    setHTML('modal', '<div class="dlg">' + dialogs[modal.type](modal, Date.now()) + '</div>');
  }

  function dialogHead(title, sub) {
    return '<div class="dlg-head"><div><h2 id="modal-title">' + title + '</h2>' + (sub ? '<p class="muted">' + sub + '</p>' : '') + '</div>' +
      '<button class="icon-btn" type="button" data-act="close" data-key="close" aria-label="Close">×</button></div>';
  }

  var SLOT_LABEL = { open: 'Open', taken: 'Taken', busy: 'Mentor busy', past: 'Past' };

  var dialogs = {
    offer: function (m, now) {
      var o = E.find(state.offers, m.offerId);
      var have = E.balance(state, memberId);
      var slots = o.slots.filter(function (s) { return s.start > now - 6 * E.HOUR; }).sort(function (a, b) { return a.start - b.start; });
      // Show what would block this booking before the member presses the button.
      var problems = E.bookingProblems(state, memberId, o.id, m.slotId, now);
      var shown = m.tried ? problems : problems.filter(function (p) { return p.code !== 'NO_SLOT'; });
      return dialogHead(esc(o.title), 'with ' + esc(member(o.mentorId).name) + ', ' + o.level + ', ' + o.duration + ' min, ' + credits(o.cost)) +
        '<fieldset class="slots"><legend>Choose a time</legend>' + slots.map(function (s) {
          var status = E.slotStatus(state, o, s, now);
          var mine = state.bookings.some(function (b) { return b.slotId === s.id && b.status !== E.CANCELLED && b.learnerId === memberId; });
          return '<label class="slot' + (status === 'open' ? '' : ' na') + '"><input type="radio" name="slot" value="' + s.id + '" data-key="slot-' + s.id + '"' + (s.id === m.slotId ? ' checked' : '') + '>' +
            '<span class="num">' + E.formatWhen(s.start) + '<em>' + (mine ? 'Yours' : SLOT_LABEL[status]) + '</em></span></label>';
        }).join('') + '</fieldset>' +
        (shown.length ? issueList(m.tried ? 'Booking blocked' : 'You cannot book this yet', shown) :
          '<div class="notice good">You have ' + credits(have) + '. After booking you will have ' + (have - o.cost) + '.</div>') +
        '<div class="dlg-foot"><button class="btn" type="button" data-act="close">Close</button><button class="btn primary" type="button" data-act="book" data-key="book">Book for ' + credits(o.cost) + '</button></div>';
    },
    booked: function (m) {
      var b = E.find(state.bookings, m.bookingId);
      return dialogHead('Session booked', 'Keep the booking ID to find this session later.') +
        '<div class="ticket"><span>Booking ID</span><strong>' + b.id + '</strong></div>' +
        '<dl class="facts num"><dt>Skill</dt><dd>' + esc(b.title) + '</dd><dt>Mentor</dt><dd>' + esc(member(b.mentorId).name) + '</dd><dt>Time</dt><dd>' + E.formatWhen(b.start) + ', ' + b.duration + ' min</dd>' +
        '<dt>Credits</dt><dd>' + m.before + ' − ' + b.cost + ' = ' + (m.before - b.cost) + ' left</dd></dl>' +
        '<p class="muted small-text">The mentor is paid only after the session is completed. Cancel at least 2 hours before the start for a full refund.</p>' +
        '<div class="dlg-foot"><button class="btn" type="button" data-act="close">Keep browsing</button><button class="btn primary" type="button" data-act="go" data-page="sessions">View My Sessions</button></div>';
    },
    cancel: function (m, now) {
      var b = E.find(state.bookings, m.bookingId);
      var problem = E.cancelProblem(state, memberId, b.id, now);
      if (problem) {
        return dialogHead('Cannot cancel', esc(b.title)) + issueList('Cancellation blocked', [problem]) + '<div class="dlg-foot"><button class="btn" type="button" data-act="close">Close</button></div>';
      }
      var r = E.refundFor(b, now);
      return dialogHead('Cancel this session?', esc(b.title) + ', ' + E.formatWhen(b.start)) +
        '<div class="notice ' + (r.full ? 'good' : 'warn') + '">This session starts ' + until(b.start) + '. ' +
        (r.full ? 'That is at least 2 hours away, so you get a full refund of ' + credits(r.amount) + '.' :
          'That is less than 2 hours away, so you get 50% back: half of ' + b.cost + ', rounded down, is ' + credits(r.amount) + '. The other ' + (b.cost - r.amount) + ' ' + (b.cost - r.amount === 1 ? 'goes' : 'go') + ' to the community pool.') + '</div>' +
        '<div class="dlg-foot"><button class="btn" type="button" data-act="close">Keep session</button><button class="btn danger" type="button" data-act="cancel" data-id="' + b.id + '">Cancel and refund ' + r.amount + '</button></div>';
    },
    reset: function () {
      return dialogHead('Reset demo data?') + '<p>This deletes every booking, rating, offer and ledger entry you added, and restores the starting data with fresh time slots.</p>' +
        '<div class="dlg-foot"><button class="btn" type="button" data-act="close">Keep my data</button><button class="btn danger" type="button" data-act="reset">Reset demo data</button></div>';
    }
  };

  // ---------- drawing ----------

  function rollNumber() { return SKILLSWAP_CONFIG.ROLL_NUMBER ? esc(SKILLSWAP_CONFIG.ROLL_NUMBER) : 'NOT SET'; }

  function refresh() {
    $('member').innerHTML = state.members.map(function (m) {
      return '<option value="' + m.id + '"' + (m.id === memberId ? ' selected' : '') + '>' + esc(m.name) + '</option>';
    }).join('');
    var have = E.balance(state, memberId);
    $('top-balance').innerHTML = have + '<span class="unit">&nbsp;' + (have === 1 ? 'credit' : 'credits') + '</span>';
    $('top-balance').setAttribute('aria-label', 'Wallet balance: ' + credits(have));
    var old = Date.now() - state.createdAt > E.DAY;
    setHTML('banner', (storageWorks ? '' : '<div class="notice bad">This browser is blocking storage, so your changes will be lost when you refresh.</div>') +
      (old ? '<div class="notice warn"><span>This demo data was created on ' + E.formatWhen(state.createdAt) + ', so some time slots have passed.</span><button class="btn small" type="button" data-act="ask-reset">Reset demo data</button></div>' : ''));
    pages[route].refresh();
    if (modal && modal.type !== 'booked') drawModal();
  }

  function show() {
    var wanted = location.hash.replace('#/', '');
    var next = pages[wanted] ? wanted : 'home';
    var changed = route && route !== next;
    route = next;
    $('main').innerHTML = pages[route].frame();
    if (pages[route].ready) pages[route].ready();
    document.title = pages[route].title + ' | SkillSwap';
    [].forEach.call(document.querySelectorAll('[data-nav]'), function (a) {
      if (a.dataset.nav === route) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    refresh();
    if (changed) { window.scrollTo(0, 0); $('main').focus({ preventScroll: true }); }
  }

  function go(page) {
    if (location.hash === '#/' + page) show(); else location.hash = '#/' + page;
  }

  function switchMember(id) {
    if (!member(id)) return;
    memberId = id;
    pickedStars = {};
    remember(MEMBER_KEY, id);
    if (route === 'mentor') show(); else refresh(); // a half-filled offer form belongs to the previous member
  }

  // ---------- clicks ----------

  var actions = {
    'member': function (d) { switchMember(d.id); toast('You are now ' + member().name + '.'); },
    'tour': function (d) {
      var t = TOUR[d.i];
      switchMember(t.member);
      query = { text: '', category: '', level: '', sort: 'rating-desc' };
      sessionsView = 'list';
      go(t.page);
      if (t.offer) openModal({ type: 'offer', offerId: t.offer, slotId: null });
    },
    'clear-filters': function () { query = { text: '', category: '', level: '', sort: query.sort }; show(); $('f-text').focus(); },
    'open-offer': function (d) { openModal({ type: 'offer', offerId: d.id, slotId: null }); },
    'close': closeModal,
    'go': function (d) { closeModal(); go(d.page); },
    'book': function () {
      var request = modal;
      var before;
      var result = act(function (now) {
        before = E.balance(state, memberId);
        return E.book(state, memberId, request.offerId, request.slotId, now);
      });
      if (result.ok) openModal({ type: 'booked', bookingId: result.booking.id, before: before });
      else {
        request.tried = true;
        drawModal(); // the dialog lists every reason
        $('modal').querySelector('.notice').scrollIntoView({ block: 'nearest' });
      }
    },
    'ask-cancel': function (d) { openModal({ type: 'cancel', bookingId: d.id }); },
    'cancel': function (d) {
      var result = act(function (now) { return E.cancel(state, memberId, d.id, now); });
      closeModal();
      if (!result.ok) return reject(result);
      toast('Session cancelled. ' + credits(result.refund.amount) + ' refunded (' + (result.refund.full ? 'full refund' : '50%, rounded down') + '), and the slot is open again.');
    },
    'complete': function (d) {
      var result = act(function (now) { return E.complete(state, memberId, d.id, now); });
      if (!result.ok) return reject(result);
      toast('Session completed. ' + credits(result.booking.cost) + ' added to your wallet.');
    },
    'star': function (d) {
      var b = E.find(state.bookings, d.id);
      if (b.rating) return reject(act(function () { return E.rate(state, memberId, d.id, Number(d.score)); }));
      pickedStars[d.id] = Number(d.score);
      refresh();
    },
    'rate': function (d) {
      var result = act(function () { return E.rate(state, memberId, d.id, pickedStars[d.id]); });
      if (!result.ok) return reject(result);
      toast('Thanks for rating. "' + result.booking.title + '" now averages ' + result.offerRating.average.toFixed(1) + ' from ' + E.plural(result.offerRating.count, 'rating') + '.');
    },
    'view': function (d) { sessionsView = d.view; show(); },
    'add-slot': addSlotRow,
    'remove-slot': function (d, el) {
      el.parentNode.remove();
      if (!$('slot-rows').children.length) addSlotRow();
    },
    'csv': function () {
      var link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob(['﻿' + E.ledgerCsv(state, memberId)], { type: 'text/csv' }));
      link.download = 'skillswap-ledger-' + member().name.toLowerCase().replace(/\s+/g, '-') + '.csv';
      link.click();
      setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
      toast('Ledger downloaded.');
    },
    'theme': function () {
      var theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = theme;
      remember(THEME_KEY, theme);
    },
    'ask-reset': function () { openModal({ type: 'reset' }); },
    'reset': function () {
      closeModal();
      state = SkillSwapSeed.create(Date.now());
      pickedStars = {};
      save();
      show();
      toast('Demo data restored.');
    }
  };

  document.addEventListener('click', function (event) {
    var el = event.target.closest('[data-act]');
    if (el && actions[el.dataset.act]) actions[el.dataset.act](el.dataset, el);
    else if (event.target === $('modal')) closeModal(); // click on the backdrop
  });
  document.addEventListener('change', function (event) {
    var el = event.target;
    if (el.id === 'member') switchMember(el.value);
    else if (el.name === 'slot') { modal.slotId = el.value; modal.tried = false; drawModal(); }
    else if (/^f-(category|level|sort)$/.test(el.id)) { query[el.id.slice(2)] = el.value; refresh(); }
  });
  document.addEventListener('input', function (event) {
    if (event.target.id === 'f-text') { query.text = event.target.value; refresh(); }
  });
  document.addEventListener('submit', function (event) {
    event.preventDefault();
    if (event.target.id === 'offer-form') submitOffer();
  });
  $('modal').addEventListener('close', function () {
    // This event arrives late: another dialog may already have opened.
    if (!$('modal').open) modal = null;
  });
  window.addEventListener('hashchange', function () {
    if (modal && modal.type === 'booked') closeModal();
    show();
  });
  // Another tab changed the data: show it here too.
  window.addEventListener('storage', function (event) {
    if (event.key === DATA_KEY) { state = load() || state; refresh(); }
  });
  // Times move on: refunds, past slots and "can be completed" must follow the real clock.
  setInterval(refresh, 20000);

  // ---------- start ----------

  state = load();
  if (!state) { state = SkillSwapSeed.create(Date.now()); save(); }
  memberId = recall(MEMBER_KEY);
  if (!member(memberId) || !memberId) memberId = state.members[0].id;
  [].forEach.call(document.querySelectorAll('[data-roll]'), function (el) { el.innerHTML = 'Roll number: ' + rollNumber(); });
  show();
})();
