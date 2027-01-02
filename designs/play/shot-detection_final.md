# Slagen herkennen (final)

Design for [APP-1252](https://linear.app/appelent/issue/APP-1252). Settled by the owner on 23 December 2026 under the factory's Decisions rule: every choice here can change later without a data change, so none needed Eric. The boards are in [shot-detection_final.html](shot-detection_final.html), rendered in [shot-detection_final/](shot-detection_final/). The Play boards draw on the approved hole-view boards ([hole-view_final.md](hole-view_final.md)); only the offer, the dots and the tray title are new.

Three parts, all behind one setting that is off by default:

1. **Offer on Play** (P1–P5): after a stop, a glass card above the bottom bar asks "Slag vanaf hier?".
2. **Shots found while locked** (S1–S4): a sheet over Play, on unlock or when Play opens.
3. **Setting** (R1–R2): Profile → "Slagen herkennen", beta.

The detector itself (when a stop counts) is in the issue and is not repeated here.

## Decisions

| # | Decision | Why |
| --- | --- | --- |
| 1 | The offer uses the slot of the club tray and the next-tee offer, with the same `HudGlass` card. | Nothing covers the hole ([hole-view decision 2](hole-view_final.md#decisions)). The golfer already knows that slot as "the app asks something". |
| 2 | Three actions: **Niet nu**, **Andere club**, **Ja, {club}**. A tap on the yes button marks with that club; a long press on it opens the tray too. | The issue's long press is a hidden gesture; "Andere club" is its visible alternative ([mobile design](../../docs/standards/mobile-design.md)). "Ja, 7i" answers the question in the card. |
| 3 | The stop shows on the map as a shot dot with a dashed edge and "?", while the offer is up. | The golfer sees which spot they would mark. It is the shot dot's shape, not a new aiming marker, so the one-ring rule holds. |
| 4 | Priority in the slot: club tray, then next-tee offer, then shot offer. While the next-tee offer shows, no shot offer is made (it is dropped, not queued). | On the next tee, a stop belongs to the next hole, which the golfer has not moved to yet. |
| 5 | A thin yellow bar along the bottom of the card runs down over 20 s. With Reduce Motion it stays full and the card still goes after 20 s. With VoiceOver on, it does not time out; it goes at the next stop, on "Niet nu" or on a hole change. | A timeout must be adjustable for screen-reader users (WCAG 2.2.1). |
| 6 | Shots found while locked are confirmed on one sheet with ✓ / ✕ per shot and one Save. Save stores the confirmed shots oldest first. | `shots.mark` stamps the save time, and distances follow that order on a hole. Saving one row at a time would let the golfer confirm shot 2 before shot 1. |
| 7 | Save stays off until every row has ✓ or ✕. "Alles bevestigen" sets ✓ on all rows. | No shot is dropped by accident, and the common case is one tap plus Save. |
| 8 | Closing the sheet (✕ or swipe down) keeps the offers. They come back the next time Play opens or the phone unlocks in this round, and are deleted when the round ends. | Closing is never destructive, so it needs no confirmation. |
| 9 | Club names are the bag's own (`7i`, `PW`), not "7-ijzer". | The club tray, the leg labels and the club editor all use them. |
| 10 | The setting gets its own group right below "GPS bij vergrendeld scherm", each with its own footer. | Each footer explains its own switch. The two belong together because locked detection needs both. |

## Offer on Play

### Content

| Part | Rule |
| --- | --- |
| Question | `Slag vanaf hier?`; `Afslag vanaf hier?` when the stop is the first of the hole within 25 m of the round's tee marker. |
| Line under it | `{club} · {d} naar de green`, the distance from the stop to the green's middle. For the tee shot: `{club} · {d} naar het richtpunt`, the default ring (`defaultTarget`). Left out when there is no green. |
| Club | `suggestClub(learnedBag(bag, shots), d)` with the same distance as the line. No club (empty bag): the line shows only the distance and the button reads `Ja`. |
| Yes | Yellow pill, `course.target` on `course.onTarget`, like the next-tee offer's action. |
| Andere club | Outlined pill (the tray's club style). |
| Niet nu | Plain text button, `onHudMuted`. |
| Timer | 3 high, `course.target`, full width at the start, at the bottom edge inside the card. |

### Layout

- Same card as `PlayNextTeeOffer`: `HudGlass capsule={false}`, padding xs, left md, top sm, gap xs. Message above, actions right-aligned below.
- When the three actions do not fit on one line (large HUD text, iPhone SE, long Dutch club names), the yes pill takes its own full-width line and the other two go under it (P5).
- The reset button moves up as for the tray (`layout.trayBottom`).
- The stop dot: 18 round, `course.labelFill`, 1.5 dashed `course.shotLine` edge, "?" in `micro` 800 `course.distanceText`, at the stop position, `zIndex` above shots.

### Behaviour

| Event | Result |
| --- | --- |
| Tap yes | `shots.mark` at the **stop** position, then `shots.setClub` with the shown club. Haptic `saveConfirmed`. The card goes; aim runs from the stop (`onMarked(stop)`), as after a hand mark. |
| Long press yes, or Andere club | The card is replaced by the club tray titled `Club voor de slag vanaf hier`, the suggested club with a 2 yellow edge. A club marks the shot at the stop with that club; `Overslaan` marks it without a club. Leaving the tray in any other way (a hole change) marks nothing. |
| Niet nu | The card goes. That stop is not offered again. |
| 20 s pass | Same as Niet nu. |
| A new stop | It replaces the card and restarts the timer. |
| Hole change | The card goes. |
| Mark fails | Toast `play.markError` (existing); the card stays so the golfer can retry. |
| Mark shot by hand while the card is up | The card goes; the hand mark wins. |
| Offline | No offer: Play is display-only offline. |
| Simulated round | Never (issue). The design's simulator replay is a test seam. |

VoiceOver: when the card appears it is announced once: `Slag gevonden. Slag vanaf hier? 7i`. Reading order: question, line, Niet nu, Andere club, yes. The yes button has the hint `Dubbeltik en houd vast voor een andere club`.

## Shots found while locked

A native form sheet over Play (the score sheet's presentation), opened when Play is focused, the round has stored offers, and no other sheet is open. It also opens when the app comes back to the foreground on Play.

| Part | Rule |
| --- | --- |
| Toolbar | Left ✕ (close, keeps offers). Centre `Slagen gevonden`. Right ✓ Save, the prominent style, off until each row is chosen. |
| Lead | `title` variant: `{n} slagen gevonden op hole {h}`; `1 slag gevonden op hole {h}`; over more holes `op hole 4 en 5`, `op hole 4 tot 6`. |
| Text | `Gevonden terwijl je telefoon op slot was. Bevestig wat echt een slag was.` |
| Groups | One `InsetList` per hole, oldest first; the hole header only when there is more than one hole. |
| Row | Leading: shot number on the hole in an outlined 28 circle. Title: `Afslag` or `Slag vanaf {d}` (to the green). Under it: `{time} · {club} ▾`; the club opens a native menu with the bag's clubs and `Geen club`. Trailing: two 44 round buttons, ✓ and ✕. |
| Chosen | ✓ fills `accentFill` with `onAccent`. ✕ fills `textMuted` with `surface`, and the title is struck through and `textMuted`. Tapping a chosen button again clears it. |
| Below | `Alles bevestigen`, plain accent button. |

| State | Result |
| --- | --- |
| Save | Spinner in the ✓ button, ✕ and rows off. Marks the confirmed shots one by one, oldest first, each followed by its club. |
| All saved | The sheet closes. Offers are deleted. No toast: the shots show on the map. |
| One fails | The saved ones leave the list, the rest stays with its choices, toast `Slagen niet opgeslagen. Controleer je verbinding.` |
| Only ✕ | Save deletes the offers and closes; nothing is written. |
| Offline | The sheet does not open; it opens once Play is online again. |
| Round ended | Offers of that round are deleted, unseen. |

VoiceOver: each row reads as `Slag 2, slag vanaf 152 meter, 10:46, 7i`, with the actions `Bevestigen` and `Geen slag`, and the selected one marked as selected.

## Setting

| Part | Rule |
| --- | --- |
| Row | `InsetRow`, leading SF symbol `scope`, title `Slagen herkennen` with a `Beta` badge (`surface2` capsule, `caption` 600 `textMuted`), trailing `Switch`. |
| Default | Off, stored as a local preference like `backgroundLocation`. |
| Footer | The copy below. |
| Without "GPS bij vergrendeld scherm" | It still works in the foreground. No extra permission is ever asked. |

## Copy

| Key (suggested) | nl | en |
| --- | --- | --- |
| `play.shotOffer` | Slag vanaf hier? | Shot from here? |
| `play.teeShotOffer` | Afslag vanaf hier? | Tee shot from here? |
| `play.shotOfferToGreen` | {club} · {d} naar de green | {club} · {d} to the green |
| `play.shotOfferToTarget` | {club} · {d} naar het richtpunt | {club} · {d} to the target |
| `play.shotOfferYes` | Ja, {club} | Yes, {club} |
| `play.shotOfferYesNoClub` | Ja | Yes |
| `play.shotOfferOtherClub` | Andere club | Other club |
| `play.shotOfferAnnounce` | Slag gevonden. {question} {club} | Shot found. {question} {club} |
| `play.shotOfferHint` | Dubbeltik en houd vast voor een andere club | Double-tap and hold for another club |
| `play.shotOfferTray` | Club voor de slag vanaf hier | Club for the shot from here |
| `play.foundTitle` | Slagen gevonden | Shots found |
| `play.foundLead` | {n} slagen gevonden op hole {h} / 1 slag gevonden op hole {h} | {n} shots found on hole {h} / 1 shot found on hole {h} |
| `play.foundHoles` | hole {a} en {b} / hole {a} tot {b} | holes {a} and {b} / holes {a} to {b} |
| `play.foundBody` | Gevonden terwijl je telefoon op slot was. Bevestig wat echt een slag was. | Found while your phone was locked. Confirm the ones that were shots. |
| `play.foundTee` | Afslag | Tee shot |
| `play.foundFrom` | Slag vanaf {d} | Shot from {d} |
| `play.foundConfirm` | Bevestigen | Confirm |
| `play.foundDismiss` | Geen slag | Not a shot |
| `play.foundAll` | Alles bevestigen | Confirm all |
| `play.foundNoClub` | Geen club | No club |
| `play.foundError` | Slagen niet opgeslagen. Controleer je verbinding. | Shots not saved. Check your connection. |
| `profile.detectShots` | Slagen herkennen | Detect shots |
| `profile.beta` | Beta | Beta |
| `profile.detectShotsHint` | Stelt tijdens een ronde een slag voor als je stilstaat en daarna doorloopt. Met GPS bij vergrendeld scherm ook als je telefoon op slot is; die slagen bevestig je later. Beta: nog niet elke slag wordt herkend. | Suggests a shot during a round when you stand still and then walk on. With GPS while locked also when your phone is locked; you confirm those shots later. Beta: not every shot is found yet. |

## Component bindings

Paths under `apps/mobile/src/`.

- `features/play/round/play-shot-offer.tsx`: the card, built like `play-next-tee-offer.tsx`. Its yes `Pressable` takes `onLongPress`.
- `features/play/round/use-shot-offer.ts`: the foreground detector state on Play's position stream, the 20 s timer (paused under VoiceOver via `AccessibilityInfo.isScreenReaderEnabled`), and dismissals.
- `features/play/round/use-shot-marking.ts`: `onMarkShot` takes an optional position and club, so the offer marks at the stop without a second hook.
- `features/play/round/play-club-tray.tsx`: an optional `title` and `selected` club.
- `features/play/hole/hole-satellite-overlays.tsx` and `hole-schematic.tsx`: an optional `offer` position drawn as the dashed dot.
- `features/play/found/`: the sheet route content and the store of offers found while locked (local, per round, in `expo-sqlite/kv-store` like `last-known`; deleting it loses only unconfirmed offers).
- `features/location/background/background-location.ts`: hands each batch to the detector when the setting is on. It must stay cheap and must never throw into the task (the Live Activity depends on it).
- `features/profile/settings/profile-screen.tsx` and a `shot-detection-preference.ts` beside `background-location-preference.ts`, on `prefs/local-preference`.
- `packages/core/src/shot-detection.ts`: the pure detector and its tests.
- No schema change, no Convex API change, no new colour token, no new permission.

## Open runtime questions

1. Does iOS deliver background batches often enough at `distanceInterval: 5` to see a 12 s stop? A golfer standing still sends no updates at that filter, so a stop may show up as one late sample. The detector must work on gaps, not on a steady rate.
2. Does a long press on a `Pressable` inside `HudGlass` (Liquid Glass) fire reliably on iOS 26, and does it clash with the map's drag?
3. Can the sheet open over Play while the score sheet's route is also a form sheet? If not, the score sheet wins and the found sheet waits.

## Known limits

- Shots confirmed from the sheet are stamped when saved, so a shot marked by hand on the same hole after unlock, before the sheet was saved, sorts before them. The sheet opens at unlock to keep that rare. A detection-time argument on `shots.mark` would fix it; it is a Convex API change and out of scope.
- The sheet shows no map. The distance, time and club identify the shot.

## Verify

- Compare P1–P5 on the iOS simulator through the detector's replay seam on Welderen hole 1: default text and the largest HUD text, 390 × 844 and iPhone SE. Play is not themed, so one scheme.
- S1–S4 and R1–R2 in light and dark.
- VoiceOver: the announcement, no timeout, the long-press hint, the sheet's row reading and selected state.
- Reduce Motion: the timer bar stays full.
