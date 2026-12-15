# Club pictures in Mijn tas

Eric approved [round 1](club-pictures_round1/README.md) on 12 December 2026 for
[APP-1562](https://linear.app/appelent/issue/APP-1562). Open the
[final study](club-pictures_final.html) locally to edit a name, change the theme
or pick a state. The [round source](club-pictures_round1.html) and
[journeys](flows.html) record the decision. Direction A won. The phone derives
the picture from the name, including for previously saved clubs.

## Recognition and exact copy

Use one pure function in `packages/core` for both views. Return a stable kind
and translate it on the phone. Follow `kind` in the final HTML. Trim, lowercase
and ignore spaces and hyphens. Try the entire compact name first, then the
first two words together, then the first word. Match whole candidates in the
order below. A digit means one digit. Keep the user's spelling in the field
and list. Never infer a kind from distance.

| NL | EN | Recognised names, independent of interface language |
| --- | --- | --- |
| Driver | Driver | Driver, DR, 1w |
| Hout | Wood | Wood, Hout or Houten with an optional digit, or a digit followed by w |
| Hybride | Hybrid | Hybrid, Hybride or Rescue with an optional digit, or a digit followed by h |
| IJzer | Iron | IJzer or Iron with an optional digit, or a digit followed by i |
| Wedge | Wedge | PW, GW, SW, LW, AW, Wedge, Sand Wedge, Gap Wedge, Pitching Wedge, Lob Wedge or 40° through 69° |
| Putter | Putter | Putter, PT |
| Overig | Other | Any other nonempty name, illustrated by a ball on a tee |

“Ijzer 7”, “IJzer 7 met verlengde shaft” and “7i” show the same iron.
“Rescue 4” shows a hybrid. “Chipper” and “Bliksem” show Other. “Driver Bliksem”
shows a driver. A player can keep a nickname or prefix it with the type.
There is no picker or override. Renaming a club can change the picture.

## Phone screens

- In `apps/mobile/src/features/profile/clubs/clubs-screen.tsx`, put the
  illustration before the name in each `InsetRow`. Use the original paths,
  gradients and green ferrule in `pic` in the final HTML. Fit the 72 × 72
  viewBox into 44 × 44 logical points, with 11 points before the name.
  Keep the muted outline legible against both surface tokens. No badge, remote
  image, manufacturer mark or added type subtitle. Keep the bag symbol on
  the standard bag action.
- Extend `RowLeading` in `ui/inset-list.shared.ts` for an illustration.
  Its current symbol and initial variants cannot display these drawings.
  Support both the SwiftUI adapter in `inset-list.ios.tsx` and the React Native
  adapter in `inset-list.tsx`. Leave other callers unchanged. Include the
  localised picture label in the row's accessible name once, alongside the
  name and distance. Avoid repeating an identical name and type. The picture
  has no separate tap or focus target.
- In `club-editor-screen.tsx`, place a read-only preview immediately after
  the name field inside the existing `FormSection`. Show **Type op basis van naam**
  / **Type based on name** above the localised type. Use the same artwork.
  Bind to the draft name on each edit. A blank name shows the label only.
  An unknown name is valid. Speak a changed type once without moving focus.
  Add these strings to `clubsNl` and `clubsEn` in `src/i18n/messages/history.ts`
  under the mobile app. Reuse existing form, distance, menu and error copy.
- Preserve the existing tap to edit, add, reorder, swipe, action menu and delete
  confirmation. The study's ellipsis represents access to the row actions.
  Keep native back and keyboard behaviour. Wrap long names and stack distances
  below the name at large type. Preserve the picture size and row hit target.

## State checklist

The final study's first control selects the following cases. Use the next
two controls for light or dark and iOS, SE, Android or large text.

| Cases | Expected picture behaviour |
| --- | --- |
| Mijn tas, Standaardtas, Lange naam, Opgeslagen | Use saved names in the current order. Driver, 3w and 5w, 4i–9i and PW/GW/SW cover all twelve defaults. |
| Lege tas, Aanvullen, Toevoegen…, Toevoegen mislukt | No placeholder club. Keep existing rows, prevent duplicate additions and show pictures as clubs arrive. |
| Laden, Laden mislukt, Offline, Geen verbinding | No invented types during loading. Cached names work offline. Without a cached list, keep the retry state. |
| Club bewerken, Onbekende club, Nieuwe club, Naam gewijzigd, Toetsenbord | Start with the current name or a blank field. Update the preview above the keyboard. Leave the saved row alone until commit. |
| Ongeldig, Opslaan, Opslaan mislukt, Wijzigingen weggooien | Keep the draft and preview through validation, pending and retry. Cancel dismissal to resume editing. Discard restores the saved picture. |
| Acties, Veegactie, Verwijderen, Verplaatsen mislukt, Verwijderen mislukt | Move the picture with its club. On failure keep the correct name and picture together. No actions on the image itself. |
| Geschiedenis | Distance history, measured totals and the optional total field are context from [APP-1447](https://linear.app/appelent/issue/APP-1447). They remain separate work. |

## Compatibility and proof

No schema, mutation, cache, migration, export, deletion or permission change.
Existing clients still send name and carry. Use the current `DEFAULT_BAG`
and `missingDefaults` unchanged. The illustrations ship locally. Leave Play,
Stats, score entry and web unchanged.

Test every default, aliases above, case, separators, nicknames, blank input
and unknown names. Verify draft changes, cancellation, save and offline
reopening. On iOS and Android check the actual bundled artwork in native
rows, including SwiftUI sizing, dark outlines, scroll position, keyboard,
large type and VoiceOver/TalkBack announcements. Capture the full standard
bag and an unknown club on a small phone in both themes. The gallery shows
HTML layouts only. Native rendering and assistive technology remain unverified.
