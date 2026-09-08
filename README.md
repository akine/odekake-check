# Odekake Check (おでかけチェック)

A LINE bot for two people who are apart, so they can tell each other they're okay today.

One tap records "out" or "at home" and brings up the mood buttons. Sending a mood
(❤️ love / 🥺 miss you / 😊 good / 🙏 thanks / 😫 tired / 😴 sleepy) pushes it to the
other person, who can volley one straight back. Typing `どう？` shows when they last
checked in, phrased as elapsed time.

Open, tap, close. It has to stay under five seconds. Actual conversation belongs in
LINE itself.

> **History**: this started as a safety-check bot for elderly users. It's actually
> used by two people to stay in touch, so it has been reworked around that. The
> schema (`profiles` / `activity_logs` / `mood_logs`) is unchanged from back then.

## Usage

| Send | What happens |
|---|---|
| Rich menu "おでかけ" | Records going out, then offers the mood buttons (recording alone does not notify the partner) |
| Rich menu "おうち" | Records staying home, same as above |
| `どう？` | Partner's last check-in, moods exchanged, both streaks |
| `ペア` | Issues a pairing code (valid 24 hours) |
| `ペア ABC23XYZ` | Pairs using a code you were given |

Older wordings (`外出`, `在宅`, `家族登録`, `見守り XXXX`) still work. Emoji and
punctuation on menu labels are stripped before matching, so `外に出た！🌸` matches too.

When exactly two profiles exist, the bot pairs them automatically and no code is needed.

## Tech stack

- **Runtime**: Cloudflare Workers
- **Framework**: Hono (TypeScript)
- **Database**: Supabase (PostgreSQL)
- **Messaging**: LINE Messaging API
- **Scheduler**: Cloudflare Workers Cron Triggers (hourly, on the hour)

## Setup

```bash
npm install

# Secrets
wrangler secret put LINE_CHANNEL_SECRET
wrangler secret put LINE_CHANNEL_ACCESS_TOKEN
wrangler secret put SUPABASE_URL
wrangler secret put SUPABASE_ANON_KEY
wrangler secret put EMERGENCY_WEBHOOK_URL  # optional

# Migration: run supabase/migrations/001_couple_mode.sql in the Supabase SQL editor.
# It must run BEFORE deploying.

npm run deploy
```

## Development

```bash
npm run dev        # local dev server
npm test           # vitest
npm run typecheck  # tsc --noEmit
npm run lint       # eslint (no config committed yet)
```

## Rules for changing this

- **Never change the postback `action` strings.** They're baked into the rich menu and
  into buttons still sitting in delivered messages. Labels are free to change.
- **Never remove old wordings from the match lists in `src/utils/commands.ts`.** The
  rich menu sends plain text, not postbacks; dropping a string kills reporting outright.
- **Mood values live in `MOOD_EMOJI` in `src/types/index.ts`.** There is no CHECK
  constraint in the database.
- **Never hardcode a person's name.** Display names come from the LINE profile at runtime.
- **Day boundaries are JST.** Workers run in UTC, so go through `src/utils/time.ts`.
