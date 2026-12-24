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
import { replayOutbox } from "./outbox-replay";
import {
	appendEntry,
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
	const entries = useSyncExternalStore(subscribeOutbox, () =>
		readOutbox(account),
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

	const labels = useCallback(
		(entry: OutboxEntry, holeIndexes: readonly number[]) => {
			const round = activeRef.current;
			const named = [...new Set(holeIndexes)].map((index) =>
				round && round.round._id === entry.roundId && round.holes[index]
					? holeLabel(round.holes[index].ref)
					: String(index + 1),
			);
			return named.length > 1
				? `${named.slice(0, -1).join(", ")} ${t.outbox.and} ${named.at(-1)}`
				: (named[0] ?? "");
		},
		[t],
	);

	useEffect(() => {
		if (!isWebSocketConnected || entries.length === 0 || running.current) {
			return;
		}
		if (retryAt > Date.now()) {
			const timer = setTimeout(() => setRetryAt(0), retryAt - Date.now());
			return () => clearTimeout(timer);
		}
		running.current = true;
		setSending(true);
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
			entries: () => readOutbox(account),
			send,
			remove: (id) => removeEntry(account, id),
			failures: failures.current,
			onConflict: (entry, conflicts) => {
				const holes = labels(
					entry,
					conflicts.map((c) => c.holeIndex),
				);
				toast.error(
					fmt(
						conflicts.length > 1 ? t.outbox.conflictMany : t.outbox.conflict,
						{
							holes,
						},
					),
				);
			},
			onRefused: () => toast.error(t.outbox.refused),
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
				if (outcome === "drained") {
					setSynced(true);
				} else {
					setRetryAt(Date.now() + RETRY_MS);
				}
			})
			.catch(reportError)
			.finally(() => {
				running.current = false;
				setSending(false);
			});
	}, [
		account,
		entries.length,
		isWebSocketConnected,
		retryAt,
		saveHole,
		setCurrentHole,
		markQueued,
		finish,
		labels,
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
			queueing: !isWebSocketConnected || entries.length > 0,
			sending: sending && entries.length > 0,
			synced: synced && entries.length === 0,
			enqueue: (entry) => {
				const full = {
					...entry,
					id: entry.id ?? Crypto.randomUUID(),
					at: Date.now(),
				} as OutboxEntry;
				if (!appendEntry(account, full)) {
					toast.error(t.outbox.full);
					return null;
				}
				setSynced(false);
				return full.id;
			},
			update: (id, change) => updateEntry(account, id, change),
			remove: (id) => removeEntry(account, id),
		}),
		[account, entries, isWebSocketConnected, sending, synced, t, toast],
	);

	return (
		<OutboxContext.Provider value={value}>{children}</OutboxContext.Provider>
	);
}
