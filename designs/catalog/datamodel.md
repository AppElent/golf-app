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

None of the three needed Eric under RUNBOOK § Decisions: each has one clearly
better option, and each is cheap to reverse, because the geometry and the
ratings come back from files in this repository and the suggestion fields are
additive. An independent review (GPT-6.2 Sol, PR #342) found ten gaps in the
first draft; this version answers all of them.

## 1. Geometry storage

### Today

`convex/catalog/index.ts` imports `geometry/<osmRelationId>.json` (424 KB for
2 relations), so the geometry ships in the functions bundle that every push
uploads, and `courseCatalog.ts` parses it whenever it loads. At 30+ clubs this is
~6 MB or more per push, growing ~200 KB per club. `courseCatalog:sync` copies it
into `holeGeometry`, one row per course and hole, which Play, the hole list and
`courses.get` read. The sync runs in one mutation for the whole catalog.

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
   }).index("by_relation", ["osmRelationId"]),
   ```

   One row per hole keeps each document far below Convex's 1 MiB limit (the
   largest hole today is ~25 KB). `USER_DATA` treats it as `shared`.
3. **`pnpm courses:sync` becomes a script** (`scripts/course-data/sync.mjs`):
   it writes every geometry file into one JSON Lines file, runs
   `convex import --table catalogGeometry --replace --yes <file>` against the
   target deployment, then runs the sync. `--replace` is safe: nothing references
   `catalogGeometry` ids, and Play never reads it. No network call beyond the
   deployment itself: the data comes from the checked-out commit, as now.
   - **Production** (`deploy-web.yml`, the `Sync course catalog` step, which runs
     only for `production`): the script replaces `convex run courseCatalog:sync`.
     Staging deploys only a Worker against the production backend and has no
     sync and no Convex key, so it does not change.
   - **Previews** (`preview.yml`): `convex deploy --preview-create pr-<N>
     --cmd …` without `--preview-run`, then the script with
     `--preview-name pr-<N>` (import, then `convex run seedPreview:seedPreview
     --preview-name pr-<N>`), then the Worker deploy as now.
   - `seedPreview` calls the new action with `ctx.runAction`, since `sync`
     stops being a mutation.
4. **The sync becomes an internal action** that runs one `syncCourse` mutation
   per catalog entry, so the work per transaction is one course, not the
   catalog. `syncCourse` reads `catalogGeometry` by `osmRelationId`, projects it
   to the course's holes exactly as `geometryFor` does today (filter by the
   course's refs, `holeNumber` from the card), and compares each projected row
   with the stored `holeGeometry` row by value. It writes only rows that differ
   and deletes rows the projection no longer has. No hash or marker is stored, so
   a card-only change (a renumbered hole) rewrites exactly the rows it changes.
   - **Missing import is an error, not an empty map.** When a course names an
     `osmRelationId` and `catalogGeometry` has no rows for it, `syncCourse`
     throws and leaves that course's `holeGeometry` untouched. The script fails,
     so the deploy step shows it.
   - **Bounded hole retirement.** `syncHoles` today reads every round on the
     course whenever a hole ref is not in the card, including holes that are
     already retired (Welderen's `(1)`–`(9)`), so a busy course would grow
     towards the transaction read limit on every deploy. `syncCourse` leaves
     already-retired holes alone and retires a newly dropped hole without
     reading rounds (retiring is safe whether or not a round used it). Deleting
     retired holes no round uses becomes a separate bounded job, if ever needed.
     Tees keep `retireOrDeleteTee`, which reads only by the tee's own index.
5. **Map coverage.** `syncCourse` stores `holesMapped: v.optional(v.number())`
   on the course: how many of its holes have usable geometry, meaning
   `holeAnchors(geo)` from `@fairway/core/hole-view` returns anchors (a green
   polygon, or a hole line whose end stands in for the green). That is the same
   test Play uses to draw a hole, so the tag and Play never disagree. Absent
   means unknown (an older deployment) and shows no tag. See
   [no-map-yet_final.md](no-map-yet_final.md).

The curated course files (`courses/<key>.json`, ~4 KB each) stay imported: 100
clubs are ~400 KB, and keeping them bundled keeps `CATALOG` typed and the sync's
course and tee logic unchanged.

### Catalog courses without a map (yet)

Import batch 1 adds clubs whose OSM data may have no holes at all. Today a
catalog course must name an `osmRelationId` and `catalog.test.ts` requires
geometry for every hole. Those rules change so a course can be added before it
is mapped and pick up its map later without breaking a round played before:

- **Hole refs are the card's hole numbers.** A catalog hole's `ref` is its number
  on the card as a string (`"1"` … `"18"`), the `golf=hole` ref convention OSM
  uses. A separately rated loop that reuses numbers keeps its own refs as today
  (`"(1)"`). Rounds store refs, so a ref never changes once a course is in the
  catalog: the runbook's "never rename `key`" rule extends to hole refs.
- **`osmRelationId` becomes optional** in `CatalogCourse`. A course without one
  is intentionally unmapped: `syncCourse` writes no geometry and
  `holesMapped: 0`. Its file's `notes` say so.
- **When OSM maps it later**, the course gains `osmRelationId`; geometry joins by
  the same refs. If OSM's refs differ from the card, the override file maps them
  (`refs: { "<osm ref>": "<card ref>" }` in
  `scripts/course-data/overrides/<id>.json`), so the generated geometry already
  carries the card's refs and the course file never changes its refs.
- **Tests:** a course with `osmRelationId` keeps today's geometry test; one
  without has no geometry and a `notes` entry. A Convex test starts a round on an
  unmapped course, adds the relation and its geometry, syncs, and finds the
  round's holes in `holeGeometry` by its stored refs.

### Existing rows

- `holeGeometry` rows stay. They are the read model, matched by `ref`; the first
  sync after the change finds them equal to the projection and writes nothing.
  User copies (`fork`) keep their own rows, which the sync never touches.
- Rounds point at course, tee and hole ids and hold hole refs, never geometry
  ids, so nothing a round points at moves. `upsertCourse` and `syncTees` keep
  their stable-key matching. The 4 existing courses keep their refs (`"1"`–`"18"`
  and the par-3 loops' `"(1)"`–`"(9)"`).
- Legacy adoption (a pre-catalog course row taking the first catalog key on its
  relation) ran on every existing deployment already. The action still runs it,
  in `CATALOG` order, passing the relations already adopted to each
  `syncCourse`.

### Way back

A revert of the build PR restores the two `import` lines and the old `sync` but
**keeps the widened schema**: `catalogGeometry` and `courses.holesMapped` stay
declared (optional, unread), because rows that hold them would otherwise fail
schema validation on push. `holeGeometry` is unchanged, so Play never notices.
Going forward again needs nothing special: the value comparison ignores
whatever a reverted sync wrote. Dropping the table and the field is a later
cleanup that first empties them.

### Rejected

| Option | Why not |
| --- | --- |
| File storage read by the sync | Needs an upload step anyway (upload URL, POST, register the storage id), a sync that reads blobs in an action, and cleanup of replaced files. `convex import` is one documented CLI command with the same result. |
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

- **Every write path sets it.** `courseCatalog`'s tee sync from the catalog
  file, the scorecard save (`teeRowName` already knows the gender), and
  `courses.upsertTee`, which derives it server-side from the name it receives
  (`teeRowGender(name)`), and clears it when a rename drops the suffix. Its
  arguments and the tee id stay the same, so installed phones and the web keep
  working.
- **Catalog files** gain `"gender": "men" | "women"` on every tee.
  `catalog.test.ts` fails when a course has no rated tee for men, or none for
  women, unless its `notes` say why (a club rated for one only), and when a
  name's suffix disagrees with its `gender`.
- **Names stay the sync key and never change**, so the tee ids rounds point at
  survive every sync.
- **Rounds and handicap maths do not change.** A round stores `teeId`; the
  course handicap, playing handicap and score differential read that row's
  `courseRating` and `slopeRating` (`@fairway/core/handicap`). Each player's
  tee is the round's tee, as today.
- **Readers** use one helper, `teeGender(tee)` in `@fairway/core/scorecard`:
  `tee.gender ?? teeRowGender(tee.name)`. `teesFromRows` and round setup's tee
  list call it.

### Migration

1. Widen: add the optional field; all three write paths above set it in the same
   PR.
2. **No backfill.** Older rows (user copies, scorecard courses saved before the
   change) keep working through the helper's name fallback, and no reader ever
   requires the field, so nothing narrows. This avoids adding the migrations
   component, which this repository does not have yet (no `convex/migrations.ts`,
   no migration step in the production or dev jobs). If a later change wants
   `gender` required, that change adds the runner and the backfill.

### Rejected

| Option | Why not |
| --- | --- |
| One tee row per marker with `men` and `women` ratings | A round would need the player's gender to pick a rating, so every round, the MCP tools and the round setup would change, and every existing round's `teeId` that points at a "· dames" row would need remapping to the merged row: a data migration a revert cannot undo. The current shape already works. |

## 3. Course suggestions without a course

### Today

`courseSuggestions.courseId` is required: a `correction` names a catalog course,
a `new-course` names the user's scorecard course. "Course not listed?" needs a
suggestion for a club that has no row at all. Nothing in the app uses Convex file
storage yet.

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
  club: v.optional(v.string()),            // trimmed, 1–80 characters (MAX_COURSE_TEXT)
  location: v.optional(latLng),            // the pin the user placed on the map
  photoId: v.optional(v.id("suggestionPhotos")),
  submissionKey: v.optional(v.string()),   // client UUID per draft, for retries
  status: …unchanged…,
  createdAt: v.number(),
})
  .index("by_user", ["userId"])
  .index("by_user_and_key", ["userId", "submissionKey"]),

// A photo a signed-in user uploaded for a suggestion. Owned by that user.
suggestionPhotos: defineTable({
  userId: v.string(),
  storageId: v.id("_storage"),
  contentType: v.string(),
  size: v.number(),
  uploadKey: v.string(),                    // client UUID per picked photo, for retries
  suggestionId: v.optional(v.id("courseSuggestions")), // set when attached
  createdAt: v.number(),
})
  .index("by_user_and_key", ["userId", "uploadKey"])
  .index("by_created", ["createdAt"]),
```

- **"OSM area" is a pin**, not a polygon. The user moves the map under a fixed
  pin onto the club; the maintainer finds the `leisure=golf_course` relation
  around it. Picking an OSM polygon on the phone would need live Overpass calls,
  which APP-1245 rules out.

### Photo upload: owned from the first byte

`generateUploadUrl` would not do: the URL is not bound to the caller, Convex
file metadata records no uploader, and nothing limits the size before the bytes
are stored. Instead:

- **HTTP action `POST /suggestions/photo?key=<uploadKey>`** (`convex/http.ts`).
  It requires the Clerk token in `Authorization` (`ctx.auth.getUserIdentity()`),
  refuses a `Content-Length` above 3 MB, then reads the body as a stream and
  stops with 413 once it passes 3 MB (the declared length is not trusted). It
  checks the first bytes are JPEG or PNG, then hands the bytes to one internal
  mutation, `suggestionPhotos.store({ userId, uploadKey, bytes, contentType })`,
  which in a single transaction:
  1. returns the existing id when this user already stored a photo under this
     `uploadKey` (a retry after a lost response never stores twice or spends
     quota);
  2. refuses a user with 5 or more unattached photos;
  3. stores the bytes with `ctx.storage.store` and inserts the
     `suggestionPhotos` row.

  Storing in a mutation is transactional: if anything throws, the file is not
  kept, so no stored file can exist without its owner row
  ([Convex: storing files in mutations](https://docs.convex.dev/file-storage/store-files#storing-files-in-mutations)).
  3 MB stays far inside a mutation's argument and file-write limits. The phone
  resizes first (JPEG, long edge 2048 px, quality 0.7, typically under 1.5 MB)
  and makes one `uploadKey` per picked photo.
- **`courses.suggestMissing({ club, location, photoId?, submissionKey })`**,
  signed in only:
  - With the same `submissionKey` as an earlier suggestion of this user, returns
    that suggestion's id and changes nothing, so a retry after a lost response
    never duplicates or spends quota.
  - Validates the club text and the coordinates (inside the Netherlands'
    bounding box; the catalog is Dutch only).
  - Accepts `photoId` only when that row's `userId` is the caller and it is not
    attached; sets its `suggestionId`.
  - Refuses more than 5 open `missing-course` suggestions per user.
  - Writes `message` as `Missing course: <club> (<lat>, <lng>)` so the dashboard
    list reads on its own.
  - Errors are `ConvexError` codes.

### Photo lifecycle

| Event | Photo |
| --- | --- |
| Sent with the suggestion | Kept while the suggestion is `open`. Only maintainers see it, in the Convex dashboard (File storage, by the row's `storageId`). |
| Maintainer handles it | `courseCatalog:resolveSuggestion({ id, status })` (internal) sets `applied` or `dismissed`, deletes the file and the `suggestionPhotos` row. The runbook's "Handle a suggestion" names it instead of editing the status by hand. |
| Upload never attached (send failed, user left) | A daily cron deletes `suggestionPhotos` rows without `suggestionId` older than 24 hours, and their files (`by_created`, bounded batches). It also deletes photos whose suggestion left `open` by a dashboard edit. It only ever touches files a `suggestionPhotos` row names, never other storage. |
| Account deleted | `suggestionPhotos` is an owned table (`by_user`): `purgeUserData` deletes every row and its file, attached or not, before the suggestions. |
| Data export | The suggestion row is exported with `club`, `location`, `status` and `createdAt`; `photoId` and `submissionKey` are left out. `suggestionPhotos` rows are exported as `contentType`, `size`, `createdAt` and a `download` path; `storageId`, `uploadKey` and `suggestionId` are left out (an explicit projection, not the row as stored). The photo itself comes from an owner-only HTTP action, `GET /suggestions/photo/<suggestionPhotoId>` with the Clerk token, which every export client fetches for each row and saves next to the JSON: the phone's export, the Fairway web export (`src/components/DataExportSection.tsx`) and the central account portal. No `getUrl` link, which anyone holding it could open. A handled suggestion has no photo left to export. |

`USER_DATA` gains a `files?: (doc) => (Id<"_storage"> | undefined)[]` hook on
`Owned` tables: the purge deletes those files before the row.
`suggestionPhotos` is its first user, exported as described above, and joins
`COUNT_KEYS` in `convex/accountPortal.ts` as `suggestionPhotos` (the portal's
count contract; `functions.test.ts` checks the sets match). `courseSuggestions`'
`references` returns `{ courses: [s.courseId] }` with `courseId` possibly
absent, which `CatalogIds` already allows.

### Existing rows

None change: every existing suggestion has a `courseId` and a `correction` or
`new-course` kind (or none). Widening the field and adding the table is the whole
schema step; readers that assume `courseId` (`openNewCourseSuggestion`, the
export's catalog names) check `kind` first.

### Way back

Once a `missing-course` row or a `suggestionPhotos` row exists, the old schema
rejects it. A rollback therefore keeps the widened schema, the photo download,
and the photo's account deletion and export, and only hides the "Suggest your
club" row and makes `suggestMissing` and the upload refuse new submissions.
Existing suggestions stay handleable with `resolveSuggestion`.

### Store and native impact (for APP-2064)

The photo needs `expo-image-picker` and `expo-image-manipulator` for the resize (new native dependencies) and the camera and
photo-library usage strings in `app.config.ts`, so it ships in a native build,
not an OTA update. The App Store privacy answers gain "Photos or Videos: user
content, not linked to tracking". The map uses `react-native-maps`, already
installed.

## Who builds what

| Issue | Builds |
| --- | --- |
| [APP-2063](https://linear.app/appelent/issue/APP-2063) | § 1: `catalogGeometry`, the sync script and both workflows, the per-course action with value comparison, missing-import error, bounded hole retirement, `holesMapped`, optional `osmRelationId` with card refs and the ref override, the no-import and map-later tests, bundle size before and after. |
| [APP-2066](https://linear.app/appelent/issue/APP-2066) | § 2: `tees.gender` on all three write paths, `teeGender`, catalog files and test; the "Nog geen kaart" tag from [no-map-yet_final.md](no-map-yet_final.md). |
| [APP-2064](https://linear.app/appelent/issue/APP-2064) | § 3: `missing-course`, `suggestionPhotos`, the upload (transactional store, upload key) and download HTTP actions, `suggestMissing` with its retry key, export in all three clients, portal count, photo lifecycle and cron, registry `files`, the flow from [course-not-listed_final.md](course-not-listed_final.md), runbook update. |
