---
type: design
description: Read when building scorecard-course entry on the phone (APP-1832): a new course from a scorecard, its card editor, and the way back to an incomplete card.
issue: APP-1832
approved: 2026-12-29
---

# A course from a scorecard, on the phone · final

Visual reference: [phone-scorecard_final.html](phone-scorecard_final.html)
(screenshots in [`phone-scorecard_final/`](phone-scorecard_final/), named by
board, `phone-scorecard_<id>.png`). Rejected directions:
[phone-scorecard_round1.html](phone-scorecard_round1.html). The web form, the
data model and the rules are in [scorecard-course_final.md](scorecard-course_final.md)
(APP-1251) and stay as they are. Platform: the phone app (iOS and Android).
Approved by the owner on 29 December 2026 under RUNBOOK § Decisions: Eric asked
"Waarom niet in app?" on the APP-1251 card, and the choice is reversible.

## Decisions

- **The phone authors a scorecard course too.** A golfer at a club that isn't
  listed types the card in on the spot and plays straight away, without a
  computer. [ADR 0001](../../docs/adr/0001-the-phone-plays-rounds-and-the-web-authors-courses.md)
  is amended: a scorecard-only course (no map, no geometry) may be authored on
  both platforms. Copies of catalog courses and everything with a map stay on
  the web.
- **No backend change.** The phone calls `courses.create`, `courses.get`,
  `courses.saveScorecard` and `courses.setSuggested` as the web does, and checks
  the card with `@fairway/core/scorecard` before saving.
- **Two steps, as on the web.** "New course" asks for the details and creates the
  course; the scorecard editor then fills in tees and holes. Creating first keeps
  one write path (`saveScorecard`) and lets a half card be saved and finished
  later. The hole count is fixed once created.
- **One hole per sheet, entered down the card's column** (round 1, option B
  rejected). Par is one tap; Next walks SI and each tee's length and, after the
  last tee, opens the next hole in the same sheet. A row grid like the paper card
  gives 33 pt cells on a 375 pt screen and breaks with large text.
- **The editor is one draft.** The tee and hole sheets edit the draft; only Save
  in the editor's toolbar writes. A half card can be saved; a value that breaks a
  rule disables Save and is named at its field and in the summary line.
- **Incomplete is a state the phone handles itself.** Round setup on an
  incomplete scorecard course offers "Complete the card" instead of sending the
  golfer to the web.

## Entry points

| Place | Change |
| --- | --- |
| Course picker, "Course not listed?" | "New course from a scorecard" pushes the new-course screen in the app (`chevron`, no longer `external`). With a search query, the query fills Club. |
| Profile → Golf | The same row pushes the same screen; its footer changes (copy below). |
| Club suggested (APP-2064), "Want to play today?" | The row pushes the same screen with the suggested club filled in. |
| Round setup, own scorecard course | "Edit scorecard" row under a "Course" header (c4); "Complete the card" when incomplete (c3). |

`NEW_SCORECARD_COURSE_URL` and the browser-failed path go away from these rows.
The web keeps its form for whoever prefers a keyboard.

## States

| Board | State | What shows |
| --- | --- | --- |
| a1 | Picker, no results | The scorecard row opens the app, hint without "on the web". |
| a2 | New course, filled | Toolbar Cancel / Continue. Intro text, then Club, Course, City (`FormInlineTextRow`), Holes 9/18 (`FormSegmentedRow`, default 18, footer "can't be changed later"), "Also suggest it to Fairway" switch, on by default, with its footer. |
| a3 | New course, invalid | Continue validates with `detailIssues`; the message sits under the group and the field is outlined. Focus moves to the first wrong field. |
| — | Creating | Continue shows a spinner and is disabled; a second tap is ignored. On success the editor replaces this screen in the stack, so Back from the editor returns to the picker. |
| — | Create failed | Inline error "Not created. Check your connection and try again." under the form; everything kept. `tooManyCourses` shows its server message. |
| b1 | Editor, partly filled | Toolbar Cancel / Save. An 18-segment progress bar and "6 of 18 holes filled in". Sections Tees, Holes, Details. |
| b2 | Editor, bottom | Remaining holes, then Details: Club, Course, City and the "Suggested to Fairway" switch (`setSuggested`, applied at once like the web, not part of the draft). |
| b3 | Editor, invalid | Save off. The summary starts "1 thing to fix." in red; the broken row's subtitle names the problem. |
| b4 | Save failed | Inline error "Not saved. Check your connection and try again." under the summary; the draft stays. Save again retries. |
| — | Saving | Save shows a spinner and is disabled. |
| — | Clean | Save reads "Saved" and is off. Cancel closes at once. |
| b5 | Add tee | Action sheet "Which colour is the tee?" with the colours not on the card, in card order (`SCORECARD_TEES`). Hidden when all five are on the card. |
| b6 | Tee sheet | Form sheet titled with the colour dot and name. Men and Women groups, each Course rating (decimal pad, comma or point, one decimal) and Slope (number pad). Footer "Fill in men, women or both, as on the card." Remove tee (destructive) with "Its lengths go with it." |
| b7 | Tee sheet, invalid | The field outlined, its message under the group, Done off. |
| b8 | Hole sheet | "Hole 7 of 18". Par segmented 3–6, then SI and one length per tee (number pad, unit "m"). Keyboard accessory: ‹ › between fields, Next. |
| b9 | Hole sheet, last field | Next reads "Hole 8 ›" and moves to hole 8's first empty field. On hole 18 it reads Done. |
| b10 | Hole sheet, SI twice | "SI 1 is on hole 5 too. Use each number once." Done off; ‹ › and Hole › still move, the draft keeps the value. |
| b11 | Hole sheet, dark | As b9. |
| c1 | Saved, complete | "Ready to play" with "Start a round" (pushes `/setup/<id>`) and Done. |
| c2 | Saved, incomplete | Back to the picker; the course is in "Your courses" with "Card 6 of 18"; toast "Saved. Complete the card before you play." |
| c3 | Setup, incomplete | The existing incomplete message, with a "Complete the card" row that opens the editor. Start stays off. |
| c4 | Setup, own scorecard course | "Edit scorecard" row. |
| c5 | Cancel or Back with changes | Alert "Changes not saved" / "Your card has changes that haven't been saved." with Keep editing / Discard (destructive). Guards Cancel, Back and the swipe (`usePreventRemove`). |
| c6 | Editor, dark | As b1. |
| c7, c8 | Large text | Rows wrap; tee subtitles break per gender. From `STACK_FONT_SCALE` the field goes under its label. The hole sheet scrolls; the focused field and the accessory stay above the keyboard. |
| — | Offline at open | `courses.get` has no data: `SkeletonList`, then the usual offline notice. Editing needs the server; there is no offline course creation. |
| — | Course removed elsewhere | `courses.get` returns null: "This course no longer exists." with Done. |
| — | Round in progress on this course | The editor opens; `saveScorecard` already retires instead of deleting a tee used by a round. |

Signed out is not a state: the picker needs a signed-in user.

## Copy

New keys live in `courses.*` (`start.ts`) unless noted. The core validation
messages are English today; the build gives `ScorecardIssue` a `code` and
`params` so the phone translates them (rows marked *core*), and the web keeps its
English text from the same codes.

| Key | Nederlands | English |
| --- | --- | --- |
| `newFromCardHint` (changes) | Vandaag spelen: typ de kaart over | Play today: type in the card |
| `profile.newCourseHint` (changes) | Typ de kaart van je club over. Daarna kun je er meteen op spelen. | Type in your club's card. Then you can play it straight away. |
| `suggestPlayTodayHint` (changes) | Typ de kaart over | Type in the card |
| `cardNewTitle` | Nieuwe baan | New course |
| `cardContinue` | Verder | Continue |
| `cardIntro` | Alleen jij ziet deze baan. Er is geen kaart van, dus geen afstanden tot de green. Score en handicap tellen gewoon mee. | Only you see this course. It has no map, so there are no distances to the green. Your scores and handicap work as usual. |
| `cardClub` / `cardClubPlaceholder` | Club / Naam van de club | Club / Name of the club |
| `cardName` / `cardNamePlaceholder` | Baan / Bijv. A-lus + B-lus | Course / E.g. A loop + B loop |
| `cardCity` | Plaats | City |
| `cardHoles` / `cardHolesFooter` | Holes / Dit kun je later niet meer wijzigen. | Holes / You can't change this later. |
| `cardSuggest` / `cardSuggestFooter` | Ook doorgeven aan Fairway / Dan zetten wij de baan erin voor iedereen, met kaart. Je kunt dit later terugdraaien. | Also suggest it to Fairway / We can then add it for everyone, with a map. You can undo this later. |
| `cardSuggested` | Doorgegeven aan Fairway | Suggested to Fairway |
| `cardCreateFailed` | Niet aangemaakt. Controleer je verbinding en probeer opnieuw. | Not created. Check your connection and try again. |
| `cardTitle` | Scorekaart | Scorecard |
| `cardSave` / `cardSaved` | Bewaar / Bewaard | Save / Saved |
| `cardProgress` | {done} van {total} holes ingevuld | {done} of {total} holes filled in |
| `cardToFix` | {count, plural, one {1 ding om te verbeteren.} other {# dingen om te verbeteren.}} | {count, plural, one {1 thing to fix.} other {# things to fix.}} |
| `cardSaveFailed` | Niet bewaard. Controleer je verbinding en probeer opnieuw. | Not saved. Check your connection and try again. |
| `cardTees` / `cardAddTee` / `cardTeeColour` | Tees / Tee toevoegen / Welke kleur heeft de tee? | Tees / Add tee / Which colour is the tee? |
| `cardMen` / `cardWomen` | Heren / Dames | Men / Women |
| `cardTeeRating` | CR {cr} · slope {slope} | CR {cr} · slope {slope} |
| `cardCourseRating` / `cardSlope` | Course rating / Slope | Course rating / Slope |
| `cardTeeFooter` | Vul heren, dames of allebei in, zoals op de kaart. | Fill in men, women or both, as on the card. |
| `cardRemoveTee` / `cardRemoveTeeFooter` | Verwijder tee / De lengtes van deze tee gaan mee. | Remove tee / Its lengths go with it. |
| `cardHolesHeader` | Holes | Holes |
| `cardHoleRow` | Par {par} · SI {si} | Par {par} · SI {si} |
| `cardHoleMissing` | Par en SI ontbreken | Par and SI missing |
| `cardHoleTitle` | Hole {n} van {total} | Hole {n} of {total} |
| `cardStrokeIndex` | Stroke index (SI) | Stroke index (SI) |
| `cardNext` / `cardNextHole` / `cardDone` | Volgende / Hole {n} › / Gereed | Next / Hole {n} › / Done |
| `cardDetails` | Gegevens | Details |
| `cardReady` / `cardReadyBody` | Klaar om te spelen / {course} staat bij Jouw banen. | Ready to play / {course} is in Your courses. |
| `cardStartRound` | Start een ronde | Start a round |
| `cardSavedIncomplete` | Bewaard. Maak de kaart af voor je speelt. | Saved. Complete the card before you play. |
| `cardPickerProgress` | Kaart {done} van {total} | Card {done} of {total} |
| `cardDiscardTitle` / `cardDiscardMessage` | Wijzigingen niet bewaard / Je kaart heeft wijzigingen die nog niet bewaard zijn. | Changes not saved / Your card has changes that haven't been saved. |
| `cardKeepEditing` / `cardDiscard` | Verder invullen / Weggooien | Keep editing / Discard |
| `cardGone` | Deze baan bestaat niet meer. | This course no longer exists. |
| `setup.incomplete` (changes) | Holes {holes} missen par of stroke index. | Holes {holes} are missing par or stroke index. |
| `setup.completeCard` / `setup.editCard` / `setup.courseHeader` | Kaart afmaken / Scorekaart bewerken / Baan | Complete the card / Edit scorecard / Course |
| *core* missing field | Vul de club in. / Vul de naam van de baan in. / Vul de plaats in. | Enter the club. / Enter the course name. / Enter the city. |
| *core* too long | Houd de {label} korter dan 81 tekens. | Keep the {label} under 81 characters. |
| *core* slope | Slope is tussen 55 en 155. | Slope is between 55 and 155. |
| *core* course rating | Course rating is tussen {low} en 90, met één decimaal. | Course rating is between {low} and 90, with one decimal. |
| *core* par | Par is tussen 3 en 6. | Par is between 3 and 6. |
| *core* length | Lengte in hele meters, tot 999. | Length is in whole metres, up to 999. |
| *core* SI range | Stroke index is tussen 1 en 18. | Stroke index is between 1 and 18. |
| *core* SI twice | SI {si} staat ook op hole {holes}. Gebruik elk nummer één keer. | Stroke index {si} is on holes {holes}. Use each number once. |
| *core* tee twice / unrated | Elke teekleur één keer. / Vul de rating voor heren, dames of allebei in. | Each tee colour once. / Rate the tee for men, women or both. |

## Bindings

- Routes, pushed in the Home stack beside `suggest-club`:
  `app/(app)/(tabs)/(home)/new-course.tsx` (param `club` for the prefill) and
  `app/(app)/(tabs)/(home)/scorecard/[courseId].tsx`. Screens in
  `src/features/courses/scorecard/`. Profile pushes the same routes.
- `features.ts`: a new `course-scorecard` feature, `parity`, web
  `courses.new` and `courses.$courseId.edit` (a route may sit in two features;
  `course-suggestion` already shares the edit route) and mobile both routes
  above, reason linking ADR 0001's amendment. `course-authoring` keeps catalog
  copies and geometry; drop "links here to add one" from its reason.
- New course: `FormScreen` with `FormInlineTextRow` (Club, Course, City;
  `autoCapitalize="words"`, `maxLength={80}`), `FormSegmentedRow` (9/18),
  `FormSwitchRow`; toolbar via `Stack.Screen` header items. Continue calls
  `courses.create`, then `router.replace` to the editor.
- Editor: `courses.get` for the course, tees and holes; `teesFromRows` turns tee
  rows into `ScorecardTee`s. The draft keeps the typed text of every number
  apart from its parsed value ([number fields](../../docs/standards/number-fields.md));
  `scorecardIssues` and `scorecardProgress` run on the parsed draft on every
  change. The web's `ScorecardEditor` keeps its draft in the component; move the
  text↔`Scorecard` conversion into `@fairway/core/scorecard` so both clients
  parse the same way (comma and point as decimal separator).
- Lists: `InsetList` / `InsetRow`; tee rows lead with the tee colour from
  `SCORECARD_TEES` (a 14 pt dot with a 1 px edge, so white shows on white).
- Tee and hole sheets: local native form sheets over the editor
  ([editors](../../docs/standards/editors.md): local sheets for auxiliary
  controls), editing the editor's draft. Done closes; Cancel on a sheet restores the
  values from when it opened.
- Keyboard: `keyboardType="number-pad"` for SI, slope and lengths,
  `"decimal-pad"` for course rating; `returnKeyType` is not shown on these pads,
  so the accessory (`InputAccessoryView` on iOS, a bar above the keyboard on
  Android) holds ‹ › and Next. The first empty field of a hole takes focus when
  the sheet opens.
- Save: `courses.saveScorecard` with the whole draft; `ConvexError` issues come
  back with the same codes as the client check and are shown at their fields.
  Retry is Save again (the mutation is idempotent for the same card).
- Discard prompt: `usePreventRemove` while the draft differs from the saved card;
  `useConfirm` for the alert.
- Setup: `isScorecardCourse(course) && course.ownerId === me` shows the Course
  section.

## Open runtime questions

- Does an `InputAccessoryView` inside an iOS form sheet stay attached when Next
  moves focus to the next hole and the sheet content re-renders? If not, keep
  the hole sheet mounted and swap only its fields.
- Does the decimal pad offer a comma in the Dutch locale on both platforms? The
  parser accepts both either way.

## Out of scope

Map or green authoring on the phone, copies or edits of catalog courses,
offline course creation, deleting a scorecard course on the phone (the web keeps
it), and the map-version offer (already in round setup).
