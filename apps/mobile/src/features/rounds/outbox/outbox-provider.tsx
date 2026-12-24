/**
 * The outbox in the signed-in shell (APP-1244): the account's queued writes,
 * whether a new write should queue, and the replay that sends them once
 * Convex is connected again. Mounted once, inside the session gate.
 */
import { holeLabel } from "@fairway/core/format";
import { useConvexConnectionState, useMutation } from "convex/react";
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
import { api } from "../../../convex/api";
import { useLiveQuery } from "../../../convex/query-cache";
import { useI18n } from "../../../i18n";
import { fmt } from "../../../i18n/core";
import { reportError, reportOutboxRejected } from "../../../monitoring/report";
import { useToast } from "../../../ui/toast";
import { classifyFailure } from "../../watch/round/watch-entry-runner";
import { type OutboxApi, OutboxContext } from "./outbox-context";
import { type OutboxEntry, operationId } from "./outbox-model";
import { type ReplayDeps, replayOutbox, reportOutcome } from "./outbox-replay";
import {
	appendEntry,
	changeEntries,
	readOutbox,
	removeEntry,
	subscribeOutbox,
	updateEntry,
} from "./outbox-store";

/** How long "Synced" stays after the outbox drains. */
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
	const saveHole = useMutation(api.rounds.saveHole);
	const setCurrentHole = useMutation(api.rounds.setCurrentHole);
	const markQueued = useMutation(api.shots.markQueued);
	const finish = useMutation(api.rounds.finish);
	// For the conflict toast's hole numbers; the round being played.
	const active = useLiveQuery(api.rounds.active, {});
	const activeRef = useRef(active);
	activeRef.current = active;

	const [sending, setSending] = useState(false);
	const [synced, setSynced] = useState(false);
	const [retryAt, setRetryAt] = useState(0);
	const failures = useRef(new Map<string, number>());
	const running = useRef(false);
	// Signed out or switched account mid-replay: the run ends, sending nothing.
	const mounted = useRef(true);
	useEffect(
		() => () => {
			mounted.current = false;
		},
		[],
	);

	/** One toast for the holes that kept another device's value. */
	const tellConflicts = useCallback(
		(lost: ReadonlyArray<{ roundId: string; holeIndex: number }>) => {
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
			if (named.length === 0) return;
			const holes =
				named.length > 1
					? `${named.slice(0, -1).join(", ")} ${t.outbox.and} ${named.at(-1)}`
					: named[0];
			toast.error(
				fmt(named.length > 1 ? t.outbox.conflictMany : t.outbox.conflict, {
					holes,
				}),
			);
		},
		[t, toast],
	);

	const headHeld = all[0]?.held === true;

	const notices = useMemo(
		(): Pick<
			ReplayDeps,
			"entries" | "change" | "onConflict" | "onRefused"
		> => ({
			entries: () => readOutbox(account),
			change: (changes) => changeEntries(account, changes),
			onConflict: (entry, conflicts) =>
				tellConflicts(conflicts.map((c) => ({ roundId: entry.roundId, ...c }))),
			onRefused: () => toast.error(t.outbox.refused),
		}),
		[account, tellConflicts, t, toast],
	);

	useEffect(() => {
		// A held head's live request is still out: wait for it to settle.
		if (
			!isWebSocketConnected ||
			all.length === 0 ||
			headHeld ||
			running.current
		) {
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
				case "finish":
					return finish({ roundId: entry.roundId, operationId: id });
			}
		};
		void replayOutbox({
			send,
			entries: () => (mounted.current ? readOutbox(account) : []),
			remove: (id) => removeEntry(account, id),
			failures: failures.current,
			change: notices.change,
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
				if (refusedAny) toast.error(t.outbox.refused);
				tellConflicts(lost);
			});
	}, [
		account,
		all.length,
		headHeld,
		isWebSocketConnected,
		retryAt,
		saveHole,
		setCurrentHole,
		markQueued,
		finish,
		notices,
		tellConflicts,
		t,
		toast,
	]);

	useEffect(() => {
		if (!synced) return;
		const timer = setTimeout(() => setSynced(false), SYNCED_MS);
		return () => clearTimeout(timer);
	}, [synced]);

	const value = useMemo<OutboxApi>(
		() => ({
			account,
			entries,
			connected: isWebSocketConnected,
			queueing: !isWebSocketConnected || all.length > 0,
			sending: sending && entries.length > 0,
			synced: synced && entries.length === 0,
			enqueue: (entry) => {
				const full = {
					...entry,
					id: entry.id ?? Crypto.randomUUID(),
					at: Date.now(),
				} as OutboxEntry;
				const added = appendEntry(account, full);
				if (added === "failed") {
					reportError(new Error("The outbox could not be stored."));
				}
				if (added !== "added") {
					toast.error(added === "full" ? t.outbox.full : t.outbox.notKept);
					return null;
				}
				if (!full.held) setSynced(false);
				return full.id;
			},
			update: (id, change) => updateEntry(account, id, change),
			settle: (id, result) => {
				const entry = readOutbox(account).find((e) => e.id === id);
				if (!entry || !removeEntry(account, id)) return false;
				reportOutcome(notices, entry, result);
				return true;
			},
		}),
		[
			all,
			account,
			entries,
			isWebSocketConnected,
			notices,
			sending,
			synced,
			t,
			toast,
		],
	);

	return (
		<OutboxContext.Provider value={value}>{children}</OutboxContext.Provider>
	);
}
