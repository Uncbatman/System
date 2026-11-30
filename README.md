# System: Strength + Mind Gym

A local-first, installable 90-day Strength and Mind training PWA.

## Campaign

- Campaign day 1 starts on 2026-12-01.
- Every non-Saturday day has exactly two quests: Strength and Mind Gym.
- Saturday is a full rest day.
- A missed past non-Saturday day owes 30 pushups. Day 1 and today are excluded.
- The legacy XP and quest-completion code is retained; Mind XP also contributes to the main level and rank.

## Mind Gym

The Mind tab includes:

- The Art of War
- Becoming Supernatural
- Manifest
- 10 Strategies of Manipulation

Chapters unlock in order within each book. A chapter needs reading credit, recall work, written steps, and a 3-line Field Test.

The daily Mind Gym quest clears automatically when the configured reading threshold and answer/review threshold are reached. Defaults:

- 15 reading pages per day
- 5 questions or reviews per day

Spaced review uses 1, 3, 7, 14 and 30 days. Level tests use 8 questions with a 70% pass mark and a 15-minute retry lock.

## Status and ranks

Status shows only Strength and Intellect. Rank trials use workout weeks and Mind evidence:

- E to D: full workout weeks, cleared chapters and Field Tests
- D to C: full workout weeks, cleared chapters, Field Tests and a finished book
- C to B: full workout weeks, cleared chapters, Field Tests, finished books and a 7-day unbroken stretch

Mind chapter, Field Test and book events are keyed so sync merges and restores cannot award them twice.

## Websites

The Websites tab and JSON export remain intact. Website records stay in `sys90` and are preserved by old backups. Websites do not award Strength or Intellect points.

## Backup and sync

Use Status > Progress backup > Export JSON for a portable backup. PDF files remain on the current device and are not included. Google sync remains optional.

If a saved app has a start date different from 2026-12-01, it asks once to start the new cycle and saves the old state in `sys90_before_import` first. Library records, Websites, the saved book link and the Gemini key remain available.

Program setup still allows the cycle start date to be changed manually.

## Gemini grader

The optional Gemini key is stored only in `localStorage` under the device-local Mind Gym key. It is never written to `sys90`, exported, committed or synced.

## Run

```sh
python3 -m http.server 3000 --bind 0.0.0.0 --directory public
```

Open `http://localhost:3000`.

## Test

```sh
node --test tests/app.test.mjs tests/mindgym.test.mjs
TZ=UTC node --test tests/app.test.mjs tests/mindgym.test.mjs
TZ=Africa/Nairobi node --test tests/app.test.mjs tests/mindgym.test.mjs
```
