import { holeLabel } from "@fairway/core/format";
import { nineRanges } from "@fairway/core/scoring";
import { useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import type { LiveRound as Round } from "../../../../convex/liveShares";
import { SURFACE } from "../../classes";
import { cellClass, signed } from "../board";
import { formatMoment, type LiveText, useLiveText } from "../messages";
import { useOffline } from "../use-offline";
import {
	currentHole,
	type GameLine,
	gameLine,
	type LiveCell,
	type LiveSide,
	liveSides,
} from "./live-round";

/**
 * `/r/<token>`: one round, read-only, as it is played (APP-1249). Anyone
 * with the link sees the scorecard, the standings and the hole the group is
 * on; Convex pushes every save. A stopped link, a deleted round and a token
 * that names nothing look the same.
 */
export function LiveRoundPage({ token }: { token: string }) {
	const { t } = useLiveText();
	const round = useQuery(api.liveShares.view, { token });
	const offline = useOffline();
	if (round === undefined) {
		return <p className="px-5 pt-16 text-label text-stone">{t.loading}</p>;
	}
	if (round === null) return <Stopped />;
	return <Live round={round} offline={offline} />;
}

export function Stopped() {
	const { t } = useLiveText();
	return (
		<main className="mx-auto max-w-[430px] px-5 pt-16 pb-16 text-center">
			<p className="font-display text-label font-semibold tracking-[0.14em] text-moss uppercase">
				{t.appName}
			</p>
			<h1 className="mt-2 font-display text-title-sm font-bold text-ink">
				{t.round.stoppedTitle}
			</h1>
			<p className="mt-2 text-body text-moss">{t.round.stoppedBody}</p>
		</main>
	);
}

export function Live({ round, offline }: { round: Round; offline: boolean }) {
	const { t, locale } = useLiveText();
	const r = t.round;
	const sides = liveSides(round, r.unnamed);
	const game = gameLine(round, r.unnamed);
	const hole = currentHole(round);
	const stableford = round.format === "stableford";
	const scored = sides.some((s) => s.thru > 0);
	const state = round.finished ? t.final : offline ? t.offline : t.live;
	return (
		<main className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col">
			<header className="bg-pine-fill px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-4 text-cream md:mx-6 md:mt-4 md:rounded-2xl md:pt-5">
				<p className="font-display text-caption font-semibold tracking-[0.14em] text-cream uppercase">
					{t.appName} · {r.title}
				</p>
				<h1 className="mt-1 font-display text-title-sm font-bold tracking-tight [overflow-wrap:anywhere] md:text-3xl">
					{round.courseName}
					{round.loopLabel ? ` · ${round.loopLabel}` : ""}
				</h1>
				<p className="mt-1 text-label text-cream">
					{round.teeName} · {r.formats[round.format]} ·{" "}
					{formatMoment(round.startedAt, locale)}
				</p>
				<p
					className="mt-2 flex items-center gap-1.5 text-label font-semibold text-cream"
					aria-live="polite"
				>
					<span
						aria-hidden
						className={`size-2 rounded-full ${offline && !round.finished ? "bg-flag" : "bg-mint"}`}
					/>
					{state}
				</p>
			</header>
			{offline ? (
				<p role="status" className="px-5 pt-3 text-label text-flag-ink">
					{t.offlineBoard}
				</p>
			) : null}
			<div className="flex flex-1 flex-col gap-4 px-3 pt-4 pb-10 md:px-6 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
				<div className="flex flex-col gap-4">
					{hole ? (
						<section
							aria-label={r.nowOn}
							className={`rounded-2xl border px-4 py-3 ${SURFACE}`}
						>
							<p className="font-display text-caption font-semibold tracking-wide text-stone uppercase">
								{r.nowOn}
							</p>
							<p className="mt-0.5 font-display text-title-sm font-bold text-ink">
								{r.hole(holeLabel(hole.ref))}
							</p>
							<p className="text-callout text-moss">
								{r.par(hole.par)} · {r.si(hole.strokeIndex)}
							</p>
						</section>
					) : null}
					{game ? <Game line={game} t={t} /> : null}
					<Standings sides={sides} stableford={stableford} t={t} />
				</div>
				<Scorecard round={round} sides={sides} t={t} scored={scored} />
			</div>
			<footer className="px-5 pb-[max(1rem,env(safe-area-inset-bottom))] text-center text-footnote text-stone">
				{r.readOnly}
			</footer>
		</main>
	);
}

function Game({ line, t }: { line: GameLine; t: LiveText }) {
	const r = t.round;
	const text =
		line.kind === "match"
			? line.result
				? r.won(line.result.winner, line.result.up, line.result.left)
				: line.halved
					? r.halved
					: [
							line.leader === null ? r.allSquare : r.up(line.leader, line.up),
							line.toPlay > 0 ? r.toPlay(line.toPlay) : null,
						]
							.filter(Boolean)
							.join(" · ")
			: line.kind === "skins"
				? [
						...line.won.map((w) => `${w.label} ${r.skins(w.skins)}`),
						line.carried > 0 ? r.carried(line.carried) : null,
					]
						.filter(Boolean)
						.join(" · ")
				: line.totals.map((p) => `${p.label} ${p.points}`).join(" · ");
	return (
		<p
			className={`rounded-2xl border px-4 py-3 font-display text-control font-bold text-ink ${SURFACE}`}
		>
			{text}
		</p>
	);
}

const HEAD =
	"px-1.5 py-2 text-left font-display text-caption font-semibold tracking-wide text-stone uppercase";

function Standings({
	sides,
	stableford,
	t,
}: {
	sides: LiveSide[];
	stableford: boolean;
	t: LiveText;
}) {
	return (
		<section
			aria-labelledby="standings"
			className={`overflow-hidden rounded-2xl border ${SURFACE}`}
		>
			<h2 id="standings" className="sr-only">
				{t.round.standings}
			</h2>
			<table className="w-full border-collapse">
				<thead>
					<tr className="border-b border-card-line">
						<th scope="col" className={`${HEAD} w-10 pl-3`}>
							{t.position}
						</th>
						<th scope="col" className={HEAD}>
							{t.player}
						</th>
						<th scope="col" className={`${HEAD} text-right`}>
							{t.thru}
						</th>
						<th scope="col" className={`${HEAD} text-right`}>
							± Par
						</th>
						<th scope="col" className={`${HEAD} pr-3 text-right`}>
							{stableford ? t.points : t.strokes}
						</th>
					</tr>
				</thead>
				<tbody>
					{sides.map((side) => (
						<tr
							key={side.index}
							className="border-b border-card-line last:border-b-0"
						>
							<td className="py-2.5 pl-3 font-display text-control font-bold text-ink tabular-nums">
								{side.position === 0 ? "–" : side.position}
							</td>
							<td className="px-1.5 py-2 font-semibold text-ink [overflow-wrap:anywhere]">
								{side.label}
							</td>
							<td className="px-1.5 text-right text-callout text-moss tabular-nums">
								{side.thru}
							</td>
							<td className="px-1.5 text-right font-display text-row font-bold text-ink tabular-nums">
								{side.thru === 0 ? (
									"–"
								) : !stableford && !side.complete ? (
									<span title={t.round.picked}>
										<span aria-hidden="true">×</span>
										<span className="sr-only">{t.round.picked}</span>
									</span>
								) : (
									signed(side.vsPar)
								)}
							</td>
							<td className="pr-3 pl-1.5 text-right text-callout text-moss tabular-nums">
								{side.thru === 0
									? "–"
									: stableford
										? side.points
										: side.strokes}
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</section>
	);
}

function Scorecard({
	round,
	sides,
	t,
	scored,
}: {
	round: Round;
	sides: LiveSide[];
	t: LiveText;
	scored: boolean;
}) {
	const r = t.round;
	const nines = nineRanges(round.holes.length);
	const byIndex = [...sides].sort((a, b) => a.index - b.index);
	return (
		<section aria-labelledby="scorecard" className="flex flex-col gap-3">
			<h2
				id="scorecard"
				className="px-1 font-display text-caption font-semibold tracking-wide text-stone uppercase"
			>
				{r.scorecard}
			</h2>
			{scored ? null : (
				<p className="px-1 text-callout text-moss">{r.noScoresYet}</p>
			)}
			{nines.map(({ from, to }, n) => {
				const holes = round.holes.slice(from, to);
				const label = nines.length === 1 ? r.total : n === 0 ? r.out : r.in;
				return (
					<div
						key={from}
						className={`overflow-x-auto rounded-2xl border ${SURFACE}`}
					>
						<table className="w-full border-collapse text-center">
							<caption className="sr-only">
								{r.scorecard} {label}
							</caption>
							<thead>
								<tr className="border-b border-card-line">
									<th scope="col" className={`${HEAD} pl-3`}>
										{t.hole("").trim()}
									</th>
									{holes.map((h, i) => (
										<th
											key={h.ref + String(from + i)}
											scope="col"
											className={`${HEAD} w-8 text-center ${from + i === round.currentHoleIndex && !round.finished ? "text-flag-ink" : ""}`}
										>
											{holeLabel(h.ref)}
										</th>
									))}
									<th scope="col" className={`${HEAD} pr-3 text-right`}>
										{label}
									</th>
								</tr>
								<tr className="border-b border-card-line text-footnote text-stone">
									<th scope="row" className="py-1 pl-3 text-left font-normal">
										Par
									</th>
									{holes.map((h, i) => (
										<td key={h.ref + String(from + i)} className="tabular-nums">
											{h.par}
										</td>
									))}
									<td className="pr-3 text-right tabular-nums">
										{holes.reduce((sum, h) => sum + h.par, 0)}
									</td>
								</tr>
							</thead>
							<tbody>
								{byIndex.map((side) => {
									const cells = side.cells.slice(from, to);
									const total = cells.reduce(
										(sum, c) => sum + (c?.strokes ?? 0),
										0,
									);
									return (
										<tr
											key={side.index}
											className="border-b border-card-line last:border-b-0"
										>
											<th
												scope="row"
												title={side.label}
												className="py-2 pl-3 text-left text-callout font-semibold text-ink"
											>
												<span className="block max-w-14 truncate md:max-w-28">
													{side.label}
												</span>
											</th>
											{cells.map((cell, i) => (
												<td
													key={round.holes[from + i].ref + String(from + i)}
													className="px-0.5"
												>
													<Cell
														cell={cell}
														par={round.holes[from + i].par}
														t={t}
													/>
												</td>
											))}
											<td className="pr-3 text-right font-display text-callout font-bold text-ink tabular-nums">
												{cells.some(Boolean) ? total : "–"}
											</td>
										</tr>
									);
								})}
							</tbody>
						</table>
					</div>
				);
			})}
		</section>
	);
}

function Cell({ cell, par, t }: { cell: LiveCell; par: number; t: LiveText }) {
	const result = cell === null ? null : cell.nr ? "nr" : cell.strokes;
	return (
		<span
			className={`inline-flex size-6 items-center justify-center font-display text-footnote font-semibold tabular-nums ${cellClass({ ref: "", par, strokeIndex: 0 }, result, 0)}`}
		>
			{result === "nr" ? (
				<>
					<span aria-hidden>×</span>
					<span className="sr-only">{t.round.picked}</span>
				</>
			) : result === null ? (
				"·"
			) : (
				result
			)}
		</span>
	);
}
