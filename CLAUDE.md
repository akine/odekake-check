# CLAUDE.md - Odekake Check

## Overview

A LINE bot for two people who are apart, so they can tell each other they're okay today.

**The idea**: you shouldn't have to compose a message just to say you're fine.
One tap sends today to the other person, and something comes back.

**The constraint that matters most**: this is not a chat app. LINE itself is right
there, so the whole value here is that opening it, tapping, and closing takes five
seconds. Don't add free-text relaying or conversation features.

> **History**: originally built as a safety-check bot for elderly users (inspired by
> the Chinese app "Demumu"). It's actually used by two people, so on 2026-09-08 it was
> reworked around that. The safety-check machinery (check-ins, 48h silence, nudges) is
> still there; only the meaning and the wording changed. The elderly-market business
> plan is kept at the bottom under "Previous direction".

---

## Stack

- **Backend**: Hono on Cloudflare Workers (TypeScript)
- **Database**: Supabase (PostgreSQL)
- **Scheduler**: Cloudflare Workers Cron Triggers (hourly, on the hour)
- **Frontend**: LINE Messaging API (rich-menu driven)

---

## Commands

```bash
npx wrangler dev        # local dev
npm test                # vitest
npm run typecheck       # tsc --noEmit
npx wrangler deploy     # deploy
npx wrangler tail       # live logs

npx wrangler secret put LINE_CHANNEL_SECRET
npx wrangler secret put LINE_CHANNEL_ACCESS_TOKEN
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_ANON_KEY
npx wrangler secret put EMERGENCY_WEBHOOK_URL  # optional
```

---

## Rules for changing this

| Rule | Why |
|---|---|
| Never change the postback `action` strings (`out`, `home`, `mood_*`, `reply_mood_*`) | They're baked into the rich menu and into buttons still sitting in delivered messages. Labels are free to change |
| Never remove old wordings from the match lists in `src/utils/commands.ts` | The rich menu sends **plain text, not postbacks**. Dropping a string kills reporting outright — it has happened once |
| Mood values live in `MOOD_EMOJI` in `src/types/index.ts` | The database CHECK constraint was dropped. Adding a mood is a TypeScript-only change |
| Never hardcode a person's name | Display names come from the LINE profile at runtime. This repo is public |
| Day boundaries are JST | Workers run in UTC. Always go through `src/utils/time.ts` |
| Don't notify someone that their partner hasn't checked in yet | That's surveillance, not affection. The partner is only told after 48 hours of silence |

---

## Features

### Check-in
Rich menu → "おでかけ" / "おうち". Both count toward the streak. What matters isn't
going outside, it's having said something today.

Matching strips emoji, punctuation and whitespace first, so a restyled menu label
(`外に出た！🌸`) still matches. Text that matches nothing is logged.

### Moods
Offered as a quick reply after a check-in. Pushed to the partner, who can reply in
place. **Replies carry buttons too, so moods can be volleyed indefinitely.** A human
finger stops it, so there's no machine loop. Each volley costs one Push.

| value | shown as |
|---|---|
| `love` | ❤️ 大好き |
| `miss` | 🥺 会いたい |
| `good` | 😊 元気 |
| `thanks` | 🙏 ありがとう |
| `tired` | 😫 つかれた |
| `sleepy` | 😴 ねむい |
| `normal` | 😐 ふつう (kept for old logs; not offered as a button) |

### `どう？`
Returns the partner's last check-in as **elapsed time** ("今日の昼 14:02 に おでかけ 🚶").
Showing time rather than a colour or a traffic light is the point: what you want to know
about someone far away isn't whether they're alive, it's when they last thought of you.
Moods in both directions and both streaks are shown too.

### Pairing
`ペア` → 8-character code (valid 24h) → the other person sends `ペア ABC23XYZ`.
**The link is bidirectional.** The old implementation was one-way, so check-ins from
whoever entered the code never reached anyone. `ensureMutualLink()` repairs old pairs
from either side on the next tap. When exactly two profiles exist it also pairs them
automatically, so no code needs to be exchanged at all.

### Nudges (cron)
- 24h of silence → the person themselves only; status set to yellow
- 48h of silence → both of them. Never phrased as blame. Status set to red

---

## Layout

```
src/
  index.ts              health check / test-alert / cron entry
  handlers/
    webhook.ts          LINE event entry point
    cron.ts             24h / 48h nudges
  services/
    line.ts             LINE API (signature check, reply, push)
    supabase.ts         database access
  utils/
    messages.ts         all user-facing copy lives here (in Japanese)
    commands.ts         text classification (pure)
    streak.ts           streak arithmetic (pure)
    time.ts             JST day boundaries, elapsed time in Japanese (pure)
  types/index.ts        MoodType / MOOD_EMOJI / postback types
test/                   vitest over the pure modules
supabase/migrations/    run by hand in the Supabase SQL editor
```

`commands.ts`, `streak.ts` and `time.ts` are side-effect free. Put new logic there and
write a test for it.

---

## Schema (Supabase)

### profiles
| Column | Type | Notes |
|--------|-----|------|
| line_user_id | TEXT (PK) | LINE user ID |
| display_name | TEXT | LINE display name |
| last_active_at | TIMESTAMPTZ | Last check-in |
| streak_count | INTEGER | Consecutive days (JST, at most +1 per day) |
| emergency_email | TEXT | Unused |
| emergency_line_user_id | TEXT | **The partner. Written in both directions** |
| pairing_code | TEXT | Temporary pairing code |
| pairing_code_expires_at | TIMESTAMPTZ | Code expiry (24h) |
| status | TEXT | green / yellow / red — cron's internal state, never shown in the UI |

### activity_logs
| Column | Type | Notes |
|--------|-----|------|
| id | UUID (PK) | |
| line_user_id | TEXT (FK) | |
| action_type | TEXT | went_out / stayed_home |
| created_at | TIMESTAMPTZ | |

### mood_logs
| Column | Type | Notes |
|--------|-----|------|
| id | UUID (PK) | |
| from_user_id | TEXT (FK) | |
| to_user_id | TEXT (FK) | |
| mood | TEXT | **No CHECK constraint.** TypeScript is the source of truth |
| created_at | TIMESTAMPTZ | |

---

## Deploying (order matters)

1. Run `supabase/migrations/001_couple_mode.sql` in the Supabase SQL editor
2. `npm test && npm run typecheck`
3. `npx wrangler deploy`

**Skipping step 1 breaks both new moods and `ペア`**: the mood insert fails the CHECK
constraint, and `generatePairingCode` writes to a column that doesn't exist yet.

---

## Rich menu (done in LINE Official Account Manager, not in code)

Suggested labels if you restyle it:

| Current | Suggested | Text it sends |
|---|---|---|
| 外に出た！🌸 | おでかけ 🚶 | anything containing `外に出た` or `おでかけ` |
| 家で元気 (exact label unobserved) | おうち 🏠 | anything containing `家で元気` or `おうち` |
| (none) | どう？ 👀 | `どう？` |

Emoji and punctuation are stripped before matching, so decoration is safe. The bare
word still has to appear in `src/utils/commands.ts`.

Both menu buttons have been confirmed in production to classify as `report`. The "out"
button sends `外に出た！🌸`; the "at home" button's exact string has not been read off a
log, only its classification. `console.log("Classified as: ...")` in `handleMessage`
prints the classification (never the text or any ID) — tail it after restyling the menu
to be sure a check-in hasn't silently become something else.

---

## Notes

- LINE's Push API is billed; the Reply API is free. The free plan has been 200 pushes/month —
  confirm the current allowance in the LINE console before assuming headroom.
  Pushes are used for the 24h/48h nudges and for delivering moods — one per volley.
- Production URL: https://odekake-check.weezer-and-you.workers.dev
- `/test-alert` requires `ENVIRONMENT !== 'production'` and an `X-Admin-Token` header.
- `sendEmergencyWebhook` does nothing unless `EMERGENCY_WEBHOOK_URL` is set. Unused.
- `npm run lint` has no ESLint config committed; it fails. Pre-existing.

---

## Log

### 2026-09-08: reworked for two people

**The bug that mattered — pairing was one-way.**
`linkFamilyMember` only wrote the partner into the row of whoever generated the code.
The person who entered it had an empty `emergency_line_user_id`, so nothing they sent —
check-ins or moods — ever reached anyone. It had been one-way the whole time.

- `linkPartners()` writes both rows
- `ensureMutualLink()` runs on every check-in and on `どう？`, repairing old pairs from
  either direction, and auto-pairs when exactly two profiles exist. Idempotent
- The same repair is in `001_couple_mode.sql` (section 3)

**Reporting had been silently dead.**
The rich menu sends `"外に出た！🌸"` while the handler compared for exact equality with
`"外に出た"`. Every check-in tap fell through to the fallback message. Matching now
strips emoji, punctuation and whitespace first, and unmatched text is logged so this
can't go unnoticed again. Found by tailing logs while tapping the real button.

**Streak arithmetic.**
- Two check-ins in a day added two → now JST day boundaries
- Only `went_out` counted → `stayed_home` counts too
- Extracted into `computeNextStreak()`, pure and tested
- **Stored values are never lowered** (same-day is a no-op; only 0 is lifted to 1)

**Copy replaced wholesale.**
Removed every trace of "ご家族" / "見守り" / "安否確認" / the polite elderly register.
The 48h message went from "we will contact your family if you don't respond" to
something closer to "busy is fine, but one word would make someone glad".
`test/messages.test.ts` fails if any of the old vocabulary comes back.

**Added**
- Moods 3 → 6, with the database CHECK constraint dropped
- `どう？` for the partner's state as elapsed time
- Moods can be volleyed back and forth without limit
- Pairing code expiry, which had been sitting as a TODO

**Deliberately not done**
- Telling someone their partner hasn't checked in yet (surveillance, not affection)
- Relaying free text (LINE exists)

### 2026-01-26: moods

Added a quick reply after check-in. Pushed to the partner, who can reply.

**The gotcha**: the rich menu sends text, not postbacks, so the entry point had to be
`handleMessage`, not `handlePostback`. That's still true — see the rules table above.

---

## Previous direction: elderly monitoring as a business

The code now speaks to two people. What follows is the earlier plan and **does not match
the current implementation**. Reviving it starts with branching the copy by pair type.

### Where the money was

| Feature | Free | Paid (¥300–500/mo) |
|------|------|----------------------|
| Registered watchers | 1 | Several |
| Notification channels | LINE only | LINE + email + phone |
| On an alert | Notify the watcher | Operator calls to confirm |
| History | Last 7 days | Everything + reports |

### For people with nobody to watch them

The real pain point is living alone with no family to check in on you.

- Let the operator (or an AI) be registered as the emergency contact
- 48h of silence → an operator call or an AI voice call
- Feasible with Twilio + the OpenAI Realtime API
- This alone could carry a subscription

### Segments

- **B2C**: free tier, premium at ¥300–500/mo
- **B2G**: municipalities buying from isolation-prevention budgets, with anonymised
  activity data fed back to them

### Competitor

**Raimy (Tri-Arrow Inc.)** — from ¥1,067/mo, nationwide since October 2024, approved as
a subsidised device in Tachikawa. Details in `~/notes/articles/limee-vs-odekake-check.md`.

### Unbuilt, from that direction

- History view (LIFF calendar)
- Watching more than one person (`emergency_line_user_id` as an array or a join table)
- Unpairing
- Admin dashboard (user list, active rate)
