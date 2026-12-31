/**
 * Late Convex answers for the scorecard screens (APP-2330, board a5). Convex
 * resends a pending mutation until it reconnects and answers it once, but only
 * the screen that sent it hears that answer. These keep a create's answer for
 * the app session, so a form opened again finds it instead of making a second
 * course, and hold a screen's navigation until it can act on it.
 */
import { useIsFocused } from "expo-router";
import { useCallback, useEffect, useRef } from "react";
import type { Id } from "../../../convex/api";

type CourseId = Id<"courses">;

export type SentCreate = {
	promise: Promise<CourseId>;
	/** Set once Convex answered with the new course. */
	courseId?: CourseId;
	name: string;
};

const creates = new Map<string, SentCreate>();
const norm = (text: string) => text.trim().toLowerCase();

/** What a create makes: the same club, course and hole count is the same course. */
export function createKey(details: {
	club: string;
	name: string;
	holeCount: number;
}): string {
	return [norm(details.club), norm(details.name), details.holeCount].join("\n");
}

/** Remembers a sent create; a refused one is forgotten, as nothing was made. */
export function trackCreate(
	key: string,
	name: string,
	promise: Promise<CourseId>,
): SentCreate {
	const sent: SentCreate = { promise, name };
	creates.set(key, sent);
	promise.then(
		(courseId) => {
			sent.courseId = courseId;
		},
		() => {
			if (creates.get(key) === sent) creates.delete(key);
		},
	);
	return sent;
}

export function sentCreate(key: string): SentCreate | undefined {
	return creates.get(key);
}

/** After "Make a new one": the next create with these details is sent. */
export function forgetCreate(key: string) {
	creates.delete(key);
}

/** Tests only. */
export function forgetAllCreates() {
	creates.clear();
}

/**
 * Navigation after a late answer: run at once when the screen is focused and
 * asks nothing, else once it is. A question about leaving can drop what waits,
 * so a golfer who chose Leave is never pulled back.
 */
export function useLateAnswer() {
	const focused = useIsFocused();
	const focusedNow = useRef(focused);
	focusedNow.current = focused;
	const asking = useRef(false);
	const queued = useRef<(() => void) | null>(null);

	const flush = useCallback(() => {
		if (!focusedNow.current || asking.current || !queued.current) return;
		const next = queued.current;
		queued.current = null;
		next();
	}, []);
	useEffect(() => {
		if (focused) flush();
	}, [focused, flush]);

	const run = useCallback(
		(next: () => void) => {
			queued.current = next;
			flush();
		},
		[flush],
	);
	const ask = useCallback(
		async <T>(question: Promise<T>, drop: (answer: T) => boolean) => {
			asking.current = true;
			try {
				const answer = await question;
				if (drop(answer)) queued.current = null;
				return answer;
			} finally {
				asking.current = false;
				flush();
			}
		},
		[flush],
	);
	return { run, ask };
}
