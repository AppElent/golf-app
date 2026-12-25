/**
 * With "GPS while locked" off nothing would update the activity while locked,
 * so Play doesn't set a hole at all (stale distances mislead).
 *
 * iOS only, best effort: every call swallows its errors (a refused start is
 * reported), and the module state lives as long as the JS runtime does.
 */
import type { LatLng } from "@fairway/core/geo";
import { greenNumbers, type HoleAnchors } from "@fairway/core/hole-view";
import type { LiveActivity } from "expo-widgets";
import { Platform } from "react-native";
import { reportLiveCardRefused } from "../../../monitoring/report";
import type { HoleActivityProps } from "./hole-activity";

// Importing the widget constructs its iOS-only native factory. Load it only
// after the platform checks, so Android can start even without that module.
function holeActivity() {
	const widget: typeof import("./hole-activity") = require("./hole-activity");
	return widget.default;
}

export type LiveHole = {
	anchors: HoleAnchors;
	/** Everything but the three distances, already formatted. */
	props: Omit<HoleActivityProps, "front" | "center" | "back" | "playsLike">;
	/** Recompute for each fix, including while locked. */
	playsLike?: (position: LatLng) => string | undefined;
	/** Meters → the number shown ("152"). */
	format: (meters: number) => string;
	/** Opened when the activity is tapped. */
	url: string;
	/** False for a fix away from this hole: those would mislead. */
	accepts: (position: LatLng) => boolean;
};

let hole: LiveHole | null = null;
let activity: LiveActivity<HoleActivityProps> | null = null;
let lastShown = "";
let lastHole = "";
let lastAt = 0;
let lastPosition: LatLng | null = null;
let trailing: ReturnType<typeof setTimeout> | null = null;
/** Abandons running now; no activity while there is one. */
let abandons = 0;

/** Fewer than this between updates only when the hole changes. */
const MIN_INTERVAL_MS = 2000;

const supported = () => Platform.OS === "ios";

type FixSource = "foreground" | "background";

/**
 * The hole being played, or null to end the activity. Called again with the
 * same hole when its props change (a hole scored): that shows at once.
 */
export function setLiveHole(next: LiveHole | null) {
	if (!supported()) return;
	if (!next) {
		hole = null;
		// A fix from this round must not seed the next one (another course).
		lastPosition = null;
		void endActivity();
		return;
	}
	hole = next;
	if (lastPosition && next.accepts(lastPosition)) show(lastPosition, "hole");
}

/**
 * Runs `abandon` with the activity ended: a tap on it would open Play on a
 * round whose new scores are lost. When it fails, the hole Play set comes back
 * on the next fix; when it succeeds, that hole is gone with its round.
 */
export async function withoutLiveHole<T>(
	abandon: () => Promise<T>,
): Promise<T> {
	abandons++;
	if (supported()) {
		lastPosition = null;
		void endActivity();
	}
	try {
		const result = await abandon();
		hole = null;
		return result;
	} finally {
		abandons--;
	}
}

export function liveHolePosition(position: LatLng, source: FixSource) {
	if (!supported() || abandons > 0) return;
	if (hole && !hole.accepts(position)) return;
	lastPosition = position;
	if (hole) show(position, source);
}

function show(position: LatLng, trigger: FixSource | "hole") {
	const current = hole;
	if (!current) return;
	const numbers = greenNumbers(position, current.anchors);
	const props: HoleActivityProps = {
		...current.props,
		playsLike: current.playsLike?.(position),
		front: current.format(numbers.front),
		center: current.format(numbers.center),
		back: current.format(numbers.back),
	};
	// iOS starts activities only from the foreground.
	if (!activity && trigger === "background") return;
	const key = JSON.stringify(props);
	const now = Date.now();
	if (key === lastShown) return;
	if (
		activity &&
		trigger !== "hole" &&
		now - lastAt < MIN_INTERVAL_MS &&
		props.hole === lastHole
	) {
		// Throttled, not dropped: the last fix still lands once the interval
		// is over, even when no newer one follows (standing at the ball).
		if (!trailing)
			trailing = setTimeout(
				() => {
					trailing = null;
					if (lastPosition) show(lastPosition, trigger);
				},
				MIN_INTERVAL_MS - (now - lastAt),
			);
		return;
	}
	lastShown = key;
	lastHole = props.hole;
	lastAt = now;
	try {
		if (activity) {
			void activity.update(props).catch(() => {});
		} else {
			// One left running by an earlier launch is taken over rather than
			// doubled.
			const existing = adopt();
			if (existing) void existing.update(props).catch(() => {});
			activity = existing ?? start(props, current.url);
			// Refused: the next fix tries again, even with the same distances.
			if (!activity) lastShown = "";
		}
	} catch {
		activity = null;
	}
}

/** What expo-widgets throws when the user has Live Activities off. */
const SWITCHED_OFF = "ERR_LIVE_ACTIVITIES_NOT_SUPPORTED";

function start(
	props: HoleActivityProps,
	url: string,
): LiveActivity<HoleActivityProps> | null {
	try {
		return holeActivity().start(props, url);
	} catch (error) {
		const reason = errorClass(error);
		if (reason !== SWITCHED_OFF) reportLiveCardRefused(reason);
		return null;
	}
}

/** The native error's code, which names its class; never its message. */
function errorClass(error: unknown): string {
	if (!(error instanceof Error)) return "unknown";
	const { code } = error as Error & { code?: unknown };
	return typeof code === "string" ? code : error.name;
}

/** Running activities from an earlier launch: keep the first, end the rest. */
function adopt(): LiveActivity<HoleActivityProps> | null {
	try {
		const [first, ...rest] = holeActivity().getInstances();
		for (const extra of rest) void extra.end("immediate").catch(() => {});
		return first ?? null;
	} catch {
		return null;
	}
}

async function endActivity() {
	if (trailing) clearTimeout(trailing);
	trailing = null;
	const current = activity ?? adopt();
	activity = null;
	lastShown = "";
	lastHole = "";
	try {
		await current?.end("immediate");
	} catch {
		// Already gone.
	}
}
