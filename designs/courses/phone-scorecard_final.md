---
type: design
description: "Read when building scorecard-course entry on the phone (APP-1832): a new course from a scorecard, its card editor, and the way back to an incomplete card."
version: 1.1.0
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
- **The editor is one draft, and only the editor discards it.** The tee and hole
  sheets write straight into the editor's draft and have only Done: closing a
  sheet by Done, swipe or Android Back keeps what was typed, so walking ten holes
  with Next never loses them. Only the editor's Save writes to the server, and
  only its Cancel (or Back) can throw changes away, after asking. A half card can
  be saved; a value that breaks a rule disables Save and is named at its field
  and in the summary line.
- **Numbers are ordinary entry** ([number fields](../../docs/standards/number-fields.md)):
  focus keeps the typed value, an empty field is "not filled in" (lengths are
  optional, par and SI are needed to play), and every field is checked on each
  change against the parsed value; the commit boundary is the editor's Save.
- **Incomplete is a state the phone handles itself.** Round setup on an
  incomplete own scorecard course (holes without par or SI, or no tee yet) offers
  "Complete the card" instead of sending the golfer to the web. Progress shows in
  setup and in the editor, not in the picker: `courses.list` returns no holes,
  and the picker needs no backend change.
- **The hole count sets every count.** Progress, "Hole n of N", the last-hole
  Done and the summary use the course's own 9 or 18. A 9-hole card keeps SI 1–18,
  as on the web.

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
| a4 | Creating | Continue shows a spinner and is disabled; a second tap is ignored; the fields stay as typed. On success the editor replaces this screen in the stack, so Back from the editor returns to the picker. |
| a5 | Create failed | Inline error under the form; everything kept. A `ConvexError` (invalid detail, `tooManyCourses`) is definitive: its message shows and nothing was made. A dropped connection is not: the course may or may not exist, so the message says so (`cardCreateUnsure`). `create` inserts a course on each call, so before a retry the screen reads `courses.list`. If exactly one own scorecard course with the same club, name and hole count appeared since the screen opened, it asks "Open Vlietlanden 18 holes?" (Open / Make a new one) instead of guessing; none, or more than one, retries as new. |
| — | New course, Cancel or Back with input | The same discard alert as c5, with the details copy. Clean closes at once. |
| b0 | Editor, fresh | Right after creating: no tees, every hole "Par and SI missing", Save reads "Saved" and is off. The Tees section shows only "Add tee"; its footer says a round needs at least one tee. |
| b1 | Editor, partly filled | Toolbar Cancel / Save. A progress bar with one segment per hole (9 or 18) and "6 of 18 holes filled in" (a hole counts with par and SI). Sections Tees, Holes, Details. |
| b1n | Editor, 9 holes | Nine segments, "3 of 9 holes filled in", the hole list ends at 9. |
| b2 | Editor, bottom | Remaining holes, then Details: Club, Course, City and the "Suggested to Fairway" switch. The switch is applied at once through `setSuggested`, like the web, and is not part of the draft: while it runs the switch is disabled; on failure it flips back and `useToast().error` shows "Not changed. Check your connection and try again." |
| b3 | Editor, invalid | Save off. The summary starts "1 thing to fix." in red; the broken row's subtitle names the problem. |
| b4 | Save failed | Inline error "Not saved. Check your connection and try again." under the summary; the draft stays. Save again retries. |
| b4s | Saving | Save shows a spinner and is disabled, and the editor is read-only until the save returns: rows and sheets don't open, so no edit can arrive mid-save. On success the editor stays (incomplete) or moves to c1 (complete); on failure b4. |
| b0 | Clean | Save reads "Saved" and is off. Cancel closes at once. |
| b5 | Add tee | Action sheet "Which colour is the tee?" with the colours not on the card, in card order (`SCORECARD_TEES`). Hidden when all five are on the card. |
| b6 | Tee sheet | Form sheet titled with the colour dot and name, with Done only. Men and Women groups, each Course rating (decimal pad, comma or point, one decimal) and Slope (number pad). Footer "Fill in men, women or both, as on the card." Remove tee (destructive) with "Its lengths go with it." |
| b6r | Remove a tee with lengths | Alert "Remove Red?" / "The lengths of 7 holes go with it." Remove (destructive) / Cancel. A tee without lengths goes without asking. Removing changes only the draft; Discard in the editor brings it back. |
| b7 | Tee sheet, invalid | The field outlined, its message under the group, once the golfer has left that field or the problem was already there when the sheet opened (APP-2369); a field not reached yet stays plain. Done still closes (the value stays in the draft and blocks Save). The hole sheet follows the same rule. |
| b8 | Hole sheet | "Hole 7 of 18", Done only. Par segmented 3–6, then SI and one length per tee (number pad, unit "m"). Keyboard accessory: ‹ › between fields, Next. On Android the same bar sits above the keyboard as a view in the sheet (b8a). |
| b8a | Hole sheet, Android | Material sheet; the ‹ › / Next bar above the system number keyboard. |
| b9 | Hole sheet, last field | Next reads "Hole 8 ›" and moves to hole 8's first empty field. On the last hole (9 or 18) it reads Done and closes the sheet. |
| b10 | Hole sheet, SI twice | Every hole with that SI is outlined and names the others: "SI 1 is on hole 5 too. Use each number once." (three or more: "on holes 5 and 11 too"). The summary counts it as one thing to fix. Done, ‹ › and Hole › still move; the draft keeps the value. |
| b11 | Hole sheet, dark | As b9. |
| c1 | Saved, complete | "Ready to play" with "Start a round" (pushes `/setup/<id>`) and Done. |
| c2 | Saved, incomplete | Back to the picker; the course is in "Your courses" as today ("My course · No map"); toast "Saved. Complete the card before you play." |
| c3 | Setup, incomplete | For an own scorecard course: what is missing (holes without par or SI, or "No tee yet."), a "Complete the card" row that opens the editor, and "6 of 18 holes filled in". Start stays off. Catalog copies keep today's "Add one on the web first." |
| c4 | Setup, own scorecard course | "Edit scorecard" row. |
| c5 | Cancel or Back with changes | Alert "Changes not saved" / "Your card has changes that haven't been saved." with Keep editing / Discard (destructive). Guards Cancel, Back and the swipe (`usePreventRemove`). |
| c6 | Editor, dark | As b1. |
| c7, c8 | Large text | Rows wrap; tee subtitles break per gender. From `STACK_FONT_SCALE` each field goes under its label, lengths included (c8). The hole sheet scrolls; the focused field and the accessory stay above the keyboard. |
| d1 | Offline at open | `courses.get` has no data: `SkeletonList`, then the usual offline notice. Editing needs the server; there is no offline course creation. |
| d2 | Course removed elsewhere | `courses.get` returns null, or the course is `retired` (removed with rounds on it; still readable, saves refused): "This course no longer exists." with Done. |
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
| `cardSuggest` / `cardSuggestFooter` | Ook doorgeven aan Fairway / Dan kan het Fairway-team deze baan bekijken en voor iedereen toevoegen, met kaart. Je kunt dit later terugdraaien. | Also suggest it to Fairway / We can then add it for everyone, with a map. You can undo this later. |
| `cardSuggested` | Doorgegeven aan Fairway | Suggested to Fairway |
| `cardCreateFailed` | Niet aangemaakt. Controleer je verbinding en probeer opnieuw. | Not created. Check your connection and try again. |
| `cardCreateUnsure` | Geen antwoord. Misschien is de baan al gemaakt; we kijken het na als je het opnieuw probeert. | No answer. The course may already be made; we check when you try again. |
| `cardCreateFound` / `cardCreateOpen` / `cardCreateNew` | {course} openen? / Openen / Nieuwe maken | Open {course}? / Open / Make a new one |
| `serverErrors.tooManyCourses` | Je hebt al 50 eigen banen. Verwijder er een op het web om een nieuwe te maken. | You already have 50 courses of your own. Delete one on the web to make a new one. |
| `cardSuggestFailed` | Niet gewijzigd. Controleer je verbinding en probeer opnieuw. | Not changed. Check your connection and try again. |
| `cardDetailsDiscardMessage` | Deze baan is nog niet gemaakt. | This course hasn't been made yet. |
| `cardTitle` | Scorekaart | Scorecard |
| `cardSave` / `cardSaved` | Bewaar / Bewaard | Save / Saved |
| `cardProgress` | {done} van {total} holes ingevuld | {done} of {total} holes filled in |
| `cardToFix` (`plural`: `{ one, other }`) | one: 1 ding om te verbeteren. · other: {count} dingen om te verbeteren. | one: 1 thing to fix. · other: {count} things to fix. |
| `cardSaveFailed` | Niet bewaard. Controleer je verbinding en probeer opnieuw. | Not saved. Check your connection and try again. |
| `cardTees` / `cardAddTee` / `cardTeeColour` | Tees / Tee toevoegen / Welke kleur heeft de tee? | Tees / Add tee / Which colour is the tee? |
| `cardTeesFooter` (no tee yet) | Een ronde heeft minstens één tee nodig. | A round needs at least one tee. |
| `cardRemoveTeeTitle` / `cardRemoveTeeMessage` (`plural`) | {tee} verwijderen? / one: De lengte van 1 hole gaat mee. · other: De lengtes van {count} holes gaan mee. | Remove {tee}? / one: The length of 1 hole goes with it. · other: The lengths of {count} holes go with it. |
| `cardMen` / `cardWomen` | Heren / Dames | Men / Women |
| `cardTeeRating` | CR {cr} · slope {slope} | CR {cr} · slope {slope} |
| `cardCourseRating` / `cardSlope` | Course rating / Slope | Course rating / Slope |
| `cardTeeFooter` | Vul heren, dames of allebei in, zoals op de kaart. | Fill in men, women or both, as on the card. |
| `cardRemoveTee` / `cardRemoveTeeFooter` | Verwijder tee / De lengtes van deze tee gaan mee. | Remove tee / Its lengths go with it. |
| `cardHolesHeader` | Holes | Holes |
| `cardHoleRow` | Par {par} · SI {si} | Par {par} · SI {si} |
| `cardHoleMissing` / `cardParMissing` / `cardSiMissing` | Par en SI ontbreken / Par ontbreekt · SI {si} / Par {par} · SI ontbreekt | Par and SI missing / Par missing · SI {si} / Par {par} · SI missing |
| `cardHoleLengths` | Lengtes zijn niet verplicht. | Lengths are optional. |
| `cardHoleTitle` | Hole {n} van {total} | Hole {n} of {total} |
| `cardStrokeIndex` | Stroke index (SI) | Stroke index (SI) |
| `cardNext` / `cardNextHole` / `cardDone` | Volgende / Hole {n} › / Gereed | Next / Hole {n} › / Done |
| `cardDetails` | Gegevens | Details |
| `cardReady` / `cardReadyBody` | Klaar om te spelen / {course} staat bij Jouw banen. | Ready to play / {course} is in Your courses. |
| `cardStartRound` | Start een ronde | Start a round |
| `cardSavedIncomplete` | Bewaard. Maak de kaart af voor je speelt. | Saved. Complete the card before you play. |
| `cardDiscardTitle` / `cardDiscardMessage` | Wijzigingen niet bewaard / Je kaart heeft wijzigingen die nog niet bewaard zijn. | Changes not saved / Your card has changes that haven't been saved. |
| `cardKeepEditing` / `cardDiscard` | Verder invullen / Weggooien | Keep editing / Discard |
| `cardGone` | Deze baan bestaat niet meer. | This course no longer exists. |
| `setup.incomplete` (changes) | Holes {holes} missen par of stroke index. | Holes {holes} are missing par or stroke index. |
| `setup.completeCard` / `setup.editCard` / `setup.courseHeader` / `setup.noTeeYet` | Kaart afmaken / Scorekaart bewerken / Baan / Nog geen tee. | Complete the card / Edit scorecard / Course / No tee yet. |
| *core* missing field | Vul de club in. / Vul de naam van de baan in. / Vul de plaats in. | Enter the club. / Enter the course name. / Enter the city. |
| *core* too long | Houd de {label} korter dan 81 tekens. | Keep the {label} under 81 characters. |
| *core* slope | Slope is tussen 55 en 155. | Slope is between 55 and 155. |
| *core* course rating | Course rating is tussen {low} en 90, met één decimaal. | Course rating is between {low} and 90, with one decimal. |
| *core* par | Par is tussen 3 en 6. | Par is between 3 and 6. |
| *core* length | Lengte in hele meters, tot 999. | Length is in whole metres, up to 999. |
| *core* SI range | Stroke index is tussen 1 en 18. | Stroke index is between 1 and 18. |
| *core* SI twice (on each hole involved, `{others}` = the other holes) | SI {si} staat ook op hole {others}. Gebruik elk nummer één keer. | SI {si} is on hole {others} too. Use each number once. |
| *core* tee twice / unrated | Elke teekleur één keer. / Vul de rating voor heren, dames of allebei in. | Each tee colour once. / Rate the tee for men, women or both. |

## Bindings

- Routes, pushed in the Home stack beside `suggest-club`:
  `app/(app)/(tabs)/(home)/new-course.tsx` (param `club` for the prefill) and
  `app/(app)/(tabs)/(home)/scorecard/[courseId].tsx`. Screens in
  `src/features/courses/scorecard/`. Profile pushes the same routes.
- `features.ts`: a new `course-scorecard` feature, `parity`, owning web
  `courses.new` and both mobile routes above, reason linking ADR 0001's
  amendment. Each route has exactly one owner
  ([platform parity](../../docs/standards/platform-parity.md)): the shared edit
  page `courses.$courseId.edit` stays in `course-authoring`, and scorecard
  editing on the web is embedded there. `course-authoring` drops `courses.new`
  and "links here to add one" from its reason.
- New course: `FormScreen` with `FormInlineTextRow` (Club, Course, City;
  `autoCapitalize="words"`, `maxLength={80}`), `FormSegmentedRow` (9/18),
  `FormSwitchRow`; toolbar through the existing `NavHeader` adapter
  (`src/ui/nav-header.tsx`). `FormInlineTextRow` has no error prop or typed ref
  today: the build adds an `invalid` outline and a forwarded `TextInput` ref for
  programmatic focus. Continue calls `courses.create`, then `router.replace` to
  the editor.
- Editor: `courses.get` for the course, tees and holes; `teesFromRows` turns tee
  rows into `ScorecardTee`s. The draft keeps the typed text of every number
  apart from its parsed value ([number fields](../../docs/standards/number-fields.md));
  `scorecardIssues` and `scorecardProgress` run on the parsed draft on every
  change. A course that is `null` or `retired` shows d2. The web's `ScorecardEditor` keeps its draft in the component; move the
  text↔`Scorecard` conversion into `@fairway/core/scorecard` so both clients
  parse the same way (comma and point as decimal separator).
- Lists: `InsetList` / `InsetRow`; tee rows lead with the tee colour from
  `SCORECARD_TEES` (a 14 pt dot with a 1 px edge, so white shows on white).
- Tee and hole sheets: local native form sheets over the editor
  ([editors](../../docs/standards/editors.md): local sheets for auxiliary
  controls), writing straight into the editor's draft. Done, swipe and Android
  Back all close and keep the input; there is no Cancel on a sheet.
- Keyboard: `keyboardType="number-pad"` for SI, slope and lengths,
  `"decimal-pad"` for course rating; `returnKeyType` is not shown on these pads,
  so the accessory (`InputAccessoryView` on iOS, a bar above the keyboard on
  Android) holds ‹ › and Next. The first empty field of a hole takes focus when
  the sheet opens.
- Save: `courses.saveScorecard` with the whole draft; `ConvexError` issues come
  back with the same codes as the client check and are shown at their fields.
  Retry is Save again: sending the same card twice gives the same result, as
  long as nothing edited the course in between.
- Core issue codes: `ScorecardIssue` gains `code` and `params`. The duplicate-SI
  rule gives every involved hole its own issue with `params.others` and one
  shared `group` key, so the summary counts groups, not fields (today the
  second hole gets an empty message). The web formats the same codes to its
  English text.
- Discard prompt: `usePreventRemove` while the draft differs from the saved card,
  and on the new-course screen while any field differs from its prefill;
  `useConfirm` for the alert.
- Setup: `isScorecardCourse(course) && course.ownerId === me` shows the Course
  section and replaces `setup.noTees` and the web hint of `setup.incomplete`
  with c3; `scorecardProgress` on `courses.get`'s holes gives the count.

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
