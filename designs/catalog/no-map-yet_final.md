---
type: design
description: Read when building the "Nog geen kaart" (No map yet) tag in the course picker and on Play (APP-2066).
issue: APP-2060
approved: 2026-12-23
---

# "Nog geen kaart" · final

Visual reference: [no-map-yet_final.html](no-map-yet_final.html) (screenshots
in [`screens/`](screens/), `no-map-yet_*.png`). Data:
`courses.holesMapped` ([datamodel.md § 1](datamodel.md#1-geometry-storage)).

## Rule

A **catalog** course (no `ownerId`) with `holesMapped === 0` has no map yet.
`holesMapped` counts holes whose geometry gives `holeAnchors` (a green polygon,
or a hole line whose end stands in for the green): the same test Play uses to
draw a hole, so a hole Play can draw never counts as unmapped. `holesMapped`
absent (a deployment before APP-2063) means unknown: no tag. A course with at
least one drawable hole has a map; holes without one keep the existing per-hole
"No map for this hole". An intentionally unmapped catalog course (no
`osmRelationId`) has `holesMapped: 0`. Scorecard courses keep their own
"Mijn baan · Geen kaart" and "Baan zonder kaart", unchanged.

The rule lives in `@fairway/core` as `hasNoMapYet(course)`, used by the picker
and Play.

## States

| Where | State | What shows |
| --- | --- | --- |
| Picker | No map yet | Second line starts with "Nog geen kaart", then the city: `Nog geen kaart · Velsen-Zuid`. Distance stays as the value (a1, a2). |
| Picker | No map yet and home course | `Thuisbaan · Nog geen kaart · Velsen-Zuid`. |
| Picker | Large text | The second line wraps (a3). |
| Play | No map yet | The existing `PlayNoMap` empty state for the whole course, with the no-map-yet copy; scoring as usual; no OSM credit, since no OSM data is drawn (b1). Same in light and dark (course palette). |
| Play | One hole without a map on a mapped course | Unchanged (b2). |
| Play | Hole with a map | Unchanged (b3). |

Round setup needs no tag of its own: the picker already said it, and Play says
it again on the first hole.

## Copy

| Key | Nederlands | English |
| --- | --- | --- |
| `courses.noMapYet` | Nog geen kaart | No map yet |
| `play.noMapYet` | Nog geen kaart | No map yet |
| `play.noMapYetHint` | Deze baan staat nog niet op de kaart. Score en handicap tellen gewoon mee; afstanden tot de green zijn er nog niet. | This course isn't on the map yet. Score and handicap count as usual; there are no distances to the green yet. |

## Bindings

- Picker: `course-picker-screen.tsx`, the `secondary` array of the "others"
  rows gains `hasNoMapYet(course) ? t.courses.noMapYet : null` after the home
  label. `courses.list` returns `holesMapped`.
- Play: `PlayNoMap` gets a `variant: "hole" | "scorecard" | "noMapYet"` in place
  of the `scorecard` boolean; the round screen picks `noMapYet` from the
  round's course.
- Tests: `course-picker-model.test.ts` (or a core test) for `hasNoMapYet`:
  catalog with 0, catalog with 1+, catalog without the field, user course; and in core, a line-only hole counts as mapped.
