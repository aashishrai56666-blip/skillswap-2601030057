/*
 * Click-through test of the real screens. It resets the demo data first.
 * Open the app, paste this whole file into the browser console and press Enter.
 * It returns one PASS or FAIL line per check.
 */
(async () => {
  const out = []; const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const wait = (ms = 60) => new Promise(r => setTimeout(r, ms));
  const check = (name, pass, info = '') => out.push((pass ? 'PASS ' : 'FAIL ') + name + (info ? ' :: ' + String(info).replace(/\s+/g, ' ').slice(0, 170) : ''));
  const who = async id => { const s = $('#member'); s.value = id; s.dispatchEvent(new Event('change', { bubbles: true })); await wait(); };
  const page = async p => { location.hash = '#/' + p; await wait(120); };
  const bal = () => parseInt($('#top-balance').textContent);
  const toast = () => { const t = $$('.toast span'); return t.length ? t.at(-1).textContent : ''; };
  const openOffer = async id => { const b = $(`#market-grid [data-act="open-offer"][data-id="${id}"]`); b.click(); await wait(); };
  const pickSlot = async id => { $(`#modal input[value="${id}"]`).click(); await wait(); };
  const pressBook = async () => { $('#modal [data-act="book"]').click(); await wait(); };
  const close = async () => { const c = $('#modal [data-act="close"]'); if (c) c.click(); await wait(); };
  const why = () => $('#modal .notice.bad')?.textContent || '';
  const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  const data = () => JSON.parse(localStorage.getItem('skillswap-data-v1'));
  const local = ms => new Date(ms - new Date(ms).getTimezoneOffset() * 6e4).toISOString().slice(0, 16);

  $('[data-act="ask-reset"]').click(); await wait(); $('#modal [data-act="reset"]').click(); await wait();
  await who('m1'); await page('market');
  check('16 offers listed', $$('.offer').length === 16);
  check('fully booked offer has a disabled button', $$('.offer.full').length === 1 && $('.offer.full button').disabled && /Fully Booked/.test($('.offer.full').textContent));
  set($('#f-text'), 'meera'); set($('#f-category'), 'Programming'); set($('#f-sort'), 'cost-asc'); await wait();
  check('search + category + sort', $$('.offer h3').map(h => h.textContent).join('|') === 'Python Basics for Beginners|JavaScript for the Web|Data Structures Deep Dive', $$('.offer h3').map(h => h.textContent).join('|'));
  set($('#f-level'), 'Advanced'); await wait(); check('+ level filter', $$('.offer').length === 1);
  set($('#f-text'), 'zzz'); await wait(); check('empty state', /No offers match/.test($('#market-grid').textContent));
  $('#market-grid [data-act="clear-filters"]').click(); await wait(); check('clear filters', $$('.offer').length === 16);

  await openOffer('o1'); await pressBook(); check('no slot chosen', /Choose a time slot/.test($('#modal').textContent), toast());
  await pickSlot('o1-2'); await pressBook();
  const id1 = $('#modal .ticket strong')?.textContent; check('book 3 with 10 -> 7, unique ID', bal() === 7 && /^SS-/.test(id1), id1 + ' bal ' + bal()); await close();
  await openOffer('o2'); await pickSlot('o2-2'); await pressBook(); check('overlap blocked', /Time clash/.test(why()) && bal() === 7, why()); await close();
  await openOffer('o16'); await pickSlot('o16-1'); await pressBook(); check('own offer blocked', /own offer/.test(why()), why()); await close();
  await openOffer('o9'); await pickSlot('o9-soon'); await pressBook(); check('taken slot blocked', /already booked/.test(why()), why()); await close();
  await openOffer('o12'); await pickSlot('o12-1'); await pressBook(); check('past slot blocked', /in the past/.test(why()), why()); await close();
  await who('m2'); await openOffer('o4'); await pickSlot('o4-1'); await pressBook(); check('not enough credits', /Not enough credits/.test(why()) && bal() === 4, why()); await close();
  await who('m3'); await openOffer('o3'); await pickSlot('o3-2'); await pressBook(); check('fourth booking blocked', /limit reached/.test(why()), why()); await close();

  await page('sessions');
  const b0 = bal(); const rowBy = t => $$('.session').find(r => r.textContent.includes(t));
  rowBy('UI Design').querySelector('[data-act="ask-cancel"]').click(); await wait(); const m1 = $('#modal .notice').textContent; $('#modal [data-act="cancel"]').click(); await wait();
  check('5 h before: full refund 3', bal() === b0 + 3, m1);
  rowBy('Business English').querySelector('[data-act="ask-cancel"]').click(); await wait(); const m2 = $('#modal .notice').textContent; $('#modal [data-act="cancel"]').click(); await wait();
  check('1 h before: refund 1', bal() === b0 + 4, m2);
  rowBy('Conversational Spanish').querySelector('[data-act="ask-cancel"]').click(); await wait(); check('cancel completed blocked', /completed session cannot/.test($('#modal').textContent), $('#modal .notice').textContent); await close();
  rowBy('Conversational Spanish').querySelector('[data-score="2"]').click(); await wait(); check('second rating blocked', /only once/.test(toast()), toast());
  await who('m1'); await page('market'); await openOffer('o9'); check('cancelled slot is open again', /Open/.test($('#modal input[value="o9-soon"]').parentNode.textContent)); await close();

  await who('m6'); await page('mentor'); const z = bal(); $('[data-act="complete"]').click(); await wait(); check('complete before start blocked', /Not allowed yet/.test(toast()) && bal() === z, toast());
  await who('m4'); const before = bal(); const row = $$('.session').find(r => /Kabir/.test(r.textContent) && /Booked/.test(r.textContent)); row.querySelector('[data-act="complete"]').click(); await wait();
  check('complete after start pays mentor', bal() === before + 3, toast());
  const cancelled = $$('.session').find(r => /Cancelled/.test(r.textContent)); cancelled.querySelector('[data-act="complete"]').click(); await wait(); check('complete cancelled blocked', /cancelled session cannot/.test(toast()), toast());
  const starts = $$('#mentor-bookings .session').length; check('mentor bookings listed', starts > 1, starts);

  $('#offer-form button[type="submit"]').click(); await wait(); check('empty offer rejected', $$('#offer-form .field.bad').length === 6, $$('#offer-form .error').map(e => e.textContent).join(' / '));
  set($('#n-title'), '<img src=x onerror=window.hacked=1> Chess'); set($('#n-category'), 'Academics'); set($('#n-level'), 'Beginner'); set($('#n-duration'), '30'); set($('#n-cost'), '2');
  $('#offer-form button[type="submit"]').click(); await wait(); check('no time slot rejected', $$('#offer-form .field.bad').length === 1 && /at least one time slot/.test($('#e-slots').textContent), $('#e-slots').textContent);
  set($('#slot-rows input'), local(Date.now() - 36e5)); $('#offer-form button[type="submit"]').click(); await wait(); check('past slot rejected', /must be in the future/.test($('#e-slots').textContent), $('#e-slots').textContent);
  set($('#slot-rows input'), local(Date.now() + 30 * 36e5)); $('[data-act="add-slot"]').click(); set($$('#slot-rows input')[1], local(Date.now() + 32 * 36e5));
  $('#offer-form button[type="submit"]').click(); await wait(); check('valid offer created', /Offer created/.test(toast()), toast());
  await page('market'); check('new offer in marketplace, text escaped', $$('.offer').length === 17 && !window.hacked && /<img src=x/.test($('#market-grid').textContent) && !$('#market-grid img'));

  await who('m5'); await page('sessions'); const un = $$('.session').find(r => r.querySelector('[data-act="rate"]')); const bid = un.querySelector('[data-act="rate"]').dataset.id;
  un.querySelector('[data-act="rate"]').click(); await wait(); check('rating without stars blocked', /1 to 5/.test(toast()), toast());
  $(`[data-act="star"][data-id="${bid}"][data-score="2"]`).click(); await wait(); $(`[data-act="rate"][data-id="${bid}"]`).click(); await wait(); check('rating saved, average updates', /averages 3\.0 from 2/.test(toast()), toast());
  $(`[data-act="star"][data-id="${bid}"][data-score="5"]`).click(); await wait(); check('rating twice blocked', /Already rated/.test(toast()), toast());

  const d = data(); let good = true;
  for (const m of d.members) { await who(m.id); await page('wallet'); const sum = 10 + d.ledger.filter(e => e.memberId === m.id).reduce((a, e) => a + e.amount, 0); if (bal() !== sum || !/matches/.test($('.audit').textContent) || !$('.balance-card').textContent.includes('= ' + sum)) good = false; }
  check('every wallet equals 10 + its ledger; credits add up', good, $('.audit').textContent);
  await who('m1');
  return out;
})()
