---
type: runbook
description: Read when adding a course, correcting course data, or handling a user's course suggestion.
version: 2.2.0
---

# Course catalog

Courses are a fixed, reviewed dataset in the repo, not user-editable rows.

| What | Where | Edited by |
| --- | --- | --- |
| Par, stroke index, hole lengths, tees and ratings, sources | `convex/catalog/courses/<key>.json` | Hand, from the club's scorecard and rating table, with the club's consent |
| Hole geometry (greens, fairways, bunkers, water, tees, hole lines) | `convex/catalog/geometry/<osmRelationId>.json` | `pnpm courses:geometry` (OpenStreetMap via Overpass) |
| Course list and order | `convex/catalog/index.ts` | Hand |

`pnpm courses:sync` (`scripts/course-data/sync.mjs`) writes the catalog into
a deployment in two steps:

1. `convex import --table catalogGeometry --replace` loads every geometry file,
   one row per OSM relation and hole. No function module imports the files, so
   they stay out of the Convex functions bundle (APP-2063);
   `catalog.test.ts` fails when one does.
2. `courseCatalog:sync`, an action, syncs one course per transaction: the course
   row, its tees, its holes, and its geometry projected from `catalogGeometry`
   into `holeGeometry`, which Play reads. It writes only geometry rows whose
   value changed, and stores `holesMapped`, how many holes have a map Play can
   draw.

The sync matches rows by stable keys (course `catalogKey`, tee name, hole ref),
so the ids that rounds point at survive. The catalog always wins over database
edits. A tee the catalog drops is deleted, or retired (hidden from the course
and new rounds) while a round still uses it. A hole the catalog drops is always
retired, never deleted, so a round that played it keeps its par and stroke
index; the sync reads no rounds for it. This covers pre-catalog Welderen and
Oosterhoutse rows, whose par-3 loop holes `(1)`–`(9)` moved to their own catalog
courses.

When a course names an OSM relation that `catalogGeometry` has no rows for, the
sync fails for that course and leaves its map untouched: run the import, never
`courseCatalog:sync` alone after a geometry change.

It runs on every PR preview (`preview.yml`, the `Seed Convex preview` step, through
`seedPreview`), on production deploys (`deploy-web.yml`, `Sync course catalog`),
and by hand with `pnpm courses:sync` on the dev deployment. Other flags pass
to both convex commands, such as `--preview-name pr-<N>`. Nothing calls Overpass
at deploy time.

### Way back

A revert of APP-2063 restores the bundled geometry and the old mutation, and
keeps `catalogGeometry` and `courses.holesMapped` declared in the schema, with
`catalogGeometry`'s `shared` entry in `USER_DATA` (`convex/userData.ts`): rows
that hold them would otherwise fail validation on push. `holeGeometry` is
unchanged, so Play never notices. Dropping them is a later cleanup that first
empties them.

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
- **Course not listed?** (phone, end of the course picker, `courses.suggestMissing`)
  stores a `missing-course` suggestion with no `courseId`: the club's name, a
  location picked on a map, and optionally a scorecard photo. The photo is a
  `suggestionPhotos` row with its file in Convex file storage, uploaded to
  `POST /suggestions/photo` on the deployment's `.convex.site` host. Only its
  owner can download it; export embeds it, account deletion deletes it. A user
  keeps at most five open missing-course suggestions and five unattached
  photos; a daily cron deletes photos never attached after 24 hours.

## Handle a suggestion

1. In the Convex dashboard, open `courseSuggestions` with status `open`. For an
   attached copy, compare its `holes`/`tees` with the catalog course.
2. Check the claim against the club's current scorecard or rating table, for a
   club that has consented. Never apply a value you can't source.
3. Edit `convex/catalog/courses/<key>.json`, add the source to `sources`, open
   a PR. The preview syncs it; merging syncs production.
4. Set the suggestion's status to `applied` or `dismissed`.

For a `missing-course` suggestion (no `courseId`):

1. Look up the `leisure=golf_course` relation near `location`; `club` is the
   name the user typed. A photo's `photoId` points at `suggestionPhotos`; open
   its `storageId` under File storage in the dashboard.
2. The photo is the user's, not a source. Get the club's consent and follow
   Add a course; never copy values from the photo alone.
3. Close it with `pnpm exec convex run courseCatalog:resolveSuggestion
   '{"id":"<id>","status":"applied"}'` (or `dismissed`), not by editing the
   row: it also deletes the photo and its file.

## Add a course

1. Get the club's written consent (see Sources and terms) and add it to
   `sources`, such as `"Consent: <name>, <role>, email of YYYY-MM-DD"`.
2. Find the course's OSM relation id (the `leisure=golf_course` relation).
3. Write `convex/catalog/courses/<key>.json` from the scorecard: a stable
   `key` (never rename it later), every hole with `ref` set to its number on
   the card (`"1"` … `"18"`), and every tee with course and slope rating. A
   separately rated layout (a par-3 course) is its own catalog course on the
   same relation, and keeps its own refs when it reuses numbers (`"(1)"`).
   Rounds store refs: never change one once the course is in the catalog.
4. Add the course to `CATALOG` in `convex/catalog/index.ts` (import the JSON
   `with { type: "json" }`) and the geometry file to `GEOMETRY_FILES` in
   `convex/catalog/geometry.files.ts` (tests only; never import geometry from a
   function module). Run `pnpm courses:geometry`, commit the files.

A course OSM has not mapped yet leaves out `osmRelationId`, and its `notes` say
it has no map yet. It syncs with `holesMapped: 0`. When OSM maps it, add
`osmRelationId` and run `pnpm courses:geometry`: the geometry joins by the same
refs. When OSM's refs differ from the card's, map them in the override file
(`"refs": { "<osm ref>": "<card ref>" }`) instead of changing the course's refs.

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

`scripts/course-data/overrides/<osmRelationId>.json` holds corrections that
`pnpm courses:geometry` applies to OSM. Its optional `refs` first renames OSM
hole refs to the card's (`{ "A": "1" }`). Then per-hole corrections under
`holes`, keyed by card ref: `holeLine`, `teeBoxes`, `green`, `water`,
`bunkers` and `dropBunkers`. Trace them from PDOK aerial imagery (CC BY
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
