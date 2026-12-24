import { NAME_MAX } from "@fairway/core/competition";

/** Today on the phone's calendar, as the YYYY-MM-DD the competition stores. */
export function localDay(now: Date): string {
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Whether a typed date is a real YYYY-MM-DD day. */
export function isDay(text: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
	const [y, m, d] = text.split("-").map(Number);
	const date = new Date(Date.UTC(y, m - 1, d));
	return (
		date.getUTCFullYear() === y &&
		date.getUTCMonth() === m - 1 &&
		date.getUTCDate() === d
	);
}

interface RatedTee {
	retired?: boolean;
	courseRating: number;
	slopeRating: number;
}

/** Tees a competition can use: in play, with a course and slope rating. */
export function ratedTees<T extends RatedTee>(tees: readonly T[]): T[] {
	return tees.filter(
		(t) => !t.retired && t.courseRating > 0 && t.slopeRating > 0,
	);
}

export type CreateIssue =
	| "nameRequired"
	| "dateInvalid"
	| "pickCourse"
	| "pickTee"
	| "pickHoles"
	| "incompleteHoles";

/** What still stops the form, in the order the form shows it. */
export function createIssues(draft: {
	name: string;
	date: string;
	courseId: string | null;
	teeId: string | null;
	holeRefs: readonly string[];
	incomplete: readonly string[];
}): CreateIssue[] {
	const issues: CreateIssue[] = [];
	const name = draft.name.trim();
	if (name.length === 0 || name.length > NAME_MAX) issues.push("nameRequired");
	if (!isDay(draft.date)) issues.push("dateInvalid");
	if (!draft.courseId) issues.push("pickCourse");
	else {
		if (!draft.teeId) issues.push("pickTee");
		if (draft.holeRefs.length === 0) issues.push("pickHoles");
		else if (draft.incomplete.length > 0) issues.push("incompleteHoles");
	}
	return issues;
}

interface NamedCourse {
	_id: string;
	name: string;
	club?: string;
	city?: string;
	retired?: boolean;
}

/** Courses matching a search, the home course first, at most `limit`. */
export function courseMatches<C extends NamedCourse>(
	courses: readonly C[],
	query: string,
	homeCourseId: string | null,
	limit = 8,
): C[] {
	const q = query.trim().toLowerCase();
	const matching = courses.filter(
		(c) =>
			!c.retired &&
			(q === "" ||
				[c.name, c.club, c.city].some((s) => s?.toLowerCase().includes(q))),
	);
	const home = matching.findIndex((c) => c._id === homeCourseId);
	const ordered =
		home > 0
			? [
					matching[home],
					...matching.slice(0, home),
					...matching.slice(home + 1),
				]
			: matching;
	return ordered.slice(0, limit);
}
