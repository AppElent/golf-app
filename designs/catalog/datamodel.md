---
type: design
description: Read before building APP-2063 (geometry storage), APP-2066 (import batch 1) or APP-2064 ("Course not listed?"): the catalog data model they build on.
issue: APP-2060
date: 2026-12-23
---

# Catalog data model (APP-2060)

Step 2 of [APP-1245](https://linear.app/appelent/issue/APP-1245). Three
decisions, each with the recommendation the builds follow, the options weighed,
and the migration path for existing rows. Schema changes follow the
[Convex standard](../../docs/standards/convex.md#migrations): widen, backfill,
switch readers, narrow later.

Neither decision needed Eric under RUNBOOK § Decisions: each has one clearly
better option, and each is cheap to reverse, because the geometry and the ratings
both come back from files in this repository.

## 1. Geometry storage

### Today

`convex/catalog/index.ts` imports `geometry/<osmRelationId>.json` (424 KB for
2 relations), so the geometry ships in the functions bundle that every push
uploads, and `courseCatalog.ts` parses it whenever it loads. At 30+ clubs this is
~6 MB or more per push, growing ~200 KB per club. `courseCatalog:sync` copies it
into `holeGeometry`, one row per course and hole, which Play, the hole list and
`courses.get` read.

### Decision: a `catalogGeometry` source table, filled by `convex import`

1. **The files stay where they are.** `convex/catalog/geometry/*.json` remains the
   reviewed, committed source, written by `pnpm courses:geometry`. This keeps the
   ODbL 4.6 offer (the public repository holds the derived database and the
   method) and the Convex standard's "committed `convex/` catalog". Only the
   `import` statements go: a JSON file no module imports is not bundled.
   `catalog.test.ts` reads the files from disk, and a new test fails when any
   module under `convex/` imports `catalog/geometry/`.
2. **New table `catalogGeometry`**, one row per OSM relation and hole:

   ```ts
   catalogGeometry: defineTable({
     osmRelationId: v.number(),
     // CatalogHoleGeometry, as in the file: ref, holeNumber, holeLine,
     // fairways, greens, bunkers, tees, water, teeBoxes.
     ...holeGeometryFields,
     // sha256 of the relation's file, the same on every row of the relation.
     sourceSha: v.string(),
   }).index("by_relation", ["osmRelationId"]),
   ```

   One row per hole keeps each document far below Convex's 1 MiB limit
   (the largest hole today is ~25 KB). `USER_DATA` treats it as `shared`.
3. **`pnpm courses:sync` becomes a script** (`scripts/course-data/sync.mjs`):
   it writes every geometry file into one JSON Lines file, runs
   `convex import --table catalogGeometry --replace --yes <file>` against the
   same deployment, then runs `courseCatalog:sync`. `--replace` is safe: nothing
   references `catalogGeometry` ids, and Play never reads it.
   - `deploy-web.yml` (staging, production) calls the script where it now runs
     `convex run courseCatalog:sync`.
   - `preview.yml` deploys with `--preview-create` without `--preview-run`, then
     runs the script with `--preview-name`, which imports and then runs
     `seedPreview:seedPreview`.
   - No network call beyond the deployment itself: the data comes from the
     checked-out commit, as now.
4. **`courseCatalog:sync` reads `catalogGeometry`** by `osmRelationId` instead
   of the bundled `GEOMETRY` map, keeps `geometryFor`'s filter to the course's
   hole refs, and writes `holeGeometry` as today. To stay inside one mutation's
   read and write limits at 50+ courses, `sync` becomes an internal action that
   runs one `syncCourse` mutation per catalog entry. A course whose
   `catalogGeometry.sourceSha` equals the `geometrySha` it stored on its
   `courses` row skips the geometry rewrite (new optional field
   `geometrySha: v.optional(v.string())`).
5. **Map coverage.** `syncCourse` also stores
   `greensMapped: v.optional(v.number())` on the course: how many of its holes
   have at least one green polygon (a `golf=pin` circle counts; a line's end
   does not). The picker and Play read it for the "Nog geen kaart" tag (see
   [no-map-yet_final.md](no-map-yet_final.md)). Absent means unknown (an older
   deployment) and shows no tag.

The curated course files (`courses/<key>.json`, ~4 KB each) stay imported: 100
clubs are ~400 KB, and keeping them bundled keeps `CATALOG` typed and the sync's
course and tee logic unchanged.

### Existing rows

- `holeGeometry` rows stay. They are the read model, matched by `ref`; the first
  sync after the change rewrites them from the same data, so their content and
  every reader stay the same. User copies (`fork`) keep their own rows, which
  the sync never touches.
- Rounds point at course, tee and hole ids and hold hole refs, never geometry
  ids, so nothing a round points at moves. `upsertCourse`, `syncTees` and
  `syncHoles` keep their stable-key matching.
- Legacy adoption (a pre-catalog course row taking the first catalog key on its
  relation) ran on every existing deployment already. In the per-course action
  it still runs, in `CATALOG` order, inside `syncCourse`; the action passes the
  relations already adopted.

### Way back

Restore the two `import` lines and the old `sync`; `holeGeometry` is unchanged,
so Play never notices. `catalogGeometry` can then be dropped.

### Rejected

| Option | Why not |
| --- | --- |
| File storage read by `courseCatalog:sync` | Needs an upload step anyway (upload URL, POST, register the storage id), a sync that becomes an action reading blobs, and cleanup of replaced files. `convex import` is one documented CLI command with the same result. |
| Fetch the files from GitHub at sync time | A network call from a seed (the standard forbids it), and previews of unpushed commits would read the wrong data. |
| Keep it bundled | The bundle grows ~200 KB per club, every push uploads it, and the sync parses all of it at once. APP-2063 measures the bundle before and after. |
| Key `holeGeometry` by relation instead of course | Saves the duplicate rows of courses sharing a relation (Oosterhoutse 18 and par 3), but changes every reader and the fork. Not worth it for this step. |

## 2. Gendered ratings

### Today

The data is already one tee row per marker and gender. All 4 catalog courses
carry men's and women's rows (`"Geel · heren"`, `"Rood · dames"`, …) with their
own CR and slope, and the web scorecard form (APP-1251) writes the same shape
with `teeRowName(marker, gender)`. The gender lives only in the name's suffix;
`teeRowGender(name)` parses it back. (APP-1245's triage note "no men/women split"
predates this.)

### Decision: keep one row per gender, add an explicit `gender` field

```ts
tees: defineTable({
  // …unchanged…
  gender: v.optional(v.union(v.literal("men"), v.literal("women"))),
})
```

- **Catalog files** gain `"gender": "men" | "women"` on every tee.
  `catalog.test.ts` fails when a course has no rated tee for men, or none for
  women, unless its `notes` say why (a club rated for one only). It also checks
  that each name ends in its gender's suffix, so a name and its field never
  disagree.
- **Names stay the sync key and never change**, so the tee ids rounds point at
  survive every sync.
- **Rounds and handicap maths do not change.** A round stores `teeId`; the
  course handicap, playing handicap and score differential read that row's
  `courseRating` and `slopeRating` (`@fairway/core/handicap`). Each player's
  tee is the round's tee, as today.
- **Readers** use `tee.gender ?? teeRowGender(tee.name)` until the backfill has
  run on production, then `tee.gender` alone (`teesFromRows`, round setup's tee
  list).

### Migration

1. Widen: add the optional field. `courseCatalog:sync` and the scorecard save
   write it.
2. Backfill: a `@convex-dev/migrations` migration sets `gender` from
   `teeRowGender(name)` on every tee row without one (user copies and scorecard
   courses; the sync covers the catalog). Rows whose name has no suffix (a tee a
   user added to a copy) stay without a gender, which readers treat as
   "not stated", as today.
3. Switch readers, then narrow later only if every row has one. Optional is
   fine for the user-added rows, so narrowing may never happen.

### Rejected

| Option | Why not |
| --- | --- |
| One tee row per marker with `men` and `women` ratings | A round would need the player's gender to pick a rating, so every round, the MCP tools and the round setup would change, and every existing round's `teeId` that points at a "· dames" row would need remapping to the merged row: a data migration a revert cannot undo. The current shape already works. |

## 3. Course suggestions without a course

### Today

`courseSuggestions.courseId` is required: a `correction` names a catalog course,
a `new-course` names the user's scorecard course. "Course not listed?" needs a
suggestion for a club that has no row at all.

### Decision: a third kind, `missing-course`, with optional `courseId`

```ts
courseSuggestions: defineTable({
  courseId: v.optional(v.id("courses")),   // absent only for missing-course
  kind: v.optional(v.union(
    v.literal("correction"), v.literal("new-course"), v.literal("missing-course"),
  )),
  userId: v.string(),
  message: v.string(),
  forkId: v.optional(v.id("courses")),
  // missing-course only:
  club: v.optional(v.string()),        // trimmed, 1–80 characters (MAX_COURSE_TEXT)
  location: v.optional(latLng),        // the pin the user placed on the map
  photoId: v.optional(v.id("_storage")),
  status: …unchanged…,
  createdAt: v.number(),
})
  .index("by_user", ["userId"])
  .index("by_photo", ["photoId"]),
```

- **"OSM area" is a pin**, not a polygon. The user moves the map under a fixed
  pin onto the club; the maintainer finds the `leisure=golf_course` relation
  around it. Picking an OSM polygon on the phone would need live Overpass calls,
  which APP-1245 rules out.
- **`courses.suggestMissing({ club, location, photoId? })`**, signed in only:
  validates the club text and the coordinates (inside the Netherlands' bounding
  box, as the catalog is Dutch only), checks the photo with
  `ctx.db.system.get(photoId)` (exists, `image/*`, at most 10 MB, not attached to
  another suggestion), refuses more than 5 open `missing-course` suggestions per
  user, and writes `message` as `Missing course: <club> (<lat>, <lng>)` so the
  dashboard list reads on its own. Errors are `ConvexError` codes.
- **`courses.suggestionUploadUrl()`**, signed in only, returns
  `ctx.storage.generateUploadUrl()`. The phone uploads the photo first (JPEG,
  long edge at most 2048 px), then calls `suggestMissing` with the storage id.

### Photo lifecycle

| Event | Photo |
| --- | --- |
| Sent with the suggestion | Kept while the suggestion is `open`. Only maintainers see it, in the Convex dashboard. |
| Maintainer handles it | `courseCatalog:resolveSuggestion({ id, status })` (internal) sets `applied` or `dismissed` and deletes the photo. The runbook's "Handle a suggestion" names it instead of editing the status by hand. |
| Upload never attached (send failed, user left) | A daily cron deletes `_storage` files older than 24 hours that no suggestion's `photoId` names (`by_photo`). It also deletes photos of suggestions that left `open` by a dashboard edit. |
| Account deleted | `purgeUserData` deletes each suggestion's photo with its row. |
| Data export | The suggestion row is exported with `club`, `location`, `status`, `createdAt`, and `photo`: a URL from `ctx.storage.getUrl`, which works until the suggestion is handled or the account deleted. The storage id itself is internal and left out. |

`USER_DATA` gains a `files?: (doc) => (Id<"_storage"> | undefined)[]` hook on
`Owned` tables: the purge deletes those files before the row, and the export
writes their URLs. `courseSuggestions` is its first user; `references` returns
`{ courses: [s.courseId] }` with `courseId` possibly absent, which `CatalogIds`
already allows.

### Existing rows

None change: every existing suggestion has a `courseId` and a `correction` or
`new-course` kind (or none). Widening the field is the whole schema step; readers
that assume `courseId` (`openNewCourseSuggestion`, the export's catalog names)
check `kind` first.

### Store and native impact (for APP-2064)

The photo needs `expo-image-picker` (new native dependency) and the camera and
photo-library usage strings in `app.config.ts`, so it ships in a native build,
not an OTA update. The App Store privacy answers gain "Photos or Videos: user
content, not linked to tracking". The map uses `react-native-maps`, already
installed.

## Who builds what

| Issue | Builds |
| --- | --- |
| [APP-2063](https://linear.app/appelent/issue/APP-2063) | § 1: `catalogGeometry`, the sync script and workflows, the per-course action, `geometrySha`, `greensMapped`, the no-import test, bundle size before and after. |
| [APP-2066](https://linear.app/appelent/issue/APP-2066) | § 2: `tees.gender`, catalog files and test, the backfill; the "Nog geen kaart" tag from [no-map-yet_final.md](no-map-yet_final.md). |
| [APP-2064](https://linear.app/appelent/issue/APP-2064) | § 3: `missing-course`, upload URL, `suggestMissing`, photo lifecycle, registry `files`, the flow from [course-not-listed_final.md](course-not-listed_final.md), runbook update. |
