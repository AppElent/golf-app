# Home and first run

Approved by the owner on 23 December 2026 for
[APP-1247](https://linear.app/appelent/issue/APP-1247), under RUNBOOK
§ Decisions: no choice between two good directions that are hard to change.
Open the [final study](home_final.html) locally to pick a state, theme or
language. Rendered states are in [`home_final/`](home_final/)
(`<state>-<lang>-<theme>.png`). One round: this study is it.

Sources: the current Home (`home-summary-screen.tsx`), the
[round detail](../rounds/round-detail_final.md) for best hole and the result
fill, the [handicap trend](../stats/trend_final.md) for the differential line,
and the course picker (`course-picker-model.ts`) for search and the course
you are at.

## Home

Order, top to bottom: the update row (unchanged, only when an update is
ready), the checklist (only after a first run, only for steps still missing),
**Next**, **Last round**, **Handicap**. The recent-rounds list is removed:
the Rounds tab and **Alle rondes / All rounds** in the Last round header
carry it. Home fits a 6.1" phone without scrolling in Dutch and English; it
still scrolls at larger text sizes.

### Next card

The existing green card (`accentFill`, `onAccent` text), one tap target.

| State | Eyebrow | Title | Detail | Tap |
| --- | --- | --- | --- | --- |
| Active round | Ronde bezig / Round in progress (simulation: existing copy) | course | existing `resumeDetail` | `/play` |
| At a course (≤ `AT_COURSE_METERS`, only when location is already granted) | Volgende ronde / Next round | Start op {course} / Start at {course} | Je bent hier / You are here | `/setup/{courseId}` |
| Home course | same | Start op {course} | Thuisbaan / Home course | `/setup/{courseId}` |
| Nothing to offer | same | Kies een baan / Choose a course | Zoek een baan om te beginnen / Search for a course to start | `/courses` |

- Home never asks for location: it reads `getForegroundPermissionsAsync` and,
  when granted, the last known or current fix (`useCurrentPosition`, without
  `request`).
- With an active round the ghost **Nieuwe ronde / New round** stays under the
  card with the existing stale-round confirm.
- Round setup already preselects the last tee on the same course
  (`rounds.lastTee`).
- Guests from earlier rounds: round setup lists up to five earlier guests
  under the players, each with its index and **laatst gebruikt {date} / last
  used {date}**; a tap adds the guest with that index. Guests already in the
  setup are left out. Source: a new `rounds.recentGuests` query over the
  user's own non-simulated rounds (no schema change).

### Last round

An `InsetSection` titled **Laatste ronde / Last round**, its header action
**Alle rondes / All rounds** (`/rounds`). One row: course, then date and tee;
tap opens the round detail. Under it four figures: **Score** (strokes, and the
to-par after it), **Punten / Points** (Stableford, as the round detail counts
them), **Differentiaal / Differential** (`–` without one), **Beste hole / Best
hole** (the hole's strokes on its result fill from `SCORE_FILLS`, hole number
under it). The round is `rounds.history[0]`: finished and never simulated
(simulations are deleted when finished). Without rounds: **Nog geen rondes /
No rounds yet**, **Je laatste ronde komt hier. / Your last round shows here.**

### Handicap

An `InsetSection` titled **Handicap**. The index large, beside it **Indicatief {x}
/ Would be {x}** ("Zou {x} zijn" wrapped to four lines on a 6.1" phone) and **uit {n} rondes / from {n} rounds**
(`wouldBeFromHistory`), and a mini trend: the differentials of
`differentialTrend` as a line in `chartOther`, the last point in `accent`.
No axes, no labels; the trend is decoration for sighted users and the
spoken label reads the index and the would-be index. Without an index:
**Niet ingesteld / Not set**. Tap opens Profile → Handicap.

### Checklist

Only on a phone that finished or skipped the first run
(`fairway:first-run-seen`), one row per step still missing:
**Vul je handicap in / Add your handicap** → `/profile/handicap`,
**Kies je thuisbaan / Choose your home course** → `/profile/home-course`,
**Vul je tas / Fill your bag** → `/profile/clubs`. Header **Maak Fairway af /
Finish setting up**. A row disappears once its step is done in Profile.

## First run

A full-screen modal route `(app)/first-run`, no swipe to dismiss. It opens
from Home once, when all of these hold: Convex has answered `settings.get`
and `clubs.list`; there is no active round; `fairway:first-run-seen` is not
set; and the account has no handicap or no clubs. A user with both never
sees it. Each step has **Overslaan / Skip** in the bar and a progress
indicator **{n} van 3 / {n} of 3**. The preference is written when the
first run closes (done or skipped), so a crash mid-way shows it again.

1. **Wat is je handicap? / What is your handicap?** The shared handicap
   field, large. **Volgende / Next** saves through `settings.update`; an
   invalid value disables it and shows **Vul een handicap in tussen +10 en
   54. / Enter a handicap from +10 to 54.** (`profile.handicapInvalid`).
2. **Waar speel je meestal? / Where do you usually play?** A search field and
   the matching courses (`pickerCourses`, nearest first only when location is
   already granted), radio rows. **Volgende** saves `homeCourseId`; disabled
   until a course is chosen.
3. **Hoeveel clubs heb je? / How many clubs do you carry?** Three tiles:
   **7 · Halve set / Half set**, **13 · Gewone tas / Standard bag**,
   **14 · Volle tas / Full bag**, each with its clubs listed. Footer **Zonder
   putter: die heeft geen afstand. / No putter: it has no distance.**
   **Klaar / Done** saves through a new `clubs.createPreset` mutation (one
   transaction, names already in the bag are skipped). Only enabled with a
   tile chosen.

Bag presets (carry in metres, from `DEFAULT_BAG` where it has the club):

| Preset | Clubs |
| --- | --- |
| 7 | Driver 230, 5w 195, 5h 180, 7i 150, 9i 130, PW 120, SW 90 |
| 13 | Driver 230, 3w 210, 5w 195, 4h 185, 5i 170, 6i 160, 7i 150, 8i 140, 9i 130, PW 120, GW 105, SW 90, LW 75 |
| 14 | the 13, plus 4i 180 |

A failed save shows the existing error toast and stays on the step.

## Shared handicap field

`HandicapField` in `src/features/profile/handicap/`, used by the first run,
`handicap-screen.tsx` and `player-editor-screen.tsx`. A sign choice
**Gewoon / Regular** and **+ Plus**, then a text field on the decimal pad
(`decimal-pad`: it has no "+", hence the choice). The field holds the
magnitude; the value it reports is the text `parseHandicapIndex` already
reads ("+1,2" → −1.2). Typing or pasting a leading "+" or "−" turns Plus on
and drops the sign from the text. Variants: `hero` (first run) and `row`
(inside a `FormSection`). The sign choice is announced as a toggle with its
state; the text field keeps its label "Handicap".

## States covered

Home: home course, at a course, active round, checklist after a skipped first
run, new account without a course, update ready. First run: handicap,
plus handicap, invalid, home course search, bag. Light and dark, Dutch and
English for Home, checklist, step 1 and step 3.

## Open runtime questions

- Whether the Next card's detail line needs the tee name. Left out: it would
  need `courses.get` on Home.
