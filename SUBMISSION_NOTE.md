# SkillSwap: submission note

- **Roll number:** 2601030057
- **Live link:** https://skillswap-2601030057.vercel.app
- **Source code:** https://github.com/aashishrai56666-blip/skillswap-2601030057

## Completed features

All nine required items are complete.

- **Marketplace:** 16 offers with all details. Search, category filter, level filter and sorting work together. Fully booked offers cannot be booked.
- **Credit wallet:** 10 starting credits, live balance, and a ledger with date, type, session, amount and running balance.
- **Session booking:** all five blocks with clear messages, immediate deduction, a unique booking ID and one learner per slot.
- **My Sessions:** status, cancellation with the 2-hour refund rule, slot release, and one rating per completed session.
- **Mentor Desk:** create offers with validation, view bookings by start time, and complete sessions only after they start.
- **Persistence, mobile and desktop layouts, messages, and public deployment.**

Also included: reset demo data, suggestions based on past categories, a calendar view, ledger export as CSV, a mentor leaderboard and dark mode.

## AI tools used

Claude (Claude Code by Anthropic) was used to write the code, the demo data, the tests and this note.

## Where the brief left room, and what I chose

- **The half that is not refunded** on a late cancellation goes to a community pool, shown in the wallet. The brief says credits are never lost, and that mentors are paid only for completed sessions.
- **A session that has already started** can no longer be cancelled.
- **A mentor who is busy** with another session at that time cannot be booked for a second one.

## Known issues

- Data is saved in one browser (local storage). Two people on different devices do not see each other's bookings.
- The demo time slots are created on the first visit. After a day some will have passed; "Reset demo data" creates fresh ones, and the app shows a reminder.
- There is no login, as the brief allows, so anyone using the browser can act as any demo member.
