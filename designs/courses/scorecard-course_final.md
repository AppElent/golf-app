# A course from a scorecard (final)

Design for [APP-1251](https://linear.app/appelent/issue/APP-1251). Eric approved the design and the data model in Helm on 18 December 2026. The screens are in [scorecard-course_final.html](scorecard-course_final.html), rendered in [scorecard-course_round1/](scorecard-course_round1/). Golfclub De Vlietlanden is sample data.

A golfer whose club is not in the catalog types the scorecard into a private course on the web and plays scored rounds on it on the phone. [ADR 0001](../../docs/adr/0001-the-phone-plays-rounds-and-the-web-authors-courses.md) stays as it is: the web authors, the phone plays.

## Web

English only, like the other authoring pages.

1. `/courses` gets the button "New course from a scorecard".
2. `/courses/new` asks for club, course name, city and 9 or 18 holes. "Also suggest it to Fairway" is ticked by default. "Continue to the scorecard" creates the course.
3. `/courses/$courseId/edit` shows one table for a scorecard course instead of the per-hole editor for copies: details, tees and all holes, with one Save.

- An incomplete card can be saved. An invalid value blocks Save and is named next to its field.
- The phone does not start a round on an incomplete card. That check exists today.
- Leaving with unsaved changes asks first.
- The hole count is fixed after creation.
- 18 holes also play as 1–9 and 10–18. A 27-hole club gets one course per combination on its card, because each combination has its own rating and stroke index.
- The suggestion can be withdrawn or sent again from the edit page.

| State | Copy |
| --- | --- |
| Form intro | Only you see this course. It has no map, so the phone shows no distances to the green. Your scores and handicap work as usual. |
| Suggest | We can then see this course and add it for everyone, with a map. You can undo this later. |
| Missing field | Enter the club. / Enter the course name. / Enter the city. |
| Slope | Slope is between 55 and 155. |
| Course rating, 18 holes | Course rating is between 45 and 90. |
| Course rating, 9 holes | Course rating is between 20 and 90. |
| Par | Par is between 3 and 6. |
| Stroke index twice | Stroke index 1 is on holes 5 and 11. Use each number once. |
| Invalid | 2 things to fix. 14 of 18 holes filled in |
| Complete | Ready to play. Pick it on your phone. |

## Phone

No new routes.

| Place | Dutch | English |
| --- | --- | --- |
| Picker group, first | Jouw banen | Your courses |
| Label | Mijn baan · Geen kaart | My course · No map |
| Picker, last group | Staat je baan er niet bij? | Course not listed? |
| Link, opens Safari; also on Profile | Nieuwe baan van scorekaart | New course from a scorecard |
| Under the picker link | Typ de kaart over op het web | Type in the card on the web |
| Under the Profile link | Opent op het web. Daarna kies je de baan hier op je telefoon. | Opens on the web. Then pick the course here on your phone. |
| Play title | Baan zonder kaart | Course without a map |
| Play text | Je speelt van de scorekaart. Score en handicap tellen gewoon mee; afstanden tot de green zijn er niet. | You play from the scorecard. Score and handicap count as usual; there are no distances to the green. |
| Offer | Deze club staat nu in Fairway | This club is now in Fairway |
| Offer text | {baan}, met kaart en afstanden tot de green. | {course}, with a map and distances to the green. |
| Offer button | Overstappen naar de kaartversie | Switch to the map version |
| Confirm | Nieuwe rondes speel je op {baan}. Je eigen baan verdwijnt uit je lijst. Gespeelde rondes blijven zoals ze zijn. | You play new rounds on {course}. Your own course leaves your list. Rounds you played stay as they are. |
| Confirm buttons | Overstappen / Annuleer | Switch / Cancel |

The picker sorts by distance and a scorecard course has no location, so without its own group it would sit at the bottom. The offer is in round setup, where the golfer has just picked the course and the choice matters.

## Data model

Optional fields only. No migration or backfill; existing rows do not change.

| Table | Change | Meaning |
| --- | --- | --- |
| `courses` | `club: v.optional(v.string())` | Club name, also filled for catalog courses by the catalog sync |
| `courseSuggestions` | `kind: v.optional(v.union(v.literal("correction"), v.literal("new-course")))` | Absent means correction. For `new-course`, `courseId` is the private course itself |

A scorecard course is a `courses` row with `ownerId` and neither `forkedFrom` nor `catalogKey`. That is derived in one helper, not stored as a flag. Its holes are numbered `"1"`–`"18"`. Tees keep today's shape: one row per colour and gender, named like the catalog (`Geel · heren`). Lengths stay in `holes.lengths` by tee colour.

### Functions

| Function | Behaviour |
| --- | --- |
| `courses.create` | Makes an owner-only course with its hole rows, and the suggestion when ticked |
| `courses.saveScorecard` | Owner only. Validates and saves details, tees and holes in one transaction. A tee used by a round is retired instead of deleted |
| `courses.setSuggested` | Owner only. Files or withdraws the suggestion |
| `courses.mapVersion` | Owner only. Returns catalog courses with the same club and hole count |
| `courses.switchToCatalog` | Owner only. Hides or deletes the private course by the existing `remove` rules and moves the home course. Refused during a round on that course |

- `upsertTee` and `upsertHole` refuse scorecard courses, so there is one write path.
- Another signed-in user and a signed-out caller get nothing from any of these.
- Deleting the course withdraws its open suggestion.
- Account deletion and data export already cover both tables by owner. The build adds tests for the new rows.

### Finding the map version

No link is stored. `mapVersion` compares the club name without case, accents and filler words (golf, golfclub, golfbaan, club, country, de) and the hole count. A wrong match only shows an offer that the golfer can ignore; nothing switches without a confirmation. Past rounds keep their own course.

### Validation

In `packages/core`, used by the form and by Convex, with a unit test per rule.

- Par 3–6. Slope 55–155.
- Course rating 45–90. A 9-hole course also accepts 20–45, for cards that print the 9-hole rating.
- 18 holes: the stroke index uses each of 1–18 once.
- 9 holes: unique numbers from 1–18.
- Name, club and city: 1–80 characters after trimming.

## Differences from the issue

- **Stroke index on 9 holes.** The issue asks for 1–9. Real 9-hole cards often print odd or even numbers up to 18; the Welderen par-3 course in our catalog does. Requiring 1–9 would reject the card in the golfer's hand.
- **No schematic.** The issue says "plays on the schematic". The schematic is drawn from hole shapes, which a typed card does not have. Play uses its existing no-map screen.
- **English form.** The issue names the form in Dutch. The web authoring pages are English; the phone links to it in both languages.
- **Learned greens** move to their own issue, blocked by shot detection (APP-1252). Their table is not part of this data model.

## Settled in the build

- **Adding a tee** asks for its colour from the colours not on the card yet: white, yellow, blue, red and orange, in card order. A tee can be removed; its lengths go with it.
- **Course rating** takes one decimal, and the message says so: "Course rating is between 45 and 90, with one decimal."
- **Save** reads "Saved" when nothing changed, and is off while a value breaks a rule.
- **Profile** gets the link in its own group under Golf, with the footer text.
- **The phone link** opens production web (`packages/core/src/web-app.ts`). Preview and production phone builds use production Convex, so they match. A local dev build also opens production web.
- **The picker** also finds a scorecard course by its club.
