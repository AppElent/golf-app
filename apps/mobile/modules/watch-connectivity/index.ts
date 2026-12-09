/**
 * The JavaScript face of the local WatchConnectivity module (APP-1106). iOS
 * only; elsewhere, and in a build without the module, every call reports
 * `unsupported` and sends nothing. The round context and the watch's messages
 * are built and read in `src/features/watch/round/`.
 */
import {
	type EventSubscription,
	type NativeModule,
	requireOptionalNativeModule,
} from "expo";

export type WatchState =
	| { supported: false }
	| {
			supported: true;
			activated: boolean;
			paired: boolean;
			watchAppInstalled: boolean;
			reachable: boolean;
			/** A context waits for the session, a paired watch or the watch app. */
			pending: boolean;
			lastError?: string;
	  };

/** How the phone answers one message from the watch's outbox. */
export type WatchReply = "saved" | "rejected" | "retry";

export type WatchMessageEvent = { id: string; message: Record<string, unknown> };

type Events = {
	onStateChange: (state: WatchState) => void;
	onMessage: (event: WatchMessageEvent) => void;
};

declare class FairwayWatchConnectivity extends NativeModule<Events> {
	updateContext(context: Record<string, unknown>): Promise<"sent" | "queued">;
	reply(id: string, result: WatchReply, rev?: number): void;
	getState(): WatchState;
}

const native = requireOptionalNativeModule<FairwayWatchConnectivity>(
	"FairwayWatchConnectivity",
);

/** Hands the watch its round. `'queued'` goes out by itself later. */
export async function updateWatchContext(
	context: Record<string, unknown>,
): Promise<"sent" | "queued" | "unsupported"> {
	if (!native) return "unsupported";
	return await native.updateContext(context);
}

export function getWatchState(): WatchState {
	return native?.getState() ?? { supported: false };
}

/** Each message gets exactly one `reply`, or the module answers "retry". */
export function addWatchMessageListener(
	listener: (event: WatchMessageEvent) => void,
): EventSubscription | null {
	return native?.addListener("onMessage", listener) ?? null;
}

/**
 * `rev` comes with "saved": the phone's context revision once the save
 * resolved (`src/features/watch/round/watch-context-rev.ts`).
 */
export function replyToWatch(id: string, result: WatchReply, rev?: number) {
	if (rev === undefined) native?.reply(id, result);
	else native?.reply(id, result, rev);
}

export const watchSupported = () => native !== null;
