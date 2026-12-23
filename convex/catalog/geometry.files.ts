/**
 * The geometry files, read directly: for tests and scripts only.
 *
 * Never import this from a function module. Its two dots keep it from being a
 * Convex entry point, so it ships only if a function module imports it, and
 * `catalog.test.ts` fails when one does. Deployments read the same files from
 * the `catalogGeometry` table (`scripts/course-data/sync.mjs`).
 */

import geometry901850 from "./geometry/901850.json" with { type: "json" };
import geometry4458605 from "./geometry/4458605.json" with { type: "json" };
import {
	type CatalogCourse,
	type CatalogHoleGeometry,
	projectGeometry,
} from "./index";

export const GEOMETRY_FILES: Record<number, { holes: CatalogHoleGeometry[] }> =
	{
		901850: geometry901850,
		4458605: geometry4458605,
	};

/** A course's geometry as `courseCatalog:sync` projects it from the files. */
export function geometryFor(course: CatalogCourse): CatalogHoleGeometry[] {
	const holes =
		course.osmRelationId === undefined
			? []
			: (GEOMETRY_FILES[course.osmRelationId]?.holes ?? []);
	return projectGeometry(course, holes);
}

/** Every file as `catalogGeometry` rows, as `convex import` loads them. */
export function catalogGeometryRows() {
	return Object.entries(GEOMETRY_FILES).flatMap(([id, file]) =>
		file.holes.map((hole) => ({ osmRelationId: Number(id), ...hole })),
	);
}
