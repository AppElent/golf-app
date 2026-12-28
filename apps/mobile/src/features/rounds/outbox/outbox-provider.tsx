/**
 * The outbox in the signed-in shell (APP-1244): the account's queued writes,
 * whether a new write should queue, and the replay that sends them once
 * Convex is connected again. Mounted once, inside the session gate.
 */
import { holeLabel } from "@fairway/core/format";
import {
	useConvex,
	useConvexAuth,
	useConvexConnectionState,
	useMutation,
} from "convex/react";
import * as Crypto from "expo-crypto";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { api, type Id } from "../../../convex/api";
import { useLiveQuery } from "../../../convex/query-cache";
import { useI18n } from "../../../i18n";
import { fmt } from "../../../i18n/core";
import { reportError, reportOutboxRejected } from "../../../monitoring/report";
import { useToast } from "../../../ui/toast";
import { classifyFailure } from "../../watch/round/watch-entry-runner";
import { type OutboxApi, OutboxContext } from "./outbox-context";
import {
	clubEntryId,
	isClubOf,
	type OutboxEntry,
	operationId,
} from "./outbox-model";
import {
	outcomeChanges,
	type ReplayDeps,
	replayOutbox,
	reportOutcome,
	type SendResult,
} from "./outbox-replay";
import {
	appendEntry,
	readOutbox,
	releaseHold,
	settleEntry,
	subscribeOutbox,
	updateEntry,
} from "./outbox-store";

/** How long "Synced" stays after the outbox drains or a waiting finish lands. */
export const SYNCED_MS = 2000;

/** A server fault holds the replay this long before it tries again. */
const RETRY_MS = 30_000;

export function OutboxProvider({
	account,
	children,
}: {
	account: string;
	children: ReactNode;
}) {
	const { t } = useI18n();
	const toast = useToast();
	const all = useSyncExternalStore(subscribeOutbox, () => readOutbox(account));
	// A held entry's live request is still out: not waiting yet.
	const entries = useMemo(
		() => (all.some((entry) => entry.held) ? all.filter((e) => !e.held) : all),
		[all],
	);
	const { isWebSocketConnected } = useConvexConnectionState();
	// Convex signed out by a token it could not refresh in time: the server
	// would see no user, so writes wait as they do offline.
	const { isAuthenticated } = useConvexAuth();
	const up = isWebSocketConnected && isAuthenticated;
	const authenticated = useRef(isAuthenticated);
	authenticated.current = isAuthenticated;
	const convex = useConvex();
	const saveHole = useMutation(api.rounds.saveHole);
	const setCurrentHole = useMutation(api.rounds.setCurrentHole);
	const markQueued = useMutation(api.shots.markQueued);
	const finish = useMutation(api.rounds.finish);
	const setClub = useMutation(api.shots.setClub);
	// For the conflict toast's hole numbers; the round being played.
	const active = useLiveQuery(api.rounds.active, {});
	const activeRef = useRef(active);
	activeRef.current = active;

	const [sending, setSending] = useState(false);
	const [synced, setSynced] = useState(false);
	// The round whose waiting finish just landed (APP-2163), by replay or by
	// a late live answer: round detail confirms it even when it mounts after
	// the drain. In memory only, cleared with "Synced".
	const [justSettled, setJustSettled] = useState<string | null>(null);
	const [retryAt, setRetryAt] = useState(0);
	const failures = useRef(new Map<string, number>());
	// Marks stored in this run, by entry id: a club picked after its mark
	// settled goes to its shot.
	const shots = useRef(
		new Map<string, { shotId: Id<"shots">; roundId: Id<"rounds"> }>(),
	);
	const running = useRef(false);
	// Signed out or switched account mid-replay: the run ends, sending nothing.
	const mounted = useRef(true);
	useEffect(
		() => () => {
			mounted.current = false;
		},
		[],
	);

	/**
	 * One toast for the holes that kept another device's value and for writes
	 * refused: the toast holds one message, so both go in it.
	 */
	const tell = useCallback(
		(
			lost: ReadonlyArray<{ roundId: string; holeIndex: number }>,
			refused: boolean,
		) => {
			const round = activeRef.current;
			const named = [
				...new Set(
					lost.map(({ roundId, holeIndex }) =>
						round && round.round._id === roundId && round.holes[holeIndex]
							? holeLabel(round.holes[holeIndex].ref)
							: String(holeIndex + 1),
					),
				),
			];
			const holes =
				named.length > 1
					? `${named.slice(0, -1).join(", ")} ${t.outbox.and} ${named.at(-1)}`
					: named[0];
			const parts = [
				...(named.length > 0
					? [
							fmt(
								named.length > 1 ? t.outbox.conflictMany : t.outbox.conflict,
								{ holes },
							),
						]
					: []),
				...(refused ? [t.outbox.refused] : []),
			];
			if (parts.length > 0) toast.error(parts.join(" "));
		},
		[t, toast],
	);

	const headHeld = all[0]?.held === true;

	/**
	 * Settles `id` in one write. A stored mark with a picked club leaves a
	 * `club` entry in its place, in that same write, so an app kill cannot
	 * lose the club.
	 */
	const settle = useCallback(
		(
			id: string,
			changes?: ReadonlyMap<string, OutboxEntry | null>,
			result?: SendResult,
		) => {
			const entry = readOutbox(account).find((e) => e.id === id);
			if (!entry) return false;
			const all = new Map(changes);
			const shotId = result?.shotId as Id<"shots"> | undefined;
			if (entry.kind === "mark" && shotId) {
				shots.current.set(id, { shotId, roundId: entry.roundId });
				if (entry.club !== undefined) {
					all.set(id, {
						id: clubEntryId(id, Crypto.randomUUID()),
						at: Date.now(),
						roundId: entry.roundId,
						kind: "club",
						args: { shotId, club: entry.club },
					});
				}
			}
			if (settleEntry(account, id, all) === null) return false;
			// A held finish answered in time never waited; a rejected one
			// (no result) or one for a deleted round left nothing to confirm.
			if (
				entry.kind === "finish" &&
				!entry.held &&
				result &&
				result.refused !== "gone"
			) {
				setJustSettled(entry.roundId);
			}
			return true;
		},
		[account],
	);

	const notices = useMemo(
		(): Pick<ReplayDeps, "onConflict" | "onRefused"> => ({
			onConflict: (entry, conflicts) =>
				tell(
					conflicts.map((c) => ({ roundId: entry.roundId, ...c })),
					false,
				),
			onRefused: () => tell([], true),
		}),
		[tell],
	);

	useEffect(() => {
		// A held head's live request is still out: wait for it to settle.
		if (!up || all.length === 0 || headHeld || running.current) {
			return;
		}
		if (retryAt > Date.now()) {
			const timer = setTimeout(() => setRetryAt(0), retryAt - Date.now());
			return () => clearTimeout(timer);
		}
		running.current = true;
		setSending(true);
		const lost: { roundId: string; holeIndex: number }[] = [];
		let refusedAny = false;
		const send = (entry: OutboxEntry) => {
			const id = operationId(entry);
			switch (entry.kind) {
				case "saveHole":
					return saveHole({
						roundId: entry.roundId,
						...entry.args,
						operationId: id,
					});
				case "setCurrentHole":
					return setCurrentHole({
						roundId: entry.roundId,
						...entry.args,
						operationId: id,
					});
				case "mark":
					return markQueued({
						roundId: entry.roundId,
						...entry.args,
						operationId: id,
					});
				case "club":
					return setClub(entry.args).then(() => ({}));
				case "finish":
					return finish({ roundId: entry.roundId, operationId: id });
			}
		};
		void replayOutbox({
			send,
			entries: () => (mounted.current ? readOutbox(account) : []),
			settle,
			failures: failures.current,
			// The toast holds one message: told once, when the run ends.
			onConflict: (entry, conflicts) => {
				for (const c of conflicts) lost.push({ roundId: entry.roundId, ...c });
			},
			onRefused: () => {
				refusedAny = true;
			},
			onRejected: (entry, error) => {
				const failure = classifyFailure(error);
				reportOutboxRejected(
					entry.kind,
					failure.kind === "deterministic" ? failure.errorClass : "repeated",
				);
				toast.error(t.outbox.rejected);
			},
		})
			.then((outcome) => {
				if (outcome === "drained") setSynced(true);
				else if (outcome === "stopped") setRetryAt(Date.now() + RETRY_MS);
			})
			.catch(reportError)
			.finally(() => {
				running.current = false;
				setSending(false);
				tell(lost, refusedAny);
			});
	}, [
		account,
		all.length,
		headHeld,
		up,
		retryAt,
		saveHole,
		setCurrentHole,
		markQueued,
		finish,
		setClub,
		settle,
		tell,
		t,
		toast,
	]);

	useEffect(() => {
		if (!synced) return;
		const timer = setTimeout(() => setSynced(false), SYNCED_MS);
		return () => clearTimeout(timer);
	}, [synced]);

	useEffect(() => {
		if (justSettled === null) return;
		const timer = setTimeout(() => setJustSettled(null), SYNCED_MS);
		return () => clearTimeout(timer);
	}, [justSettled]);

	const value = useMemo<OutboxApi>(
		() => ({
			account,
			entries,
			connected: isWebSocketConnected,
			queueing: !up || all.length > 0,
			sending: sending && entries.length > 0,
			synced: synced && entries.length === 0,
			justSettled,
			admit: (entry, options) => {
				// Read now, not from the last render: a write admitted after a
				// suspended confirm must not overtake one queued meanwhile.
				const live =
					!options?.queue &&
					authenticated.current &&
					convex.connectionState().isWebSocketConnected &&
					readOutbox(account).length === 0;
				const full = {
					...entry,
					id: entry.id ?? Crypto.randomUUID(),
					at: Date.now(),
					...(live ? { held: true } : {}),
				} as OutboxEntry;
				const added = appendEntry(account, full);
				if (added === "failed") {
					reportError(new Error("The outbox could not be stored."));
				}
				if (added !== "added") {
					// Live, it can still go as before; queued, it is lost: say so.
					if (!live) {
						toast.error(added === "full" ? t.outbox.full : t.outbox.notKept);
					}
					return { live, id: null };
				}
				if (!live) setSynced(false);
				return { live, id: full.id };
			},
			release: (id) => releaseHold(account, id),
			pickClub: (id, club) => {
				const waiting = readOutbox(account).find(
					(e) => (e.id === id && e.kind === "mark") || isClubOf(e, id),
				);
				// The disk refused the pick: the earlier choice stays, and the
				// golfer hears this one was not kept.
				const kept = (stored: boolean) => {
					if (!stored) {
						reportError(new Error("The outbox could not be stored."));
						toast.error(t.outbox.notKept);
					}
					return "pending" as const;
				};
				if (waiting?.kind === "mark") {
					return kept(
						updateEntry(account, waiting.id, (e) => ({ ...e, club })),
					);
				}
				// A new id: the answer to the pick in flight leaves this one.
				const fresh = clubEntryId(id, Crypto.randomUUID());
				if (waiting?.kind === "club") {
					return kept(
						updateEntry(account, waiting.id, (e) =>
							e.kind === "club"
								? { ...e, id: fresh, args: { ...e.args, club } }
								: e,
						),
					);
				}
				// Stored already: the club waits on disk until Convex has it.
				const stored = shots.current.get(id);
				if (!stored) return null;
				const added = appendEntry(account, {
					id: fresh,
					at: Date.now(),
					roundId: stored.roundId,
					kind: "club",
					args: { shotId: stored.shotId, club },
				});
				if (added === "added") {
					setSynced(false);
					return "pending";
				}
				// Not kept: live only when nothing waits and Convex is there,
				// as for any write; otherwise the golfer hears it was lost.
				if (added === "failed") {
					reportError(new Error("The outbox could not be stored."));
				}
				const live =
					authenticated.current &&
					convex.connectionState().isWebSocketConnected &&
					readOutbox(account).length === 0;
				if (live) return stored.shotId;
				toast.error(added === "full" ? t.outbox.full : t.outbox.notKept);
				return "pending";
			},
			settle: (id, result) => {
				const entries = readOutbox(account);
				const entry = entries.find((e) => e.id === id);
				if (!entry) return false;
				if (!settle(id, outcomeChanges(entries, entry, result), result)) {
					return false;
				}
				reportOutcome(notices, entry, result);
				return true;
			},
			tellConflicts: (roundId, conflicts) =>
				tell(
					conflicts.map((c) => ({ roundId, ...c })),
					false,
				),
		}),
		[
			all,
			account,
			convex,
			entries,
			isWebSocketConnected,
			justSettled,
			up,
			notices,
			sending,
			settle,
			synced,
			t,
			tell,
			toast,
		],
	);

	return (
		<OutboxContext.Provider value={value}>{children}</OutboxContext.Provider>
	);
}
