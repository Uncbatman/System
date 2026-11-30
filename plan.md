# Strength + Mind Gym implementation plan

## Existing code retained

- Vanilla JavaScript PWA
- Local-first `sys90` state
- Legacy XP and level curve
- Library and IndexedDB PDFs
- Website tracker and JSON backup/export
- Optional Google sign-in and Firestore sync
- Service worker and installable PWA shell

## New rules

- One 90-day cycle beginning 2026-12-01.
- Strength and Mind Gym only.
- Saturday rest.
- Automatic Mind Gym quest completion from reading and answer/review counts.
- 30-pushup penalty for missed past non-rest days.
- Strength and Intellect only on Status.
- Strength/Mind rank evidence, idempotent merge and restore.
- No Website award or Website army panel on Status.

## Mind Gym

- Four banks: The Art of War, Becoming Supernatural, Manifest and 10 Strategies of Manipulation.
- Ordered chapters, recall, written steps, Field Tests and spaced review.
- Claim steps use Critical Thinking XP.
- Level tests draw from completed chapters across all books.
- Gemini key remains device-local.
