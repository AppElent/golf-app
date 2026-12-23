---
type: design
description: Read when building "Course not listed?" (APP-2064): the club suggestion flow at the end of the course picker.
issue: APP-2060
approved: 2026-12-23
---

# "Course not listed?" · final

Visual reference: [course-not-listed_final.html](course-not-listed_final.html)
(screenshots in [`screens/`](screens/), `course-not-listed_*.png`). Data model:
[datamodel.md § 3](datamodel.md#3-course-suggestions-without-a-course).
Platform: the phone app (iOS and Android). The web keeps its scorecard form
(APP-1251); ADR 0001 is unchanged, because a suggestion authors no course.

## Decisions

- **Two ways out of the picker, in one section.** The existing "Course not
  listed?" section gets a first row, "Suggest your club", above the existing
  "New course from a scorecard" row. Suggesting asks Fairway to add the club for
  everyone; the scorecard row is how to play today.
- **A pushed screen, not a sheet** ([editors](../../docs/standards/editors.md)):
  a map needs height, and the screen has three parts. Toolbar: Cancel (leading),
  Send (trailing, disabled until the club name is valid).
- **The location is a pin.** The pin is fixed in the map's centre; the user
  pans and zooms the map under it. The pin's coordinate is the suggestion's
  `location`. No OSM polygon picking (no live Overpass).
- **The photo is optional** and only seen by the Fairway team. One photo.

## States

| State | What shows |
| --- | --- |
| Picker, results | Results, then "Course not listed?" with both rows (a1, a3). |
| Picker, no results for a query | "No results" empty state, then the section; the first row reads "Suggest ‘{query}’" (a2). Opening it prefills the club name with the query. |
| Picker, empty catalog | As today, plus the new row. |
| Form, prefilled | Club filled, map on the current location at ~1 km span, Send enabled (b1). |
| Form, empty, location off or denied | Club empty, Send disabled, map on the Netherlands (whole country), hint names zooming in (b2). The locate button asks for permission when it is undetermined; when denied, it opens Settings. |
| Form, with photo | Thumbnail, file name, "Remove" (b3). |
| Sending | Send shows a spinner and is disabled; fields stay editable but a second send is blocked. The photo uploads first (`POST /suggestions/photo` with the photo's `uploadKey`), then `suggestMissing` with the draft's `submissionKey`. |
| Send failed | Inline error under the form, everything kept (b4). Retry is Send again with the same `submissionKey` and `uploadKey`; a photo that already arrived is returned, not stored again. If the first send did arrive, the retry returns that suggestion and shows Sent. |
| Server refusal | `ConvexError` code shown at its field: club too long or empty, location outside the Netherlands, too many open suggestions, photo too large or not an image. |
| Sent | Confirmation screen with Done; replaces the form in the stack, so Back returns to the picker (c1, c2). |
| Cancel, clean | Closes at once. |
| Cancel or back-swipe, dirty | Action sheet: "Discard" (destructive) / "Keep editing" (c3). Dirty means a changed club, a moved map, or a photo. |
| Large text | Rows wrap; the toolbar keeps its three items (c4). |
| Dark | All screens (a3, b3, c2). |

Signed out is not a state: the picker needs a signed-in user already.

## Copy

| Key (`courses.*`) | Nederlands | English |
| --- | --- | --- |
| `notListed` (exists) | Staat je baan er niet bij? | Course not listed? |
| `suggestClub` | Club doorgeven | Suggest your club |
| `suggestClubQuery` | ‘{query}’ doorgeven | Suggest ‘{query}’ |
| `suggestClubHint` | Wij vragen de club om de baan en zetten hem erin | We ask the club for its course and add it |
| `newFromCard` (exists) | Nieuwe baan van scorekaart | New course from a scorecard |
| `newFromCardHint` (changes) | Vandaag spelen: typ de kaart over op het web | Play today: type in the card on the web |
| `suggestTitle` | Club doorgeven | Suggest your club |
| `suggestSend` | Verstuur | Send |
| `suggestClubLabel` | Club | Club |
| `suggestClubPlaceholder` | Naam van de club | Name of the club |
| `suggestWhere` | Waar ligt de club? | Where is the club? |
| `suggestWhereHint` | Schuif de kaart tot de speld op de baan staat. | Move the map until the pin is on the course. |
| `suggestWhereNoLocation` | Locatie staat uit. Zoom in en schuif de kaart tot de speld op de club staat. | Location is off. Zoom in and move the map until the pin is on the club. |
| `suggestPhoto` | Scorekaart (optioneel) | Scorecard (optional) |
| `suggestTakePhoto` | Foto maken | Take photo |
| `suggestChoosePhoto` | Kies foto | Choose photo |
| `suggestPhotoHint` | Met de kaart gaat het sneller. Alleen het Fairway-team ziet de foto. | The card makes it quicker. Only the Fairway team sees the photo. |
| `suggestPhotoPrivate` | Alleen het Fairway-team ziet de foto. | Only the Fairway team sees the photo. |
| `suggestRemovePhoto` | Verwijder | Remove |
| `suggestFailed` | Niet verstuurd. Controleer je verbinding en probeer opnieuw. | Not sent. Check your connection and try again. |
| `suggestSentTitle` | Doorgegeven | Suggested |
| `suggestSentBody` | We vragen {club} om toestemming voor hun baangegevens. Dat kan een paar weken duren; daarna staat de baan in de lijst. | We ask {club} for permission to use their course data. That can take a few weeks; then the course shows up in the list. |
| `suggestPlayToday` | Vandaag al spelen? | Want to play today? |
| `suggestDiscardMessage` | Je doorgave is nog niet verstuurd. | Your suggestion hasn't been sent. |
| `suggestDiscard` | Weggooien | Discard |
| `suggestKeepEditing` | Verder invullen | Keep editing |

Server error codes (`serverErrors.*`): `suggestionClub` ("Vul de naam van de club
in, tot 80 tekens." / "Enter the club's name, up to 80 characters."),
`suggestionLocation` ("Zet de speld op een club in Nederland." / "Put the pin on a
club in the Netherlands."), `suggestionLimit` ("Je hebt al 5 clubs doorgegeven die
we nog bekijken." / "You already have 5 clubs waiting for review."),
`suggestionPhoto` ("Deze foto past niet. Kies een andere foto." / "This photo
doesn't fit. Choose another photo."): wrong type or over 3 MB after resizing,
which a normal phone photo never reaches.

## Bindings

- Route: `apps/mobile/src/app/(app)/courses/suggest.tsx` (pushed), param
  `club` for the prefill. Screen in `features/courses/suggest/`.
- Picker row: `InsetRow` with `leading={{ symbol: "envelope" }}`, `accent`,
  `chevron`, in the existing `newFromCard` `InsetList` (`course-picker-screen.tsx`).
- Fields: `FormTextField` for the club (`autoCapitalize="words"`,
  `maxLength={80}`, `returnKeyType="done"`); `InsetSection` headers.
- Map: `react-native-maps` `MapView`, `mapType="hybrid"` (iOS) / `"satellite"`,
  pin as an overlay `View` with `pointerEvents="none"`, `onRegionChangeComplete`
  stores the centre. Height 190 pt; 160 pt from `STACK_FONT_SCALE`. The map's own
  legal link stays visible.
- Photo: `expo-image-picker` `launchCameraAsync` / `launchImageLibraryAsync`,
  then resize with `expo-image-manipulator` to a long edge of 2048 px, JPEG
  quality 0.7, before upload;
  upload as a `POST` to `<CONVEX_SITE_URL>/suggestions/photo` with the Clerk
  token as `Authorization: Bearer …` and `Content-Type: image/jpeg`, which returns the `suggestionPhotos` id.
- Mutation: `courses.suggestMissing`
  ([datamodel.md § 3](datamodel.md#3-course-suggestions-without-a-course)).
- Draft: local screen state only (no persistence across app restarts), with a
  `submissionKey` (`Crypto.randomUUID()`) made once per draft and an
  `uploadKey` made once per picked photo; the discard
  prompt guards Cancel, Back and the swipe (`usePreventRemove`).

## Open runtime questions

- Does `MapView` in hybrid mode render under the iOS large-title scroll view
  without stealing the vertical pan? If it does, disable `scrollEnabled` on the
  ScrollView while a map gesture runs.
- The first camera or library use shows the system permission prompt; the
  usage strings must be in `app.config.ts`, so this ships in a native build.
