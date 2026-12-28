import { noDifferentialReason } from "@fairway/core/handicap";
import { roundRecap } from "@fairway/core/recap";
import {
	completedHoles,
	OWNER_INDEX,
	ownerRoundStats,
} from "@fairway/core/round";
import {
	countsForPlayer,
	isNet,
	sideCount,
	sideHandicaps,
} from "@fairway/core/round-formats";
import type { FunctionReturnType } from "convex/server";
import type { ComponentProps } from "react";
import type { api } from "../../../convex/api";
import { dateLocale, fmt, plural, useI18n } from "../../../i18n";
import { cardRows } from "../components/scorecard-model";
import { useGame } from "../formats/use-game";
import {
	differentialLabel,
	markCounts,
	roundTiles,
	scoreFigures,
	shareCardStats,
	shareFileName,
	shareMessage,
} from "./round-detail-model";
import type { ShareCard } from "./share-card";

export type RoundDetail = NonNullable<
	FunctionReturnType<typeof api.rounds.detail>
>;

/**
 * What round detail and Round complete both show of a round: the owner's
 * figures, the recap, the game, and the share text and image. `highlight`
 * (a personal best) joins the share text and image when given.
 */
export function useRoundSummary(
	detail: RoundDetail,
	{ highlight }: { highlight?: string | null } = {},
) {
	const { t, locale, numbers } = useI18n();
	const game = useGame();
	const { round, course, tee, holes, scores } = detail;
	const text = game(round, holes, scores);
	const rows = cardRows(holes, scores, text.received);
	const teams = round.format === "scramble";
	const owner = rows[OWNER_INDEX];
	const recap = roundRecap(
		holes,
		owner.cells.map((c) => c.strokes),
		teams
			? isNet(round.formatOptions)
				? sideHandicaps(round)[OWNER_INDEX]
				: undefined
			: round.players[OWNER_INDEX]?.playingHandicap,
	);
	const nineLabels =
		recap.nines.length > 1
			? [t.scorecard.out, t.scorecard.in]
			: [t.scorecard.total];

	const complete = completedHoles(
		holes.length,
		scores,
		sideCount(round),
		round.players,
	).length;
	const finished = round.status === "finished";
	// Finished with fewer than 9 holes: saved, but not for the handicap.
	const notCounting =
		finished &&
		countsForPlayer(round.format) &&
		// A round finished before APP-2061 may hold a differential anyway.
		round.scoreDifferential == null &&
		noDifferentialReason(holes.length, complete) !== null;
	const compared = text.comparedTotal(OWNER_INDEX);
	// A scramble compares the holes both teams played: net over those too.
	const net = compared && isNet(round.formatOptions) ? compared : recap;
	const tiles = roundTiles({
		owner: { ...owner, ...compared },
		recap: net,
		extra: ownerRoundStats(holes, scores),
		format: round.format,
		holeCount: round.holeRefs.length,
		completedHoles: finished ? complete : undefined,
		differential: round.scoreDifferential,
		decimal: numbers.decimal,
		vsPar: numbers.vsPar,
		copy: t.rounds,
	});

	const figures = scoreFigures({
		tiles,
		format: round.format,
		scored: (compared ?? owner).scored,
		holes: holes.length,
		pickedUp: owner.cells.filter((cell) => cell.nr).length,
		copy: t.rounds,
	});

	const partial = figures.partial;
	const partialText = partial
		? [
				fmt(t.rounds.partial, { n: partial.scored, m: partial.holes }),
				partial.pickedUp > 0
					? plural(locale, partial.pickedUp, t.rounds.pickedUp)
					: null,
			]
				.filter(Boolean)
				.join(" · ")
		: null;
	const dateText = new Date(round.startedAt).toLocaleDateString(
		dateLocale(locale),
		{ weekday: "long", day: "numeric", month: "long", year: "numeric" },
	);
	const shareDetail = [dateText, round.loopLabel, tee.name]
		.filter(Boolean)
		.join(" · ");

	const result = text.result();
	const share = text.share(
		rows.map((row) => (row.scored > 0 ? String(row.total) : "–")),
	);
	// Out + In is the whole card, not the holes two scramble teams compare.
	const wholeCard = !compared || compared.scored === owner.scored;
	const ninesText =
		recap.nines.length > 1 && wholeCard
			? recap.nines.map((n, i) => `${nineLabels[i]} ${n.strokes}`).join(" · ")
			: null;

	const message = shareMessage({
		courseName: course.name,
		detail: shareDetail,
		partial: partialText,
		game: share,
		tiles,
		ninesText,
		marks: recap.marks,
		highlight,
		copy: t.rounds,
	});
	const shareCard: Omit<ComponentProps<typeof ShareCard>, "ref"> = {
		course: course.name,
		partial: partialText,
		detail: shareDetail,
		game: share,
		score: tiles.score.value,
		toPar: tiles.toPar.value,
		stats: shareCardStats(tiles),
		marks: markCounts(recap.marks, t.rounds.markShort),
		nines: ninesText,
		highlight,
	};

	return {
		text,
		rows,
		owner,
		recap,
		/** Net and net to par as round detail shows them. */
		net: { net: net.net, netToPar: net.netToPar },
		tiles,
		figures,
		partialText,
		differentialTitle: differentialLabel(
			round.holeRefs.length,
			finished ? complete : round.holeRefs.length,
			t.rounds,
		),
		result,
		notCounting,
		dateText,
		finished,
		shareable: recap.scored > 0,
		message,
		fileName: shareFileName(course.name, new Date(round.startedAt)),
		shareCard,
	};
}
