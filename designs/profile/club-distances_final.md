# Club distances and history · APP-1447

Eric approved [round 1 on the Profile & bag canvas](https://claude.ai/artifact/LBTAbSuuJ8jnrau2dxCEq8#page-app1447) and the [data model](https://linear.app/appelent/issue/APP-1447) together. The [six boards and screenshots](club-distances_final/) come from [the reviewed snapshot](https://github.com/AppElent/golf-app/tree/509f6005af554a3f56bac7c1c83e107b266b5c5c/designs/profile/club-distances_round1). The canvas notes preserve the original question. The decisions below govern the phone build.

## Decisions

1. **1A · Play** uses the median measured total from three marked shots onward. Otherwise use the entered total, then carry. Distance to the next marked shot includes roll.
2. **2A · History** records saved distances, including a measurement explicitly adopted with “Gebruik”. A moving median alone creates no entry.
3. **3A · My bag** gives carry the prominent value and shows the saved total underneath when present.

For example, the 7i carries 150 m and has a saved total of 162 m from nine shots. With eleven shots the median is 164 m. Stats and Play use 164 m while the bag and history still show 162 m. “Gebruik 164 m als totaal” fills Total. Saving that change records the new total with its shot count.

## Boards and bindings

Each image pairs light and dark examples. The source files share the image names with a `.dc.html` extension. Ladder informed the newest-first dates and differences. Cal AI informed the current value above the list.

| Board | State and action |
| --- | --- |
| [BG-Bag](club-distances_final/Main.png) | Profile → My bag (`clubs-screen.tsx`, `clubs:list`). Show the chosen unit throughout. Omit the secondary line for clubs without a total, including 5w, 4i and GW. Tap a row to edit or add a club. |
| [BG-Editor](club-distances_final/BG-Editor.png) | In `club-editor-screen.tsx`, use the existing `NavHeader`, `FormScreen`, `FormSection` and `FormTextField`. Name, required carry and optional total have labels above them. Keep m or yd inside each distance field. Show the on-course median, count and typical range from `clubDistances`. The Use action fills total. Below it show the latest three states with date, source and both values. The disclosure shows the full count and opens history. |
| [BG-History](club-distances_final/BG-History.png) | Show club, current distances, effective date and source. Group newest first by year. Each row gives the values from that date, source and difference from the preceding state. Use – for absent total. Show the undated original carry under Earlier. |
| [BG-States](club-distances_final/BG-States.png) | On create focus Name and omit measurement and history. The 5w has no total or earlier distances. Two shots show a measurement and one remaining before automatic use. Saving 145 m total against 150 m carry focuses Total with an inline error and writes nothing. Offline failure keeps the draft and explains when history returns. Loading shows skeletons with Save disabled. Deletion from My bag confirms loss of history and offers cancel. |
| [BG-Stats](club-distances_final/BG-Stats.png) | In `stats-model.ts` and `stats-screen.tsx`, label the measured total whenever shots exist, even the PW with two shots. Otherwise show entered total, then entered carry. Include count and typical range where shown. |
| [BG-Large](club-distances_final/BG-Large.png) | At xxxL keep labels above fields and move history values below the date. On the 375 × 667 SE the measurement starts below the fold. |

## Data model

`clubs` gains `totalMeters: v.optional(v.number())`. `carryMeters` stays required. Existing clubs keep their carry and have no total.

**New table** `clubDistanceChanges`, one row per saved state of a club's distances:

| Field | Type | Meaning |
| -- | -- | -- |
| `userId` | `v.string()` | Owner, as on `clubs` |
| `clubId` | `v.id("clubs")` | The club |
| `carryMeters` | `v.number()` | Carry after this change |
| `totalMeters` | `v.optional(v.number())` | Total after this change, absent when none |
| `source` | `"entered" \| "measured"` | Typed by the golfer, or adopted from marked shots with "Use" |
| `shots` | `v.optional(v.number())` | For `measured`: how many shots the value came from |
| `at` | `v.optional(v.number())` | When it was saved; absent = the state from before history began |

Indexes: `by_club` on `[clubId, at]` and `by_user` on `[userId]`.

**Writes**

* Creating a club writes its first state.
* Saving with no change to carry or total writes nothing.
* The first change to a club from before this release first writes its old state without `at`, then the new state.
* An installed app sends only `name` and `carryMeters`. The stored total stays. If the new carry is above the total, the total is cleared and that is recorded as a change.
* A total shorter than the carry is refused by the mutation, not only the screen.
* A value entered in yards is stored as unrounded metres, so a golfer who uses yards sees exactly what they typed.

**Reads**

* The history comes from its own query (`clubs:history`, by club, newest first), owner only. It is not part of `clubs:list`, so it is not cached on the device for offline play.

**Delete, export, account deletion**

* `clubs:remove` deletes the club's history rows with it.
* The table is registered in the `USER_DATA` registry (`convex/userData.ts`): included in data export, removed on account deletion.

**Learned distance**

* `learnedBag` writes the measured median into the total, not the carry, from `LEARNED_MIN_SHOTS = 3`. `effectiveBag` and `missingDefaults` stay on carry.
* Club advice on Play uses the measured total, else the entered total, else the carry (design choice 1A).
* `shots.club` still stores the club name, so renaming a club resets its measured total. Out of scope here.

## Copy

The boards use Dutch. Keep existing localized controls in `clubsNl` and `clubsEn` (`apps/mobile/src/i18n/messages/history.ts`). The source has no separate English boards. The following are the Dutch strings with variable values shown as on the boards.

| Context | Text |
| --- | --- |
| Bag and editor | Mijn tas · Club toevoegen · Club bewerken · Bewaar |
| Fields and placeholders | Naam · Ijzer 7 · Carry · 150 · Totaal · Optioneel |
| Explanation | Carry: tot de bal landt. Totaal: tot hij stilligt. |
| Measurement | Gemeten op de baan · 164 m totaal · 11 slagen · meestal 157–170 m |
| Below threshold | 2 slagen · nog 1 tot Fairway hem gebruikt |
| Action | Gebruik 164 m als totaal |
| Advice | Op de baan rekent Fairway met je gemeten totaal zodra een club 3 slagen heeft. |
| Preview | Geschiedenis · Nu · uit 9 slagen · Ingevoerd · Alle wijzigingen |
| Footer | Verander je een afstand, dan bewaart Fairway de oude hier met de datum. |
| Empty | Nog geen eerdere afstanden. Verander je een afstand, dan bewaart Fairway de oude hier met de datum. |
| Current | 7i · nu / Sinds 14 nov 2026 · totaal uit 9 gemarkeerde slagen / Sinds 9 dec 2026 · ingevoerd |
| Changes | Uit 9 slagen · totaal +4 / Ingevoerd · carry +5 / Ingevoerd · totaal erbij / Club toegevoegd |
| History footer | Gemeten afstanden zijn totaal: carry plus rol. |
| Legacy | Eerder / Datum onbekend / Uit je tas van vóór de geschiedenis |
| Legacy footer | Wat je invoerde voordat Fairway afstanden bewaarde, staat hier zonder datum. |
| Invalid | Totaal kan niet korter zijn dan de carry (150 m). |
| Offline | Club niet opgeslagen. Controleer je verbinding en probeer opnieuw. / De geschiedenis laadt zodra je weer online bent. |
| Delete | 7i verwijderen? / De afstanden en de geschiedenis van deze club gaan ook weg. / Annuleer / Verwijderen |
| Stats | Statistieken / Clubafstanden / Gemeten totaal · meestal 238–255 · 14 slagen / Gemeten totaal · 2 slagen / Ingevoerd totaal / Ingevoerd carry · nog geen totaal |
| Stats footer | Gemeten is totaal: carry plus rol, uit slagen die je op de baan markeert. Zonder slagen zie je wat je invoerde. |

## Build verification

The issue requires English and Dutch. New English wording is absent from the approved snapshot. Verify both locales, keyboard and draft behaviour on iOS and Android against these states. Check the small screen and both themes. Cover advice and the learned distance in core tests. Check history writes, owner access, installed clients, export and account deletion with convex-test.
