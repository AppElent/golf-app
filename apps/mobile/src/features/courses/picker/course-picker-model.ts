import { type LatLng, sortByDistance } from "@fairway/core/geo";
import { isScorecardCourse } from "@fairway/core/scorecard";

interface PickerCourse {
	_id: string;
	name: string;
	city?: string;
	club?: string;
	location?: LatLng;
	ownerId?: string;
	forkedFrom?: unknown;
	catalogKey?: string;
}

/** A course this close is the one you are at: it beats the home course. */
export const AT_COURSE_METERS = 2_000;

/**
 * Matching courses, nearest first with a fix. The course you are standing at
 * (within 2 km) leads; otherwise the home course is pinned on top.
 */
export function pickerCourses<C extends PickerCourse>(
	courses: readonly C[],
	{
		query,
		position,
		homeCourseId,
	}: { query: string; position: LatLng | null; homeCourseId: string | null },
): Array<C & { distanceMeters: number | null }> {
	const matching = courses.filter(matches(query));
	const ordered = position
		? sortByDistance(matching, position)
		: matching.map((c) => ({ ...c, distanceMeters: null }));
	const nearest = ordered[0]?.distanceMeters;
	if (nearest != null && nearest <= AT_COURSE_METERS) return ordered;
	const home = ordered.findIndex((c) => c._id === homeCourseId);
	if (home <= 0) return ordered;
	return [ordered[home], ...ordered.slice(0, home), ...ordered.slice(home + 1)];
}

/**
 * The picker's groups: the golfer's own scorecard courses first, by name
 * (they have no location, so by distance they would sink to the bottom),
 * then every other course as `pickerCourses` orders it.
 */
export function pickerGroups<C extends PickerCourse>(
	courses: readonly C[],
	options: {
		query: string;
		position: LatLng | null;
		homeCourseId: string | null;
	},
): {
	yours: Array<C & { distanceMeters: number | null }>;
	others: Array<C & { distanceMeters: number | null }>;
} {
	const yours = courses
		.filter((c) => isScorecardCourse(c))
		.filter(matches(options.query))
		.sort((a, b) => a.name.localeCompare(b.name))
		.map((c) => ({ ...c, distanceMeters: null }));
	const others = pickerCourses(
		courses.filter((c) => !isScorecardCourse(c)),
		options,
	);
	return { yours, others };
}

function matches(query: string) {
	const needle = normalize(query);
	return (c: PickerCourse) =>
		needle === "" ||
		normalize(c.name).includes(needle) ||
		normalize(c.city ?? "").includes(needle) ||
		normalize(c.club ?? "").includes(needle);
}

const normalize = (s: string) =>
	s
		.normalize("NFD")
		.replace(/\p{Diacritic}/gu, "")
		.toLowerCase()
		.trim();
