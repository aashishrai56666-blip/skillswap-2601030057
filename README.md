# SkillSwap

Peer skill exchange where students teach, learn and pay in time credits.

Roll number: 2601030057

Live link: https://skillswap-2601030057.vercel.app

Source code: https://github.com/aashishrai56666-blip/skillswap-2601030057

## Run it

Open `index.html` in a browser. There is nothing to install or build.

Run the rule tests (Node 20 or newer): `node --test`

## How the code is organised

| File | What it does |
| --- | --- |
| `js/engine.js` | Every rule: booking, cancelling, completing, rating, creating offers, credits |
| `js/seed.js` | The fictional members, offers and starting sessions |
| `js/app.js` | Draws the pages and passes clicks to the rules engine |
| `js/config.js` | The roll number |
| `css/styles.css` | Layout, colours, dark mode, mobile layout |
| `tests/engine.test.js` | Tests for every rule and self-test scenario |
| `tests/click-through.js` | The same scenarios clicked through in the browser |

## Why the credits always add up

- **Balances are never stored.** A balance is always 10 plus the sum of that member's ledger entries.
- **Slots are never marked as taken.** A slot is taken when a booking that is not cancelled points to it, so cancelling frees it.
- **Average ratings are never stored.** They are calculated from the rated sessions.
- **Each rule runs on freshly loaded data** and is saved only if it passes, so two open tabs cannot book the same slot.
