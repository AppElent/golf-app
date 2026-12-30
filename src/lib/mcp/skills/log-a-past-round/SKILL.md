---
name: log-a-past-round
description: Use when the user tells Fairway about a golf round they already played and wants it recorded, or wants to correct a recorded round's scores or notes.
metadata:
  version: "1.2.0"
---

# Log a past round

1. `get_current_user` for today's date and the profile handicap index.
2. Find the course with `list_courses`, then `get_course` for its tees and loops.
   Pick the tee the user played and the loop: a 9-hole loop or "All holes" for
   18. Ask when the course, tee or loop is unclear; never guess an id.
3. `log_past_round` with a fresh UUID as `idempotencyKey`, `playedAt` (ISO 8601,
   in the past), the loop's `holeRefs`, and one score per hole the user gave:
   `hole` counts from 1 in the loop's order. Add putts, fairway (`fir`, par 4
   and 5 only), the club off the tee (`teeClub`, par 4 and 5 only, named as in
   the user's bag), green in regulation (`gir`), bunker and penalties only when
   the user said them. A hole they picked up on is `nr: true`.
4. Read the result back: total strokes, score to par, and the score
   differential (null when the round cannot count: not 9 or 18 holes, a hole
   without strokes, or no handicap index).

To correct a round afterwards, find it with `list_rounds`, check it with
`get_round`, and send only the changed holes or the notes to `update_round`,
with a fresh UUID as `idempotencyKey`.

Use the scores the user gave. When you would have to guess one, such as a
missing hole or the start time, ask first.
