/**
 * Opt-in "GPS while locked". The task's positions keep the receiver awake (so
 * the fix is warm when the screen comes back) and feed the Lock Screen's Live
 * Activity. If the app was killed with Play open, the first update after the OS
 * relaunches it finds no Play tracking and stops them.
 */
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { useEffect } from "react";
import { liveHolePosition, setLiveHole } from "../../live/hole/live-hole";
import { fixReading } from "../location-fix";
import { recordFixes } from "../trace/trace-recorder";
import {
	forgetAlwaysAskedIfReset,
	onAlwaysMissing,
} from "./background-location-preference";

const TASK = "fairway-background-location";

void forgetAlwaysAskedIfReset();

// Here, not only in Play: a card from before a restart is still there when the
// app opens on another screen, and nothing updates it.
onAlwaysMissing(() => setLiveHole(null));

/** Whether a Play screen is tracking in this JS runtime. */
let playing = false;

// Must run at module scope (app entry imports this file) so the OS can wake
// the JS runtime into a defined task.
if (!TaskManager.isTaskDefined(TASK)) {
	TaskManager.defineTask<{ locations?: Location.LocationObject[] }>(
		TASK,
		async ({ data }) => {
			if (!playing) {
				await stop();
				return;
			}
			recordFixes(data?.locations ?? [], "background");
			const last = data?.locations?.at(-1);
			if (last) {
				liveHolePosition(fixReading(last).position, "background");
			}
		},
	);
}

/** What tracking should do now; null is off. */
let wanted: Location.LocationTaskOptions | null = null;
let settled: Promise<void> = Promise.resolve();

/**
 * One native call at a time, and only the latest choice: switched off and on
 * again, a slow stop must not end the tracking that came after it.
 */
function track(options: Location.LocationTaskOptions | null) {
	wanted = options;
	settled = settled.then(async () => {
		if (wanted !== options) return;
		await (options ? start(options) : stop());
	});
}

/**
 * Runs background updates while the calling screen (Play) is mounted and "GPS
 * while locked" is active; a change during a round starts or stops them at once.
 */
export function useBackgroundLocationWhilePlaying(
	notification: { title: string; body: string },
	{ enabled, active }: { enabled: boolean; active: boolean },
) {
	const { title, body } = notification;
	useEffect(() => {
		if (!enabled || !active) return;
		playing = true;
		track({
			accuracy: Location.Accuracy.High,
			distanceInterval: 5,
			pausesUpdatesAutomatically: false,
			activityType: Location.ActivityType.Fitness,
			showsBackgroundLocationIndicator: true,
			foregroundService: {
				notificationTitle: title,
				notificationBody: body,
			},
		});
		return () => {
			playing = false;
			track(null);
		};
	}, [title, body, enabled, active]);
}

async function start(options: Location.LocationTaskOptions) {
	try {
		const { granted } = await Location.getBackgroundPermissionsAsync();
		if (granted) await Location.startLocationUpdatesAsync(TASK, options);
	} catch {
		// Best effort: the foreground watch still works.
	}
}

async function stop() {
	try {
		if (await Location.hasStartedLocationUpdatesAsync(TASK)) {
			await Location.stopLocationUpdatesAsync(TASK);
		}
	} catch {
		// Already stopped.
	}
}
