/**
 * What Home offers next, and which first-run steps are still open
 * (APP-1247, `designs/home/home_final.md`).
 */
import { type LatLng, sortByDistance } from "@fairway/core/geo";
import { AT_COURSE_METERS } from "../../courses/picker/course-picker-model";

interface OfferedCourse {
	_id: string;
	name: string;
	location?: LatLng;
}

export type NextRound<C> =
	| { kind: "resume" }
	| { kind: "start"; course: C; reason: "here" | "home" }
	| { kind: "choose" };

/**
 * The Next card: the active round; else the course the golfer stands at
 * (within `AT_COURSE_METERS`, only with a fix, which Home never asks for);
 * else the home course; else a prompt to choose one. The same course the
 * picker would put on top.
 */
export function nextRound<C extends OfferedCourse>({
	active,
	courses,
	position,
	homeCourseId,
}: {
	active: boolean;
	courses: readonly C[];
	position: LatLng | null;
	homeCourseId: string | null;
}): NextRound<C> {
	if (active) return { kind: "resume" };
	if (position) {
		const [nearest] = sortByDistance(courses, position);
		if (
			nearest?.distanceMeters != null &&
			nearest.distanceMeters <= AT_COURSE_METERS
		) {
			const course = courses.find((c) => c._id === nearest._id);
			if (course) return { kind: "start", course, reason: "here" };
		}
	}
	const home = courses.find((c) => c._id === homeCourseId);
	return home
		? { kind: "start", course: home, reason: "home" }
		: { kind: "choose" };
}

export type SetupStep = "handicap" | "homeCourse" | "bag";

interface Account {
	handicapIndex: number | null;
	homeCourseId: string | null;
	clubCount: number;
}

/** The first-run steps this account has not done yet, in first-run order. */
export function openSetupSteps({
	handicapIndex,
	homeCourseId,
	clubCount,
}: Account): SetupStep[] {
	return [
		handicapIndex === null ? ("handicap" as const) : null,
		homeCourseId === null ? ("homeCourse" as const) : null,
		clubCount === 0 ? ("bag" as const) : null,
	].filter((step) => step !== null);
}

/**
 * Whether Home opens the first run: once per phone, never over a round, and
 * only for an account without a handicap or without clubs. A user with both
 * never sees it, even without a home course.
 */
export function shouldOpenFirstRun({
	seen,
	active,
	account,
}: {
	seen: boolean;
	active: boolean;
	account: Account;
}): boolean {
	if (seen || active) return false;
	return account.handicapIndex === null || account.clubCount === 0;
}
