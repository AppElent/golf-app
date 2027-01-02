/**
 * Late Convex answers for the scorecard screens (APP-2330, board a5). Convex
 * resends a pending mutation until it reconnects and answers it once, but only
 * the screen that sent it hears that answer. These keep a create's answer for
 * the app session, so a form opened again finds it instead of making a second
 * course, and hold a screen's navigation until it can act on it.
 *
 * Creates are keyed by account (APP-2335): another account signed in on the
 * same phone never sees this one's course. A card's save is kept per course
 * until it answers, so a card opened again starts from it instead of from
 * server data that does not have it yet.
 */
import type { ScorecardDraft } from "@fairway/core/scorecard-draft";
import { useIsFocused } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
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

/**
 * What a create makes: the same account, club, course and hole count is the
 * same course.
 */
export function createKey(
	account: string,
	details: { club: string; name: string; holeCount: number },
): string {
	return [
		account,
		norm(details.club),
		norm(details.name),
		details.holeCount,
	].join("\n");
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

/** The card of this course was opened: a create that made it has done its work. */
export function forgetCreatesOf(courseId: CourseId) {
	for (const [key, sent] of creates) {
		if (sent.courseId === courseId) creates.delete(key);
	}
}

type SentSave = { promise: Promise<unknown>; draft: ScorecardDraft };
const saves = new Map<CourseId, SentSave>();

/** Remembers a card's save until Convex answers it. */
export function trackSave(
	courseId: CourseId,
	draft: ScorecardDraft,
	promise: Promise<unknown>,
) {
	const sent: SentSave = { promise, draft };
	saves.set(courseId, sent);
	const settle = () => {
		if (saves.get(courseId) === sent) saves.delete(courseId);
	};
	promise.then(settle, settle);
}

export type EarlierSave =
	| { state: "waiting" }
	/** What the earlier save wrote, or nothing when there was none or it failed. */
	| { state: "settled"; draft?: ScorecardDraft };

/**
 * A save of this course sent by a card that was left before it answered.
 * The card waits for it and starts from what it wrote, so its own save
 * cannot overwrite that one with older data.
 */
export function useEarlierSave(courseId: CourseId): EarlierSave {
	const [earlier] = useState(() => saves.get(courseId));
	const [result, setResult] = useState<EarlierSave>(
		earlier ? { state: "waiting" } : { state: "settled" },
	);
	useEffect(() => {
		if (!earlier) return;
		let live = true;
		earlier.promise.then(
			() => live && setResult({ state: "settled", draft: earlier.draft }),
			() => live && setResult({ state: "settled" }),
		);
		return () => {
			live = false;
		};
	}, [earlier]);
	return result;
}

/** Tests only. */
export function forgetAllPendingWrites() {
	creates.clear();
	saves.clear();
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
