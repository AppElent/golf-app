import { holeLabel } from "@fairway/core/format";
import type { PersonalBest } from "@fairway/core/round-complete";
import { fmt } from "../../../i18n";
import type { Messages } from "../../../i18n/messages/en";

type CompleteCopy = Messages["complete"];

/** "Qualifying · ingevoerd" for round detail, or null for a round that isn't one. */
export function qualifyingStatus(
	qualifying: { marker: string; enteredAt?: number } | undefined,
	copy: CompleteCopy,
): string | null {
	if (!qualifying) return null;
	return qualifying.enteredAt === undefined
		? copy.qualifying.statusPending
		: copy.qualifying.statusEntered;
}

/** A personal best as Round complete and the share text say it, with what it beat. */
export function personalBestLine(
	best: PersonalBest,
	copy: CompleteCopy,
	tee: string,
): { title: string; sub: string | null } {
	const was = (previous: number) => fmt(copy.best.was, { previous });
	switch (best.kind) {
		case "bestEver":
			return {
				title: fmt(
					best.holeCount === 9 ? copy.best.bestEver9 : copy.best.bestEver18,
					{ strokes: best.strokes },
				),
				sub: was(best.previous),
			};
		case "bestOnTee":
			return {
				title: fmt(copy.best.bestOnTee, { tee, strokes: best.strokes }),
				sub: was(best.previous),
			};
		case "firstEagle":
			return {
				title: fmt(copy.best.firstEagle, { hole: holeLabel(best.ref) }),
				sub: null,
			};
		case "fewestPutts":
			return {
				title: fmt(copy.best.fewestPutts, { putts: best.putts }),
				sub: was(best.previous),
			};
		case "firstBirdieOnHole":
			return {
				title: fmt(copy.best.firstBirdieOnHole, { hole: holeLabel(best.ref) }),
				sub: null,
			};
	}
}
