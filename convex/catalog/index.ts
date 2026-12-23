/**
 * The course catalog: the fixed, reviewed course dataset every user plays.
 *
 * Curated facts (par, stroke index, lengths, tees and their ratings) live in
 * `courses/<key>.json`, each with its sources. Hole geometry is generated from
 * OpenStreetMap plus reviewed corrections into `geometry/<osmRelationId>.json` by
 * `scripts/course-data/refresh-geometry.mjs`. No function module imports those
 * files, so they stay out of the functions bundle: `pnpm courses:sync`
 * (`scripts/course-data/sync.mjs`) loads them into the `catalogGeometry` table
 * and runs `courseCatalog:sync`, which writes the courses and projects the
 * geometry into `holeGeometry`. The catalog always wins over database edits.
 * Process: docs/runbooks/course-catalog.md.
 *
 * JSON imports need `with { type: "json" }`: `scripts/breaking.mjs` loads these
 * modules in plain Node, which refuses a JSON import without it.
 */

import oosterhoutse from "./courses/oosterhoutse.json" with { type: "json" };
import oosterhoutseAcademy from "./courses/oosterhoutse-academy.json" with {
	type: "json",
};
import welderen from "./courses/welderen.json" with { type: "json" };
import welderenPar3 from "./courses/welderen-par3.json" with { type: "json" };

type LatLng = { lat: number; lng: number };

export type CatalogHoleGeometry = {
	ref: string;
	holeNumber: number;
	holeLine: LatLng[];
	fairways: LatLng[][];
	greens: LatLng[][];
	bunkers: LatLng[][];
	tees: LatLng[][];
	water: LatLng[][];
	teeBoxes: { position: LatLng; colors: string[] }[];
};

export type CatalogCourse = {
	/** Stable identity across syncs and deployments. Never rename. */
	key: string;
	name: string;
	/** The club, for matching a user's scorecard course to this one. */
	club: string;
	city: string;
	/** The OSM relation its map comes from. Absent while OSM has not mapped
	 *  the course; `notes` then say so. */
	osmRelationId?: number;
	notes: string;
	sources: string[];
	tees: {
		name: string;
		color: string;
		/** The color's name in `holes.lengths` and the geometry's `teeBoxes`. */
		marker: string;
		courseRating: number;
		slopeRating: number;
	}[];
	holes: {
		number: number;
		/** The hole's number on the card as a string; a loop that reuses
		 *  numbers keeps its own refs ("(1)"). Rounds store refs: never change
		 *  one once the course is in the catalog. */
		ref: string;
		par: number;
		strokeIndex: number;
		lengthMeters: number;
		/** The card's length per tee `marker`. */
		lengths: Record<string, number>;
	}[];
};

/** Order matters once: the first entry per OSM relation adopts a pre-catalog
 *  course row with that relation, so existing rounds keep their course. */
export const CATALOG: readonly CatalogCourse[] = [
	welderen,
	welderenPar3,
	oosterhoutse,
	oosterhoutseAcademy,
];

/** The geometry for exactly the holes a catalog course lists, numbered as
 *  on its card, from its OSM relation's holes (`catalogGeometry` rows or a
 *  geometry file). */
export function projectGeometry(
	course: CatalogCourse,
	relationHoles: readonly CatalogHoleGeometry[],
): CatalogHoleGeometry[] {
	return course.holes.flatMap((hole) => {
		const g = relationHoles.find((x) => x.ref === hole.ref);
		return g ? [{ ...g, holeNumber: hole.number }] : [];
	});
}
