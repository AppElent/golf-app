---
type: runbook
description: Read when adding a course, correcting course data, or handling a user's course suggestion.
version: 2.1.0
---

# Course catalog

Courses are a fixed, reviewed dataset in the repo, not user-editable rows.

| What | Where | Edited by |
| --- | --- | --- |
| Par, stroke index, hole lengths, tees and ratings, sources | `convex/catalog/courses/<key>.json` | Hand, from the club's scorecard and rating table, with the club's consent |
| Hole geometry (greens, fairways, bunkers, water, tees, hole lines) | `convex/catalog/geometry/<osmRelationId>.json` | `pnpm courses:geometry` (OpenStreetMap via Overpass) |
| Course list and order | `convex/catalog/index.ts` | Hand |

`courseCatalog:sync` writes the catalog into a deployment. It matches rows by
stable keys (course `catalogKey`, tee name, hole ref), so the ids that rounds
point at survive. The catalog always wins over database edits. A tee or hole
the catalog drops is deleted, or retired (hidden from the course and new
rounds) while a round still uses it, so that round keeps its par and stroke
index. This covers pre-catalog Welderen and Oosterhoutse rows, whose par-3
loop holes `(1)`–`(9)` moved to their own catalog courses.

It runs from `seedPreview` on every PR preview, from `deploy-web.yml` on staging
and production, and by hand with `pnpm courses:sync` (add `--prod` for production). Nothing calls Overpass at deploy time.

## Sources and terms

Use only these sources ([evidence](../records/2026-12-23-course-data-sources.md)):

| Source | May we use it | Terms |
| --- | --- | --- |
| NGF course-rating tables in bulk (ngf.nl, golf.nl, the GOLF.NL app) | No | The NGF and GOLF.NL forbid copying without the NGF's written permission. Not granted. |
| A club's scorecard and rating table (public PDF, website) | Only with that club's consent | The card is the club's publication and this repository is public. |
| A club's written consent | Yes, per club | An email from the club allowing its course data in the app and in this public repository. |
| OpenStreetMap geometry | Yes | ODbL 1.0: attribution and share-alike, below. |
| PDOK Luchtfoto RGB (Open), for overrides | Yes | CC BY 4.0: credit "Beeldmateriaal Nederland / PDOK" in the override file. |

A course file lists its club's consent in `sources` (who sent it and when) next
to the scorecard URLs. Never add a course, or a value in a suggestion, whose
club has not consented. Third-party lists (course sites, apps, the WHS
database) are never a source.

The launch floor for APP-1245 is **consent-only**: at least 10 clubs, including
every beta tester's home club. It becomes 30 clubs only if the NGF grants bulk
permission in writing.

### OpenStreetMap (ODbL)

`convex/catalog/geometry/*.json` is a Derivative Database: OSM data normalised by
`normalizeCourse` and corrected by `scripts/course-data/overrides/`. The map on
Play is a Produced Work of it, so ODbL 4.4 and 4.6 apply:

- Show "© OpenStreetMap contributors" wherever its geometry is drawn (Play
  does) and in Profile → About, with a link to openstreetmap.org/copyright.
- The derived geometry stays under ODbL 1.0, never under the app's own terms.
  `convex/catalog/geometry/LICENSE.md` says so.
- Offer it free: this public repository holds the files and the method
  (`scripts/course-data/refresh-geometry.mjs`, the overrides). If the repository
  or the geometry moves out of public view (APP-1245's geometry storage), publish
  the derived geometry, or a file of all alterations, somewhere public first.
- Corrections traced from PDOK may join it; they are CC BY 4.0, which ODbL can
  carry with the credit kept.

## Users

- Catalog courses are read-only and visible to everyone.
- **Make my copy** (`courses.fork`) creates a private, editable copy, owned by
  one user and listed only for them. Deleting it is refused during an active
  round on it; with finished rounds on it, it is retired (hidden) instead.
- **Suggest a correction** (`courses.suggest`) stores a free-text note, with
  the user's copy attached when sent from one, in `courseSuggestions` with
  status `open`.

## Handle a suggestion

1. In the Convex dashboard, open `courseSuggestions` with status `open`. For an
   attached copy, compare its `holes`/`tees` with the catalog course.
2. Check the claim against the club's current scorecard or rating table, for a
   club that has consented. Never apply a value you can't source.
3. Edit `convex/catalog/courses/<key>.json`, add the source to `sources`, open
   a PR. The preview syncs it; merging syncs staging, then production.
4. Set the suggestion's status to `applied` or `dismissed`.

## Add a course

1. Get the club's written consent (see Sources and terms) and add it to
   `sources`, such as `"Consent: <name>, <role>, email of YYYY-MM-DD"`.
2. Find the course's OSM relation id (the `leisure=golf_course` relation).
3. Write `convex/catalog/courses/<key>.json` from the scorecard: a stable
   `key` (never rename it later), every hole with `ref` matching the OSM
   `golf=hole` ref, and every tee with course and slope rating. A separately
   rated layout (a par-3 course) is its own catalog course on the same
   relation.
4. Add the relation to `GEOMETRY` and the course to `CATALOG` in
   `convex/catalog/index.ts` (import the JSON `with { type: "json" }`), run
   `pnpm courses:geometry`, commit both files.

Overpass sheds load with 429/502/504; the script retries with backoff. If it
keeps failing, try again later; the committed geometry keeps working.

## Geometry from OpenStreetMap

`normalizeCourse` (`packages/core/src/osm.ts`) gives each hole the green its
line ends on: either end, within 60 m, one green per hole, closest pairs
first. A line drawn green-to-tee is flipped. A hole whose green polygon was
never mapped but whose line ends on a `golf=pin` node gets a 12 m circle
around the pin. A hole with neither uses its line's end as the green.

Tees, water and bunkers are assigned by where the feature lies along the hole, not by which vertex happens to be closest. Each tee box carries its colours (from `tee=` tags or overrides), and a round starts from the box of its tee's `marker` colour, falling back to the farthest known tee, then to the line's start. The card's length per colour lives on each hole as `lengths`.

## Corrections on top of OpenStreetMap

`scripts/course-data/overrides/<osmRelationId>.json` holds per-hole corrections
that `pnpm courses:geometry` applies after OSM: `holeLine`, `teeBoxes`, `green`,
`water`, `bunkers` and `dropBunkers`. Trace them from PDOK aerial imagery (CC BY
4.0), and state what you saw and what you inferred in the file. Corrected `teeBoxes`
also drop OSM tee rings more than 30 m from every box. `dropBunkers` removes the OSM
bunker within 5 m of each point: if OSM later moves it further, it comes back. Prefer fixing OSM itself when the
error is OSM's and you intend to contribute there.

```sh
# Draw a hole over the aerial; rings mark where each tee should be per the card.
node scripts/course-data/inspect-hole.mjs <osmRelationId> <ref> out.png [--tees]
# Compare each tee's route to the green with the card, per colour.
node scripts/course-data/check-lengths.mjs
```

`--raw <dir>` on `refresh-geometry.mjs` caches the Overpass answer while iterating.

`convex/catalog/catalog.test.ts` fails when a tee colour's route is further from
the card than max(12 m, 5%), so a wrong tee cannot be merged by accident.

## Try a course without playing it

In the phone app, Profile → Course simulator starts a simulated round: you set where you stand and
play the holes. It is one server row per user, kept out of history, statistics and
handicap, and deleted when finished.
