import { formatCode, nextHoleIndex } from "@fairway/core/competition";
import { holeLabel } from "@fairway/core/format";
import { Link } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { Fragment, useEffect, useState } from "react";
import { api } from "../../../convex/_generated/api";
import type { LiveCompetition } from "../../../convex/competitions";
import { SURFACE } from "../classes";
import { type BoardRow, boardRows, cellClass, signed } from "./board";
import { nextFlightKey, useFlightKey } from "./flight-key";
import { LiveHeader, NotFound } from "./LiveShell";
import {
	formatIndex,
	type LiveLocale,
	type LiveText,
	useLiveText,
} from "./messages";
import { useOffline } from "./use-offline";

/** `/live/<code>`: the live leaderboard, for a phone or a clubhouse screen. */
export function LiveBoard({ code }: { code: string }) {
	const { t, locale } = useLiveText();
	const competition = useQuery(api.competitions.live, { code });
	const [key, setKey] = useFlightKey(code);
	const mine = useQuery(
		api.competitions.myFlight,
		key ? { code, key } : "skip",
	);
	const offline = useOffline();
	// A key that matches no flight (the organiser removed it) would send this
	// device to "another device" for good: forget it, so sign-up is offered.
	// Another tab may have stored a newer key meanwhile: take that one instead.
	useEffect(() => {
		if (key && mine === null) setKey(nextFlightKey(code, key));
	}, [code, key, mine, setKey]);

	if (competition === undefined) {
		return <p className="px-5 pt-16 text-label text-stone">{t.loading}</p>;
	}
	if (competition === null) return <NotFound />;

	const rows = boardRows(competition);
	return (
		<main className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col">
			<LiveHeader competition={competition} offline={offline} />
			{offline ? (
				<p role="status" className="px-5 pt-3 text-label text-flag-ink">
					{t.offlineBoard}
				</p>
			) : null}
			<div className="flex-1 px-3 pt-3 pb-40 md:px-6">
				{rows.length === 0 ? (
					<Empty t={t} signupOpen={competition.signupOpen} />
				) : (
					<Table competition={competition} rows={rows} t={t} locale={locale} />
				)}
			</div>
			<footer className="fixed inset-x-0 bottom-0 border-t border-card-line bg-bar px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur">
				<div className="mx-auto flex max-w-[430px] flex-col gap-2">
					<Actions
						competition={competition}
						code={code}
						t={t}
						flight={mine ?? null}
					/>
					<p className="text-center text-footnote text-stone">
						{t.codeLabel} {formatCode(competition.code)}
					</p>
				</div>
			</footer>
		</main>
	);
}

function Actions({
	competition,
	code,
	t,
	flight,
}: {
	competition: LiveCompetition;
	code: string;
	t: LiveText;
	flight: LiveCompetition["flights"][number] | null;
}) {
	if (competition.finished) {
		return <p className="text-center text-label text-moss">{t.finishedNote}</p>;
	}
	const primary =
		"block w-full rounded-full bg-flag px-6 py-3.5 text-center font-display font-bold text-white";
	const secondary = "block w-full py-2 text-center text-label font-semibold";
	if (flight) {
		const next = nextHoleIndex(
			flight.startHoleIndex,
			competition.holes.length,
			flight.players,
		);
		return (
			<>
				<Link to="/live/$code/score" params={{ code }} className={primary}>
					{t.continueFlight(
						flight.number,
						holeLabel(competition.holes[next].ref),
					)}
				</Link>
				{competition.signupOpen ? (
					<Link
						to="/live/$code/score"
						params={{ code }}
						search={{ new: true }}
						className={secondary}
					>
						{t.registerOther}
					</Link>
				) : null}
			</>
		);
	}
	if (!competition.signupOpen) return null;
	return (
		<Link to="/live/$code/score" params={{ code }} className={primary}>
			{t.registerFlight}
		</Link>
	);
}

function Empty({ t, signupOpen }: { t: LiveText; signupOpen: boolean }) {
	return (
		<div className="mx-auto max-w-[430px] pt-12 text-center">
			<h2 className="font-display text-title-sm font-bold text-ink">
				{t.noPlayersTitle}
			</h2>
			<p className="mt-2 text-body text-moss">{t.noPlayersBody}</p>
			{signupOpen ? null : (
				<p className="mt-2 text-label text-stone">{t.signupClosedTitle}</p>
			)}
		</div>
	);
}

function Table({
	competition,
	rows,
	t,
	locale,
}: {
	competition: LiveCompetition;
	rows: BoardRow[];
	t: LiveText;
	locale: LiveLocale;
}) {
	const [open, setOpen] = useState<string | null>(null);
	const holes = competition.holes;
	const stableford = competition.format === "stableford";
	const head =
		"px-1.5 py-2 text-left font-display text-caption font-semibold tracking-wide text-stone uppercase";
	return (
		<div className={`overflow-hidden rounded-2xl border ${SURFACE}`}>
			<table className="w-full border-collapse">
				<caption className="sr-only">{competition.name}</caption>
				<thead>
					<tr className="border-b border-card-line">
						<th scope="col" className={`${head} w-10 pl-3`}>
							{t.position}
						</th>
						<th scope="col" className={head}>
							{t.player}
						</th>
						<th scope="col" className={`${head} text-right`}>
							{t.thru}
						</th>
						<th scope="col" className={`${head} text-right`}>
							{t.vsHandicap}
						</th>
						<th scope="col" className={`${head} pr-3 text-right`}>
							{stableford ? t.points : t.strokes}
						</th>
						{holes.map((h, i) => (
							<th
								key={h.ref + String(i)}
								scope="col"
								className={`${head} hidden w-7 text-center lg:table-cell`}
							>
								{holeLabel(h.ref)}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{rows.map((row) => {
						const expanded = open === row.id;
						return (
							<Fragment key={row.id}>
								<tr className="border-b border-card-line last:border-b-0">
									<td className="py-2.5 pl-3 font-display text-control font-bold text-ink tabular-nums">
										{row.position}
									</td>
									<td className="px-1.5 py-2">
										<button
											type="button"
											aria-expanded={expanded}
											onClick={() => setOpen(expanded ? null : row.id)}
											className="text-left lg:pointer-events-none"
										>
											<span className="block font-semibold text-ink">
												{row.name}
											</span>
											<span className="block text-footnote text-stone">
												{t.flight} {row.flight}
												{row.handicapIndex !== undefined
													? ` · ${t.hcp} ${formatIndex(row.handicapIndex, locale)}`
													: ""}
											</span>
										</button>
									</td>
									<td className="px-1.5 text-right text-callout text-moss tabular-nums">
										{row.thru === holes.length ? t.finished : row.thru}
									</td>
									<td className="px-1.5 text-right font-display text-row font-bold text-ink tabular-nums">
										{row.thru === 0 ? "–" : signed(row.relative)}
									</td>
									<td className="pr-3 pl-1.5 text-right text-callout text-moss tabular-nums">
										{row.thru === 0 ? "–" : row.total}
									</td>
									{holes.map((hole, i) => (
										<td
											key={hole.ref + String(i)}
											className="hidden px-0.5 text-center lg:table-cell"
										>
											<Cell row={row} i={i} hole={hole} />
										</td>
									))}
								</tr>
								{expanded ? (
									<tr className="border-b border-card-line lg:hidden">
										<td colSpan={5} className="px-3 pb-3">
											<div className="grid grid-cols-9 gap-1">
												{holes.map((hole, i) => (
													<div
														key={hole.ref + String(i)}
														className="flex flex-col items-center gap-0.5"
													>
														<span className="text-micro text-stone">
															{holeLabel(hole.ref)}
														</span>
														<Cell row={row} i={i} hole={hole} />
													</div>
												))}
											</div>
										</td>
									</tr>
								) : null}
							</Fragment>
						);
					})}
				</tbody>
			</table>
		</div>
	);
}

function Cell({
	row,
	i,
	hole,
}: {
	row: BoardRow;
	i: number;
	hole: LiveCompetition["holes"][number];
}) {
	const result = row.results[i] ?? null;
	return (
		<span
			className={`inline-flex size-6 items-center justify-center font-display text-footnote font-semibold tabular-nums ${cellClass(hole, result, row.received[i])}`}
		>
			{result === null ? "·" : result === "nr" ? "×" : result}
		</span>
	);
}
