import {
	applyHoleChanges,
	type CompetitionHole,
	type HoleChange,
	type HoleResult,
	MAX_PLAYERS,
	MAX_STROKES,
	nextHoleIndex,
	PLAYER_NAME_MAX,
	playOrder,
} from "@fairway/core/competition";
import { holeLabel } from "@fairway/core/format";
import { parseHandicapIndex } from "@fairway/core/handicap";
import { stablefordPoints, strokesPerHole } from "@fairway/core/scoring";
import { Link, useBlocker, useNavigate } from "@tanstack/react-router";
import type { OptimisticLocalStore } from "convex/browser";
import { useMutation, useQuery } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { api } from "../../../convex/_generated/api";
import type { LiveCompetition } from "../../../convex/competitions";
import { ConfirmPanel } from "../ConfirmPanel";
import { CONTROL, CTA, FIELD, SURFACE } from "../classes";
import { useFlightKey } from "./flight-key";
import { LiveHeader, NotFound } from "./LiveShell";
import { errorText, type LiveText, useLiveText } from "./messages";
import { useOffline } from "./use-offline";

type Flight = LiveCompetition["flights"][number];

/**
 * `/live/<code>/score`: sign up a flight, then keep its card. `fresh` (the
 * `?new` link) signs up another flight on a device that already keeps one.
 */
export function LiveScore({ code, fresh }: { code: string; fresh: boolean }) {
	const { t } = useLiveText();
	const competition = useQuery(api.competitions.live, { code });
	const [key, setKey] = useFlightKey(code);
	const flight = useQuery(
		api.competitions.myFlight,
		key && !fresh ? { code, key } : "skip",
	);
	const offline = useOffline();

	if (competition === undefined || key === undefined) {
		return <p className="px-5 pt-16 text-label text-stone">{t.loading}</p>;
	}
	if (competition === null) return <NotFound />;

	let body: React.ReactNode;
	if (fresh || !key) {
		body = competition.finished ? (
			<Notice t={t} code={code} title={t.finishedNote} />
		) : competition.signupOpen ? (
			<Register competition={competition} code={code} onKey={setKey} />
		) : (
			<Notice
				t={t}
				code={code}
				title={t.signupClosedTitle}
				body={t.signupClosedBody}
			/>
		);
	} else if (flight === undefined) {
		body = <p className="pt-12 text-label text-stone">{t.loading}</p>;
	} else if (flight === null) {
		// The key on this device matches no flight: it came from another
		// competition, or the organiser removed the flight.
		body = (
			<Notice
				t={t}
				code={code}
				title={t.otherDeviceTitle}
				body={t.otherDeviceBody}
				action={
					competition.signupOpen && !competition.finished
						? { label: t.registerFlight, onPress: () => setKey(null) }
						: undefined
				}
			/>
		);
	} else if (competition.finished) {
		body = <Notice t={t} code={code} title={t.finishedNote} />;
	} else {
		body = (
			<Card
				competition={competition}
				flight={flight}
				code={code}
				flightKey={key}
			/>
		);
	}
	return (
		<main className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col">
			<LiveHeader competition={competition} offline={offline} />
			<div className="flex-1 px-4 pt-4 pb-10">{body}</div>
		</main>
	);
}

function Notice({
	t,
	code,
	title,
	body,
	action,
}: {
	t: LiveText;
	code: string;
	title: string;
	body?: string;
	action?: { label: string; onPress: () => void };
}) {
	return (
		<div className="pt-8 text-center">
			<h2 className="font-display text-title-sm font-bold text-ink">{title}</h2>
			{body ? <p className="mt-2 text-body text-moss">{body}</p> : null}
			{action ? (
				<button
					type="button"
					onClick={action.onPress}
					className={`${CTA} mt-6`}
				>
					{action.label}
				</button>
			) : null}
			<Link
				to="/live/$code"
				params={{ code }}
				className="mt-6 inline-block text-label font-semibold text-pine-ink underline"
			>
				{t.toBoard}
			</Link>
		</div>
	);
}

interface PlayerDraft {
	id: number;
	name: string;
	handicap: string;
	tee: number;
}

/** "18,4", "18.4", "+1.2" → index; "" → undefined; anything else → null.
 *  The app's parser, so the browser accepts what Convex accepts. */
export function parseIndex(text: string): number | undefined | null {
	const parsed = parseHandicapIndex(text);
	if (!parsed.valid) return null;
	return parsed.value ?? undefined;
}

function Register({
	competition,
	code,
	onKey,
}: {
	competition: LiveCompetition;
	code: string;
	onKey: (key: string) => void;
}) {
	const { t } = useLiveText();
	const navigate = useNavigate();
	const register = useMutation(api.competitions.register);
	const nextId = useRef(1);
	const [players, setPlayers] = useState<PlayerDraft[]>([
		{ id: 0, name: "", handicap: "", tee: 0 },
	]);
	const [start, setStart] = useState(0);
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	// Typed names or handicaps are a draft: ask before leaving them, but let a
	// finished sign-up go on to the card.
	const registered = useRef(false);
	const dirty = players.some((p) => p.name.trim() !== "" || p.handicap !== "");
	const blocker = useBlocker({
		shouldBlockFn: () => dirty && !registered.current,
		enableBeforeUnload: () => dirty && !registered.current,
		withResolver: true,
	});

	const update = (id: number, change: Partial<PlayerDraft>) =>
		setPlayers((list) =>
			list.map((p) => (p.id === id ? { ...p, ...change } : p)),
		);

	const submit = async (e: React.FormEvent) => {
		e.preventDefault();
		if (players.some((p) => p.name.trim() === "")) {
			setError(t.nameRequired);
			return;
		}
		const indexes = players.map((p) => parseIndex(p.handicap));
		if (indexes.some((i) => i === null)) {
			setError(t.handicapInvalid);
			return;
		}
		setError(null);
		setBusy(true);
		try {
			const result = await register({
				code,
				startHoleIndex: start,
				players: players.map((p, i) => ({
					name: p.name.trim(),
					handicapIndex: indexes[i] ?? undefined,
					tee: p.tee,
				})),
			});
			registered.current = true;
			onKey(result.key);
			navigate({ to: "/live/$code/score", params: { code }, search: {} });
		} catch (err) {
			setError(errorText(t, err));
		} finally {
			setBusy(false);
		}
	};

	return (
		<>
			<form onSubmit={submit} className="flex flex-col gap-4" noValidate>
				<h2 className="font-display text-title-sm font-bold text-ink">
					{t.registerFlight}
				</h2>
				{/* Locked while registering: the card replaces the form, so a later
			    edit would be dropped. */}
				<fieldset
					disabled={busy}
					className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0"
				>
					{players.map((player, n) => (
						<fieldset
							key={player.id}
							className={`flex flex-col gap-3 rounded-2xl border p-4 ${SURFACE}`}
						>
							<legend className="sr-only">
								{t.player} {n + 1}
							</legend>
							<div className="flex items-end gap-2">
								<label className="flex flex-1 flex-col gap-1 text-label font-semibold text-moss">
									{t.playerName}
									<input
										value={player.name}
										maxLength={PLAYER_NAME_MAX}
										autoComplete={n === 0 ? "name" : "off"}
										onChange={(e) =>
											update(player.id, { name: e.target.value })
										}
										className={`${FIELD} h-12 px-3 text-body`}
									/>
								</label>
								{players.length > 1 ? (
									<button
										type="button"
										onClick={() =>
											setPlayers((list) =>
												list.filter((p) => p.id !== player.id),
											)
										}
										aria-label={t.removePlayer(player.name)}
										className={`size-12 shrink-0 rounded-lg border text-title-sm text-moss ${CONTROL}`}
									>
										×
									</button>
								) : null}
							</div>
							<div className="flex gap-2">
								<label className="flex flex-1 flex-col gap-1 text-label font-semibold text-moss">
									<span>
										{t.handicapIndex}{" "}
										<span className="font-normal text-stone">
											({t.handicapOptional})
										</span>
									</span>
									<input
										value={player.handicap}
										inputMode="decimal"
										placeholder="18,4"
										onChange={(e) =>
											update(player.id, { handicap: e.target.value })
										}
										className={`${FIELD} h-12 px-3 text-body tabular-nums`}
									/>
								</label>
								{competition.tees.length > 1 ? (
									<label className="flex flex-1 flex-col gap-1 text-label font-semibold text-moss">
										{t.tee}
										<select
											value={player.tee}
											onChange={(e) =>
												update(player.id, { tee: Number(e.target.value) })
											}
											className={`${FIELD} h-12 px-3 text-body`}
										>
											{competition.tees.map((tee, i) => (
												<option key={tee.name} value={i}>
													{tee.name}
												</option>
											))}
										</select>
									</label>
								) : null}
							</div>
						</fieldset>
					))}
					{players.length < MAX_PLAYERS ? (
						<button
							type="button"
							onClick={() =>
								setPlayers((list) => [
									...list,
									{
										id: nextId.current++,
										name: "",
										handicap: "",
										tee: list[list.length - 1]?.tee ?? 0,
									},
								])
							}
							className={`h-12 rounded-full border text-label font-semibold text-pine-ink ${CONTROL}`}
						>
							+ {t.addPlayer}
						</button>
					) : null}
					<label className="flex flex-col gap-1 text-label font-semibold text-moss">
						{t.startHole}
						<select
							value={start}
							onChange={(e) => setStart(Number(e.target.value))}
							className={`${FIELD} h-12 px-3 text-body`}
						>
							{competition.holes.map((hole, i) => (
								<option key={hole.ref + String(i)} value={i}>
									{t.hole(holeLabel(hole.ref))}
								</option>
							))}
						</select>
					</label>
				</fieldset>
				<p className="text-footnote text-stone">{t.registerNote}</p>
				{error ? (
					<p role="alert" className="text-label text-flag-ink">
						{error}
					</p>
				) : null}
				<button
					type="submit"
					disabled={busy}
					className={`${CTA} disabled:opacity-60`}
				>
					{busy ? t.registering : t.register}
				</button>
			</form>
			{blocker.status === "blocked" ? (
				<ConfirmPanel
					title={t.leaveSignUpTitle}
					description={t.leaveSignUpMessage}
					confirmLabel={t.leave}
					cancelLabel={t.stay}
					onConfirm={blocker.proceed}
					onCancel={blocker.reset}
					className="fixed inset-x-4 bottom-28 z-20 mx-auto max-w-md bg-surface shadow-xl"
				/>
			) : null}
		</>
	);
}

/** Write one hole into the cached answers, so the card and the board move at
 *  once, also without a connection. */
function applyHole(
	store: OptimisticLocalStore,
	code: string,
	key: string,
	flightNumber: number,
	holeIndex: number,
	changes: HoleChange[],
) {
	const setHole = (flight: Flight): Flight => {
		const results = applyHoleChanges(
			flight.players.map((p) => p.results[holeIndex] ?? null),
			changes,
		);
		return {
			...flight,
			players: flight.players.map((p, i) => ({
				...p,
				results: p.results.map((r, h) => (h === holeIndex ? results[i] : r)),
			})),
		};
	};
	const mine = store.getQuery(api.competitions.myFlight, { code, key });
	if (mine)
		store.setQuery(api.competitions.myFlight, { code, key }, setHole(mine));
	const live = store.getQuery(api.competitions.live, { code });
	if (live) {
		store.setQuery(
			api.competitions.live,
			{ code },
			{
				...live,
				flights: live.flights.map((f: Flight) =>
					f.number === flightNumber ? setHole(f) : f,
				),
			},
		);
	}
}

function Card({
	competition,
	flight,
	code,
	flightKey,
}: {
	competition: LiveCompetition;
	flight: Flight;
	code: string;
	flightKey: string;
}) {
	const { t } = useLiveText();
	const navigate = useNavigate();
	const holes = competition.holes;
	const order = playOrder(flight.startHoleIndex, holes.length);
	const [holeIndex, setHoleIndex] = useState(() =>
		nextHoleIndex(flight.startHoleIndex, holes.length, flight.players),
	);
	const hole = holes[holeIndex];
	const [draft, setDraft] = useState<HoleResult[]>(() =>
		draftFor(flight, hole, holeIndex),
	);
	// Players changed on this hole, and those without a result when it opened
	// (their par is only accepted). See holeChanges.
	const [touched, setTouched] = useState<ReadonlySet<number>>(() => new Set());
	const [blank, setBlank] = useState(() => blankPlayers(flight, holeIndex));
	const [pending, setPending] = useState(0);
	const [finishing, setFinishing] = useState(false);
	// Failed saves by hole, so one failure does not hide another. The ref is
	// the current value for code that awaited.
	const [failed, setFailedState] = useState<Failures>(() => new Map());
	const failedRef = useRef<Failures>(failed);
	const setFailed = (update: (m: Failures) => Failures) => {
		failedRef.current = update(failedRef.current);
		setFailedState(failedRef.current);
	};
	const inflight = useRef(new Set<Promise<boolean>>());
	// Per hole and player, the newest save that set a score, so an older
	// save failing later does not bring back what a newer one replaced.
	const seq = useRef(0);
	const newestSet = useRef(new Map<number, Map<number, number>>());
	const offline = useOffline();
	// Bumped to call off a last-hole wait, so it does not navigate later.
	const finishRun = useRef(0);
	const mounted = useRef(true);
	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);
	const save = useMutation(api.competitions.saveHole).withOptimisticUpdate(
		(store, args) =>
			applyHole(
				store,
				code,
				flightKey,
				flight.number,
				args.holeIndex,
				args.changes,
			),
	);

	// Strokes changed here and not saved yet are a draft: Back, a reload or a
	// closed tab asks first. The leaderboard link sends them instead.
	const unsaved = useRef(false);
	// A failed save keeps its scores here for the retry, and a save on its
	// way may still fail: those count too. Offline, the leaderboard link
	// may leave with saves queued, which Convex sends on reconnect.
	const leaveQueued = useRef(false);
	unsaved.current =
		touched.size > 0 ||
		failed.size > 0 ||
		(pending > 0 && !leaveQueued.current);
	const blocker = useBlocker({
		shouldBlockFn: () => unsaved.current,
		enableBeforeUnload: () => unsaved.current,
		withResolver: true,
	});

	useEffect(() => {
		if (pending === 0) return;
		const warn = (e: BeforeUnloadEvent) => {
			e.preventDefault();
		};
		window.addEventListener("beforeunload", warn);
		return () => window.removeEventListener("beforeunload", warn);
	}, [pending]);

	// Moving to another hole sends what was changed here, so it is not lost.
	// An untouched par is not: the scorer has not looked at that hole yet.
	const goTo = (index: number) => {
		if (index === holeIndex) return;
		if (touched.size > 0)
			void send(holeIndex, holeChanges(draft, touched, new Set()));
		openHole(index);
	};
	const openHole = (index: number) => {
		setHoleIndex(index);
		setDraft(draftFor(flight, holes[index], index));
		setTouched(new Set());
		setBlank(blankPlayers(flight, index));
	};

	/** Resolves true once Convex has the hole. A hole that failed before
	 *  sends its failed changes too, so a later edit does not drop them. */
	const send = (index: number, latest: HoleChange[]): Promise<boolean> => {
		const changes = withFailed(
			failedRef.current.get(index)?.sent.map((s) => s.change),
			latest,
		);
		const mine = ++seq.current;
		const newest = newestSet.current.get(index) ?? new Map<number, number>();
		for (const c of changes) if (!c.ifEmpty) newest.set(c.player, mine);
		newestSet.current.set(index, newest);
		setPending((n) => n + 1);
		setFailed((m) => {
			const next = new Map(m);
			next.delete(index);
			return next;
		});
		const request: Promise<boolean> = save({
			code,
			key: flightKey,
			holeIndex: index,
			changes,
		})
			.then(() => true)
			.catch((err) => {
				setFailed((m) => {
					const sent = recordFailure(
						m.get(index)?.sent,
						changes,
						mine,
						newestSet.current.get(index) ?? new Map(),
					);
					const next = new Map(m);
					if (sent.length > 0)
						next.set(index, { sent, message: errorText(t, err) });
					return next;
				});
				return false;
			})
			.finally(() => {
				inflight.current.delete(request);
				setPending((n) => n - 1);
			});
		inflight.current.add(request);
		return request;
	};

	const step = order.indexOf(holeIndex);
	const last = step === order.length - 1;
	const submit = async () => {
		const changes = holeChanges(draft, touched, blank);
		if (!last) {
			void send(holeIndex, changes);
			openHole(order[step + 1]);
			return;
		}
		await sendAndLeave(changes);
	};

	/** Send this hole, wait for every save with the card locked, then open
	 *  the leaderboard, so no edit is lost and a failure stays here with its
	 *  retry. Offline there is no end to wait for: send and stay. */
	const sendAndLeave = async (changes: HoleChange[]) => {
		// Sent: a second press must not replay these over a later correction.
		setTouched(new Set());
		setBlank(new Set());
		if (offline) {
			void send(holeIndex, changes);
			return;
		}
		setFinishing(true);
		const run = ++finishRun.current;
		await send(holeIndex, changes);
		while (inflight.current.size > 0) await Promise.all([...inflight.current]);
		if (!mounted.current || run !== finishRun.current) return;
		setFinishing(false);
		if (failedRef.current.size === 0) {
			// Every save landed: leave without asking, before a render
			// catches the guard up.
			unsaved.current = false;
			navigate({ to: "/live/$code", params: { code } });
		}
	};

	// Offline, a save waits for the connection: unlock the card and let the
	// scorer leave rather than wait. Convex keeps the queued saves and sends
	// them on reconnect, also from the leaderboard.
	useEffect(() => {
		if (!offline) return;
		finishRun.current++;
		setFinishing(false);
	}, [offline]);

	const received = (playerIndex: number) => {
		const player = flight.players[playerIndex];
		if (competition.scoring === "gross") return 0;
		return strokesPerHole(holes, player.playingHandicap ?? 0)[holeIndex];
	};

	return (
		<div className="flex flex-col gap-4">
			<fieldset
				disabled={finishing}
				className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0"
			>
				<nav aria-label={t.holes} className="-mx-4 overflow-x-auto px-4">
					<ol className="flex gap-2 p-1">
						{order.map((i) => {
							const filled = flight.players.every(
								(p) => (p.results[i] ?? null) !== null,
							);
							const current = i === holeIndex;
							return (
								<li key={holes[i].ref + String(i)}>
									<button
										type="button"
										onClick={() => goTo(i)}
										aria-current={current ? "step" : undefined}
										aria-label={
											filled
												? t.holeFilled(holeLabel(holes[i].ref))
												: t.hole(holeLabel(holes[i].ref))
										}
										className={`flex size-10 items-center justify-center rounded-full border font-display text-label font-bold tabular-nums ${
											filled
												? "border-pine-fill bg-pine-fill text-cream"
												: `${CONTROL} text-moss`
										} ${current ? "ring-2 ring-pine-ink ring-offset-2 ring-offset-canvas" : ""}`}
									>
										{holeLabel(holes[i].ref)}
									</button>
								</li>
							);
						})}
					</ol>
				</nav>

				<div className="flex items-center justify-between">
					<button
						type="button"
						onClick={() =>
							goTo(order[(step - 1 + order.length) % order.length])
						}
						aria-label={t.prevHole}
						className={`size-11 rounded-full border text-title-sm text-moss ${CONTROL}`}
					>
						‹
					</button>
					<div className="text-center">
						<h2 className="font-display text-2xl font-bold text-ink">
							{t.hole(holeLabel(hole.ref))}
						</h2>
						<p className="text-label text-moss">
							{t.parSi(hole.par, hole.strokeIndex)}
						</p>
					</div>
					<button
						type="button"
						onClick={() => goTo(order[(step + 1) % order.length])}
						aria-label={t.nextHole}
						className={`size-11 rounded-full border text-title-sm text-moss ${CONTROL}`}
					>
						›
					</button>
				</div>

				<ul className="flex flex-col gap-3">
					{flight.players.map((player, i) => (
						<PlayerRow
							key={`${player.name}-${String(i)}`}
							t={t}
							name={player.name}
							hole={hole}
							received={received(i)}
							stableford={competition.format === "stableford"}
							result={draft[i]}
							onChange={(r) => {
								setDraft((d) => d.map((old, j) => (j === i ? r : old)));
								setTouched((s) => new Set(s).add(i));
							}}
						/>
					))}
				</ul>
			</fieldset>

			{[...failed].map(([index, failure]) => (
				<div
					key={index}
					role="alert"
					className="flex items-center gap-3 text-label text-flag-ink"
				>
					<span className="flex-1">
						{t.saveFailed(holeLabel(holes[index].ref))} {failure.message}
					</span>
					<button
						type="button"
						onClick={() =>
							void send(
								index,
								failure.sent.map((s) => s.change),
							)
						}
						disabled={finishing}
						className="font-semibold underline"
					>
						{t.retry}
					</button>
				</div>
			))}

			<button
				type="button"
				onClick={() => void submit()}
				disabled={finishing}
				className={`${CTA} disabled:opacity-60`}
			>
				{last ? t.saveBoard : t.saveNext(holeLabel(holes[order[step + 1]].ref))}
			</button>
			<p role="status" className="text-center text-footnote text-stone">
				{pending > 0 ? t.unsent(pending) : failed.size > 0 ? "" : t.allSent}
			</p>
			{/* Leaving with a save on its way would drop its retry, unless
			    offline, when the wait has no end in sight. */}
			{!offline && (finishing || pending > 0) ? null : (
				<Link
					to="/live/$code"
					params={{ code }}
					// Changes made here and not saved yet go out first, as with
					// the last hole's Save.
					onClick={(e) => {
						if (touched.size === 0) {
							// A failure still asks; queued saves may go along.
							if (failed.size === 0) {
								leaveQueued.current = true;
								unsaved.current = false;
							}
							return;
						}
						e.preventDefault();
						void sendAndLeave(holeChanges(draft, touched, new Set()));
					}}
					className="text-center text-label font-semibold text-pine-ink underline"
				>
					{t.viewBoard}
				</Link>
			)}
			{blocker.status === "blocked" ? (
				<ConfirmPanel
					title={t.leaveCardTitle}
					description={t.leaveCardMessage}
					confirmLabel={t.leave}
					cancelLabel={t.stay}
					onConfirm={blocker.proceed}
					onCancel={blocker.reset}
					className="fixed inset-x-4 bottom-28 z-20 mx-auto max-w-md bg-surface shadow-xl"
				/>
			) : null}
		</div>
	);
}

/** A change as part of the save numbered `seq`. */
export interface SentChange {
	change: HoleChange;
	seq: number;
}

type Failures = ReadonlyMap<number, { sent: SentChange[]; message: string }>;

/** Whether `newer` replaces `older` for one player: a par that only fills an
 *  empty hole never replaces a score the scorer entered. */
function replaces(older: HoleChange | undefined, newer: HoleChange): boolean {
	return !(newer.ifEmpty && older && !older.ifEmpty);
}

/** A failed hole's changes with a newer save's on top, per player. */
export function withFailed(
	failed: ReadonlyArray<HoleChange> | undefined,
	latest: ReadonlyArray<HoleChange>,
): HoleChange[] {
	const byPlayer = new Map((failed ?? []).map((c) => [c.player, c]));
	for (const c of latest)
		if (replaces(byPlayer.get(c.player), c)) byPlayer.set(c.player, c);
	return [...byPlayer.values()];
}

/**
 * A hole's failures after save `seq` failed with `changes`. A player a newer
 * save set (`newestSet`) is dropped: retrying would overwrite it. Against an
 * earlier failure, the newer save wins per player.
 */
export function recordFailure(
	existing: ReadonlyArray<SentChange> | undefined,
	changes: ReadonlyArray<HoleChange>,
	seq: number,
	newestSet: ReadonlyMap<number, number>,
): SentChange[] {
	const byPlayer = new Map((existing ?? []).map((s) => [s.change.player, s]));
	for (const change of changes) {
		if ((newestSet.get(change.player) ?? 0) > seq) continue;
		const mine = { change, seq };
		const old = byPlayer.get(change.player);
		if (!old) {
			byPlayer.set(change.player, mine);
			continue;
		}
		const [older, newer] = old.seq < seq ? [old, mine] : [mine, old];
		byPlayer.set(
			change.player,
			replaces(older.change, newer.change) ? newer : older,
		);
	}
	return [...byPlayer.values()];
}

/** Players without a result on a hole: the card shows them par. */
function blankPlayers(flight: Flight, holeIndex: number): ReadonlySet<number> {
	return new Set(
		flight.players.flatMap((p, i) =>
			(p.results[holeIndex] ?? null) === null ? [i] : [],
		),
	);
}

/**
 * What a save of the card means: the players changed here take their value;
 * a par shown on an empty hole only fills it; the rest are not sent, so a
 * score the organiser entered or cleared meanwhile stays.
 */
export function holeChanges(
	draft: ReadonlyArray<HoleResult>,
	touched: ReadonlySet<number>,
	blank: ReadonlySet<number>,
): HoleChange[] {
	return draft.flatMap((result, player): HoleChange[] =>
		touched.has(player)
			? [{ player, result }]
			: blank.has(player)
				? [{ player, result, ifEmpty: true }]
				: [],
	);
}

/** A hole's starting values: what is saved, else par for everyone. */
function draftFor(
	flight: Flight,
	hole: CompetitionHole,
	holeIndex: number,
): HoleResult[] {
	return flight.players.map((p) => p.results[holeIndex] ?? hole.par);
}

function PlayerRow({
	t,
	name,
	hole,
	received,
	stableford,
	result,
	onChange,
}: {
	t: LiveText;
	name: string;
	hole: CompetitionHole;
	received: number;
	stableford: boolean;
	result: HoleResult;
	onChange: (result: HoleResult) => void;
}) {
	const strokes = typeof result === "number" ? result : null;
	const pickedUp = result === "nr";
	const stepper = `size-12 rounded-full border text-title-sm font-bold text-ink disabled:opacity-40 ${CONTROL}`;
	return (
		<li className={`rounded-2xl border p-4 ${SURFACE}`}>
			<div className="flex items-center gap-3">
				<div className="min-w-0 flex-1">
					<p className="truncate font-semibold text-ink">{name}</p>
					<p className="text-footnote text-stone">
						{[
							received > 0 ? t.received(received) : null,
							stableford && !pickedUp && strokes !== null
								? t.pointsShort(stablefordPoints(hole, strokes, received))
								: null,
						]
							.filter(Boolean)
							.join(" · ") || "\u00a0"}
					</p>
				</div>
				{pickedUp ? (
					<p className="font-display text-row font-bold text-moss">
						{t.pickedUp}
					</p>
				) : (
					<div className="flex items-center gap-2">
						<button
							type="button"
							aria-label={t.fewer(name)}
							disabled={strokes !== null && strokes <= 1}
							onClick={() => onChange(Math.max(1, (strokes ?? hole.par) - 1))}
							className={stepper}
						>
							−
						</button>
						<output
							aria-live="polite"
							className="w-8 text-center font-display text-2xl font-bold text-ink tabular-nums"
						>
							{strokes ?? hole.par}
						</output>
						<button
							type="button"
							aria-label={t.more(name)}
							disabled={strokes !== null && strokes >= MAX_STROKES}
							onClick={() =>
								onChange(Math.min(MAX_STROKES, (strokes ?? hole.par) + 1))
							}
							className={stepper}
						>
							+
						</button>
					</div>
				)}
			</div>
			<button
				type="button"
				aria-pressed={pickedUp}
				onClick={() => onChange(pickedUp ? hole.par : "nr")}
				className="mt-2 text-label font-semibold text-pine-ink underline"
			>
				{pickedUp ? t.enterStrokes : t.pickedUp}
			</button>
		</li>
	);
}
