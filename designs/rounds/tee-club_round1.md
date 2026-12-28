# Tee club on the score sheet · APP-1320

[Study](tee-club_round1.html) · [Rendered states](tee-club_round1/overview.png) · Approved for iOS and Android

**Decided 28 Dec 2026:** Eric chose the recommended option, save the shown club (Helm).

## Decision before recording history

Golfshot's tee club column, described in APP-1320, makes the common case one tap. Use that default in Fairway's existing [score entry](round-setup-scoring_final.md). Put the club in the heading above the three tee-shot bands. A separate control row takes space from the flight on small screens. Keep the localized result badge by the name. Five full labels including “Double bogey” would crowd the numeric buttons. Announce both number and name for each quick score.

**Recommended** — Save the visible club with the score. That preserves one-tap entry and enough samples for Stats. A golfer who never checks the suggestion can overstate Driver use. A single stored name cannot later distinguish a guess from a deliberate choice.

**Alternative** — Save only a marked or explicitly selected club. Show a suggestion with an explicit accept action. Saving par still takes one tap, but the club is missing from Stats unless confirmed. This protects accuracy at the cost of fewer samples.

## Flow and states

1. Open a new owner score on a par 4 or 5. Show the club on the earliest owner mark on this hole, else the most frequent owner tee club from available recent rounds, breaking ties by most recent use, else Driver. Never substitute the second mark for a missing first club. No signal or history yet uses available data. Keep the displayed draft stable once edited. Existing scores open with their saved value, including absence, so revisiting an old or cleared score never invents history.
2. Tap the club to open a scrollable single-choice list, with the current item checked. Use effectiveBag and retain a current value outside the bag. Picking a row or No club changes only the draft and returns to scoring. Cancel, swipe or Android Back from the picker keeps the previous draft. No keyboard. Use a full accessible button name and value. Wrap long names, stack at large text sizes, and keep the sheet scrollable. Par 3 and flight rows have no picker.
3. Save once through the existing score action, preserving pending, retry, discard, conflict and offline outbox behavior. Block a second save while pending. A failure retains the choice. Never change the marked shot. A club does not imply a fairway result.
4. In [Stats](../stats/stats-filters_final.md), use the same period and course as the other metrics. Show one row per owner club in descending tee-shot count. Count all named par 4/5 tee shots. Divide hits by known outcomes only. Show a dash for no known results and hide the section for no named clubs. Reuse Stats loading, refresh and error states. Rows are summaries without a new route.

## Copy and storage

| English | Nederlands |
| --- | --- |
| Tee club | Club bij afslag |
| No club | Geen club |
| Fairways per tee club | Fairways per club |
| 42 tee shots · 24 of 40 hit | 42 afslagen · 24 van 40 geraakt |
| 1 tee shot · No result recorded | 1 afslag · Geen resultaat ingevuld |
| Only tee shots with a recorded result count toward the percentage. | Alleen afslagen met een ingevuld resultaat tellen mee voor het percentage. |

Use the score and history catalogs, plural forms and existing Cancel and Save strings. Bind OwnerScoreCard and TeeShotBands to ScoreDraft. Use InsetList and InsetRow for Stats. Use existing theme tokens and native presentation on Expo 58.

Store an optional name snapshot on holeScores. Omitted update preserves it for older clients, explicit null removes it. No backfill or bag reference. Keep core, Convex validators, export, offline replay and owner-only writes aligned. Verify no leakage to shared scoring. Test renamed clubs, a missing first club, edited and cleared scores, unknown outcomes, active filters, offline replay and a one-tap save on a small phone. Watch input and distance calculations stay unchanged.
