---
name: review-my-game
description: Use when the user asks how their golf is going in Fairway, about their handicap, scoring trends, best rounds, or what to practise.
metadata:
  version: "1.0.0"
---

# Review my game

1. `get_current_user` for today's date and the handicap: the profile index the
   user entered and the would-be index Fairway computes from the latest 20
   score differentials (not an official index).
2. `get_stats` for the period asked about (`from`, `to`), or all rounds. It
   gives rounds per month, averages per 18 and per 9 holes, putts per 18,
   fairways and greens in regulation, and the best rounds.
3. For detail, `list_rounds` in the same period and `get_round` on the rounds
   that stand out; per-hole scores show where strokes go (par 3s, 4s or 5s,
   putting, penalties).

Compare like with like: 9-hole and 18-hole averages are separate. Say how
many rounds a number rests on; a few rounds are not a trend. Base advice on
the numbers and say which ones.
