/**
 * The open-round reminder (APP-2062): scheduled four hours after the last
 * saved hole once the permission is granted, cancelled on finish, discard,
 * resume, sign-out or when Profile turns it off, and tied to its round.
 */
import { act, render, renderHook } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import Storage from "expo-sqlite/kv-store";
import { AppState, type AppStateStatus, Platform } from "react-native";
import { LocaleProvider } from "../../../i18n";
import {
	PREFERENCE_KEYS,
	readPreference,
} from "../../../prefs/local-preference";
import type { ActiveRound } from "../use-active-round";
import {
	allowRoundReminder,
	askReminderPermissionOnce,
	forgetRoundReminder,
	leavesHolesOpen,
	noteRoundResumed,
	REMINDER_DELAY_MS,
	REMINDER_ID,
	readReminderPermission,
	reminderOpeningDone,
	reminderTime,
	reminderUrl,
	requestReminderPermission,
	setRemindersOn,
	syncReminder,
	useReminderOpening,
} from "./round-reminder";
import { RoundReminderBridge } from "./round-reminder-bridge";
import { useRoundReminderOnPlay } from "./use-round-reminder-on-play";

const mockPush = jest.fn();
let mockPathname = "/";
let mockActive: ActiveRound | null | undefined;
// Play is in front for as long as it is mounted, unless a test says otherwise.
const mockFocus = jest.fn();
const focusWhileMounted = (effect: () => undefined | (() => void)) =>
	jest
		.requireActual<typeof import("react")>("react")
		.useEffect(effect, [effect]);
let mockSimulating = false;
const mockSetSimulating = jest.fn();
jest.mock("expo-router", () => ({
	useRouter: () => ({ push: mockPush }),
	usePathname: () => mockPathname,
	useFocusEffect: (effect: () => undefined | (() => void)) =>
		jest
			.requireActual<typeof import("react")>("react")
			.useEffect(effect, [effect]),
}));
jest.mock("../../simulation/mode/use-simulation-mode", () => ({
	useSimulationMode: () => ({
		simulating: mockSimulating,
		setSimulating: mockSetSimulating,
	}),
}));
jest.mock("../../../ui/confirm-dialog", () => ({
	useConfirm: () => jest.fn(async () => false),
}));
jest.mock("../../../convex/query-cache", () => ({
	useLiveQuery: () => mockActive,
}));
jest.mock("../../../monitoring/report", () => ({ reportError: jest.fn() }));

const N = jest.mocked(Notifications);
const HOUR = 60 * 60 * 1000;
const MIN = 60_000;
const NOW = Date.UTC(2026, 11, 23, 14, 0);
let clock = NOW;
const GRANTED = { granted: true, canAskAgain: true, status: "granted" };
const UNDETERMINED = {
	granted: false,
	canAskAgain: true,
	status: "undetermined",
};
type Permission = Awaited<ReturnType<typeof Notifications.getPermissionsAsync>>;

/** Three holes; `saved` holds the minutes ago each scored hole was saved. */
function round(
	saved: number[],
	extra: Partial<ActiveRound["round"]> = {},
	strokes = 5,
) {
	return {
		round: {
			_id: "round_1",
			format: "stroke",
			players: [{ name: "Eric" }],
			currentHoleIndex: saved.length,
			startHoleIndex: 0,
			...extra,
		},
		holes: [1, 2, 3].map((n) => ({ ref: String(n), par: 4, strokeIndex: n })),
		scores: saved.map((minutesAgo, holeIndex) => ({
			holeIndex,
			playerIndex: 0,
			strokes,
			_creationTime: NOW - minutesAgo * MIN,
		})),
	} as unknown as ActiveRound;
}

function scheduledAt(): number | undefined {
	const call = N.scheduleNotificationAsync.mock.calls.at(-1)?.[0];
	return (call?.trigger as { date: number } | undefined)?.date;
}

const tree = () => (
	<LocaleProvider>
		<RoundReminderBridge />
	</LocaleProvider>
);

/** Lets the queued native calls, a few promises deep, all run. */
async function settle() {
	for (let i = 0; i < 5; i++) {
		await act(() => new Promise<void>((resolve) => setImmediate(resolve)));
	}
}

async function mount() {
	const view = await render(tree());
	await settle();
	return {
		update: async () => {
			await view.rerender(tree());
			await settle();
		},
	};
}

/** The bridge scheduled nothing and cancelled the reminder. */
function expectCleared() {
	expect(N.cancelScheduledNotificationAsync).toHaveBeenCalledWith(REMINDER_ID);
	expect(N.dismissNotificationAsync).toHaveBeenCalledWith(REMINDER_ID);
	expect(N.scheduleNotificationAsync).not.toHaveBeenCalled();
}

function clearCalls() {
	N.scheduleNotificationAsync.mockClear();
	N.cancelScheduledNotificationAsync.mockClear();
	N.dismissNotificationAsync.mockClear();
}

beforeEach(async () => {
	jest.clearAllMocks();
	(Storage as unknown as { __clear: () => void }).__clear();
	clock = NOW;
	jest.spyOn(Date, "now").mockImplementation(() => clock);
	N.getPermissionsAsync.mockResolvedValue(GRANTED as Permission);
	await readReminderPermission();
	setRemindersOn(true);
	mockActive = undefined;
	mockSimulating = false;
	mockFocus.mockImplementation(focusWhileMounted);
	allowRoundReminder();
	reminderOpeningDone();
	mockPathname = "/";
});

afterEach(() => {
	jest.restoreAllMocks();
});

describe("reminderTime", () => {
	it("is four hours after the last saved hole", () => {
		expect(reminderTime(round([90, 30]), null, NOW)).toBe(
			NOW - 30 * MIN + REMINDER_DELAY_MS,
		);
	});

	it("is none after a resume, until a hole is saved after it", () => {
		const resumed = { roundId: "round_1", resumedAt: NOW - 10 * MIN };
		expect(reminderTime(round([90, 30]), resumed, NOW)).toBe(null);
		expect(reminderTime(round([90, 30, 5]), resumed, NOW)).toBe(
			NOW - 5 * MIN + REMINDER_DELAY_MS,
		);
	});

	it("counts an edited score from when it changed", () => {
		const edited = { roundId: "round_1", changedAt: NOW - 2 * MIN };
		expect(reminderTime(round([90, 30]), edited, NOW)).toBe(
			NOW - 2 * MIN + REMINDER_DELAY_MS,
		);
	});

	it("counts an edit made on another device from its server save time", () => {
		// Saved at 10:00, corrected elsewhere at 11:10 with this app closed:
		// nothing noted here, the row keeps `_creationTime` (APP-2090).
		const active = round([100]);
		active.scores[0] = { ...active.scores[0], updatedAt: NOW - 30 * MIN };
		expect(reminderTime(active, null, NOW)).toBe(
			NOW - 30 * MIN + REMINDER_DELAY_MS,
		);
	});

	it("falls back to when a row was made, for rows saved before `updatedAt`", () => {
		const active = round([100, 40]);
		active.scores[0] = { ...active.scores[0], updatedAt: NOW - 90 * MIN };
		expect(reminderTime(active, null, NOW)).toBe(
			NOW - 40 * MIN + REMINDER_DELAY_MS,
		);
	});

	it("is none after a resume later than the last server save", () => {
		const active = round([100]);
		active.scores[0] = { ...active.scores[0], updatedAt: NOW - 30 * MIN };
		const resumed = { roundId: "round_1", resumedAt: NOW - 10 * MIN };
		expect(reminderTime(active, resumed, NOW)).toBe(null);
		const before = { roundId: "round_1", resumedAt: NOW - 50 * MIN };
		expect(reminderTime(active, before, NOW)).toBe(
			NOW - 30 * MIN + REMINDER_DELAY_MS,
		);
	});

	it("ignores what was noted about another round", () => {
		const other = { roundId: "round_0", resumedAt: NOW };
		expect(reminderTime(round([30]), other, NOW)).toBe(
			NOW - 30 * MIN + REMINDER_DELAY_MS,
		);
	});

	it("is none for a practice round, a round with nothing to finish, or a time past", () => {
		expect(reminderTime(round([30], { simulated: true }), null, NOW)).toBe(
			null,
		);
		expect(reminderTime(round([]), null, NOW)).toBe(null);
		expect(reminderTime(round([5 * 60]), null, NOW)).toBe(null);
	});
});

describe("leavesHolesOpen", () => {
	it("is true only for a real round with holes scored and holes to go", () => {
		expect(leavesHolesOpen(round([30]))).toBe(true);
		expect(leavesHolesOpen(round([90, 60, 30]))).toBe(false);
		expect(leavesHolesOpen(round([]))).toBe(false);
		expect(leavesHolesOpen(round([30], { simulated: true }))).toBe(false);
	});
});

describe("RoundReminderBridge", () => {
	it("leaves the reminder alone while the round loads", async () => {
		await mount();
		expect(N.cancelScheduledNotificationAsync).not.toHaveBeenCalled();
		expect(N.scheduleNotificationAsync).not.toHaveBeenCalled();
	});

	it("schedules one reminder that opens this round's finish dialog", async () => {
		mockActive = round([30]);
		await mount();
		expect(N.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
		const request = N.scheduleNotificationAsync.mock.calls[0]?.[0];
		expect(request?.identifier).toBe(REMINDER_ID);
		expect(request?.content.data).toEqual({ url: reminderUrl("round_1") });
		expect(scheduledAt()).toBe(NOW - 30 * MIN + 4 * HOUR);
	});

	it("waits for the permission, then schedules once it is granted", async () => {
		N.getPermissionsAsync.mockResolvedValue(UNDETERMINED as Permission);
		await readReminderPermission();
		mockActive = round([30]);
		await mount();
		expect(N.scheduleNotificationAsync).not.toHaveBeenCalled();

		N.requestPermissionsAsync.mockResolvedValueOnce(GRANTED as Permission);
		await act(async () => {
			await askReminderPermissionOnce(async () => true, "Open round");
		});
		await settle();
		expect(scheduledAt()).toBe(NOW - 30 * MIN + 4 * HOUR);
	});

	it.each([["finished"], ["discarded"]])(
		"cancels it once the round is %s",
		async () => {
			mockActive = round([30]);
			const view = await mount();
			clearCalls();
			// Finishing and discarding both leave no active round.
			mockActive = null;
			await view.update();
			expectCleared();
		},
	);

	it("cancels it on resume, also after a relaunch, until the next hole is saved", async () => {
		mockActive = round([60]);
		const view = await mount();
		clearCalls();
		await act(async () => noteRoundResumed("round_1", NOW));
		await settle();
		expectCleared();

		// The resume is kept on the phone: a relaunch schedules nothing either.
		const kept = JSON.parse(
			readPreference(PREFERENCE_KEYS.roundReminderMarks) ?? "null",
		);
		expect(kept).toEqual({ roundId: "round_1", resumedAt: NOW });
		expect(reminderTime(round([60]), kept, NOW)).toBe(null);

		// The next hole, saved a minute after the resume.
		clock = NOW + MIN;
		mockActive = round([60, -1]);
		await view.update();
		expect(scheduledAt()).toBe(NOW + MIN + 4 * HOUR);
	});

	it("moves it when a score is edited, though no score is new", async () => {
		mockActive = round([60]);
		const view = await mount();
		clock = NOW + 5 * MIN;
		mockActive = round([60], {}, 6);
		await view.update();
		expect(scheduledAt()).toBe(NOW + 5 * MIN + 4 * HOUR);
	});

	it("keeps the server save time when an edit from elsewhere arrives late", async () => {
		// Saved at 10:00 (100 minutes ago), open in the app.
		const saved = round([100]);
		saved.scores[0] = { ...saved.scores[0], updatedAt: NOW - 100 * MIN };
		mockActive = saved;
		const view = await mount();
		// Corrected elsewhere at 11:10, seen here an hour later.
		clock = NOW + 30 * MIN;
		const edited = round([100], {}, 6);
		edited.scores[0] = { ...edited.scores[0], updatedAt: NOW - 30 * MIN };
		mockActive = edited;
		await view.update();
		expect(scheduledAt()).toBe(NOW - 30 * MIN + 4 * HOUR);
		expect(
			JSON.parse(readPreference(PREFERENCE_KEYS.roundReminderMarks) ?? "{}")
				.changedAt,
		).toBeUndefined();
	});

	it("schedules none for a late edit from before a resume", async () => {
		const saved = round([100]);
		saved.scores[0] = { ...saved.scores[0], updatedAt: NOW - 100 * MIN };
		mockActive = saved;
		const view = await mount();
		// Edited elsewhere 30 minutes ago; Play resumed 10 minutes ago.
		await act(async () => noteRoundResumed("round_1", NOW - 10 * MIN));
		await settle();
		clearCalls();
		const edited = round([100], {}, 6);
		edited.scores[0] = { ...edited.scores[0], updatedAt: NOW - 30 * MIN };
		mockActive = edited;
		await view.update();
		expect(N.scheduleNotificationAsync).not.toHaveBeenCalled();
	});

	it("schedules none, and cancels any, once Profile turned reminders off", async () => {
		mockActive = round([30]);
		await mount();
		clearCalls();
		await act(async () => setRemindersOn(false));
		await settle();
		expect(readPreference(PREFERENCE_KEYS.roundReminder)).toBe("off");
		expectCleared();
	});

	it("opens the scorecard to finish when the reminder is tapped", async () => {
		mockActive = round([30]);
		N.useLastNotificationResponse.mockReturnValue({
			actionIdentifier: Notifications.DEFAULT_ACTION_IDENTIFIER,
			notification: {
				date: NOW,
				request: {
					identifier: REMINDER_ID,
					content: { data: { url: reminderUrl("round_1") } },
				},
			},
		} as unknown as Notifications.NotificationResponse);
		const view = await mount();
		await view.update();
		expect(mockPush).toHaveBeenCalledTimes(1);
		expect(mockPush).toHaveBeenCalledWith("/scorecard?finish=round_1");
		expect(N.clearLastNotificationResponse).toHaveBeenCalled();
		expect(mockSetSimulating).not.toHaveBeenCalled();
		N.useLastNotificationResponse.mockReturnValue(undefined);
	});

	it("keeps the scorecard pending, however slow the launch, until it opens (APP-2135)", async () => {
		mockActive = round([30]);
		N.useLastNotificationResponse.mockReturnValue(tapped());
		await mount();
		N.useLastNotificationResponse.mockReturnValue(undefined);
		const pending = await renderHook(() => useReminderOpening());
		expect(pending.result.current).toBe(true);
		// A cold start that takes far longer than the old 5-second window.
		clock = NOW + 60_000;
		await settle();
		await pending.rerender({});
		expect(pending.result.current).toBe(true);
		// The scorecard mounted: the recovery may run again.
		await act(async () => reminderOpeningDone());
		expect(pending.result.current).toBe(false);
	});

	it("leaves nothing pending for a tap while the scorecard is already open", async () => {
		mockActive = round([30]);
		mockPathname = "/scorecard";
		N.useLastNotificationResponse.mockReturnValue(tapped());
		await mount();
		N.useLastNotificationResponse.mockReturnValue(undefined);
		expect(mockPush).toHaveBeenCalledWith("/scorecard?finish=round_1");
		const pending = await renderHook(() => useReminderOpening());
		expect(pending.result.current).toBe(false);
	});

	it("drops a pending scorecard on sign-out, so it holds nothing back", async () => {
		mockActive = round([30]);
		N.useLastNotificationResponse.mockReturnValue(tapped());
		await mount();
		N.useLastNotificationResponse.mockReturnValue(undefined);
		const pending = await renderHook(() => useReminderOpening());
		expect(pending.result.current).toBe(true);
		await act(async () => forgetRoundReminder());
		expect(pending.result.current).toBe(false);
	});

	it("leaves a practice round first, so the tap finishes the real round", async () => {
		mockActive = round([30]);
		mockSimulating = true;
		N.useLastNotificationResponse.mockReturnValue(tapped());
		await mount();
		expect(mockSetSimulating).toHaveBeenCalledWith(false);
		expect(mockPush).toHaveBeenCalledWith("/scorecard?finish=round_1");
		N.useLastNotificationResponse.mockReturnValue(undefined);
	});

	it("schedules nothing between a sign-out's forget and the next sign-in", async () => {
		mockActive = round([30]);
		const view = await mount();
		forgetRoundReminder();
		await settle();
		clearCalls();
		mockActive = round([30, -1]);
		await view.update();
		expect(N.scheduleNotificationAsync).not.toHaveBeenCalled();
	});
});

/** Play's reminder side, on the live round unless offline. */
function Play({ live = true }: { live?: boolean }) {
	useRoundReminderOnPlay(round([30]), live);
	return null;
}

function tapped() {
	return {
		actionIdentifier: Notifications.DEFAULT_ACTION_IDENTIFIER,
		notification: {
			date: NOW,
			request: {
				identifier: REMINDER_ID,
				content: { data: { url: reminderUrl("round_1") } },
			},
		},
	} as unknown as Notifications.NotificationResponse;
}

describe("useRoundReminderOnPlay", () => {
	const marks = () =>
		JSON.parse(readPreference(PREFERENCE_KEYS.roundReminderMarks) ?? "null");

	it("resumes on open, and again each time the app comes back to Play", async () => {
		let onChange: (state: AppStateStatus) => void = () => {};
		jest.spyOn(AppState, "addEventListener").mockImplementation((_, fn) => {
			onChange = fn as typeof onChange;
			return { remove: jest.fn() } as never;
		});
		await render(
			<LocaleProvider>
				<Play />
			</LocaleProvider>,
		);
		expect(marks()).toEqual({ roundId: "round_1", resumedAt: NOW });
		clock = NOW + HOUR;
		await act(async () => onChange("active"));
		expect(marks()).toEqual({ roundId: "round_1", resumedAt: NOW + HOUR });
	});

	it("is no resume when Play only regains focus, as after the score sheet", async () => {
		let refocus = () => {};
		mockFocus.mockImplementation((effect: () => undefined | (() => void)) => {
			refocus = () => {
				effect();
			};
		});
		await render(
			<LocaleProvider>
				<Play />
			</LocaleProvider>,
		);
		clock = NOW + HOUR;
		await act(async () => refocus());
		expect(marks()).toEqual({ roundId: "round_1", resumedAt: NOW });
	});

	it("resumes nothing offline", async () => {
		await render(
			<LocaleProvider>
				<Play live={false} />
			</LocaleProvider>,
		);
		expect(readPreference(PREFERENCE_KEYS.roundReminderMarks)).toBeFalsy();
	});
});

describe("syncReminder", () => {
	const content = { title: "t", body: "b", channel: "c" };

	it("never lets a slow schedule undo a later cancel", async () => {
		let release = () => {};
		N.cancelScheduledNotificationAsync.mockImplementationOnce(
			() =>
				new Promise<void>((resolve) => {
					release = resolve;
				}),
		);
		const scheduling = syncReminder(
			{ roundId: "round_1", at: NOW + HOUR },
			content,
		);
		const cancelling = syncReminder(null, content);
		await act(async () => {});
		release();
		await act(async () => {
			await Promise.all([scheduling, cancelling]);
		});
		const scheduled = N.scheduleNotificationAsync.mock.invocationCallOrder[0];
		const dismissed = N.dismissNotificationAsync.mock.invocationCallOrder[0];
		expect(scheduled).toBeDefined();
		expect(dismissed).toBeGreaterThan(scheduled ?? Number.POSITIVE_INFINITY);
	});

	it("forgets the round and its reminder on sign-out", async () => {
		noteRoundResumed("round_1", NOW);
		forgetRoundReminder();
		await act(async () => {});
		expect(readPreference(PREFERENCE_KEYS.roundReminderMarks)).toBe("");
		expect(N.cancelScheduledNotificationAsync).toHaveBeenCalledWith(
			REMINDER_ID,
		);
		expect(N.dismissNotificationAsync).toHaveBeenCalledWith(REMINDER_ID);
	});
});

describe("asking for the permission", () => {
	beforeEach(async () => {
		N.getPermissionsAsync.mockResolvedValue(UNDETERMINED as Permission);
		await readReminderPermission();
	});

	it("explains, then asks the system, once", async () => {
		const explain = jest.fn(async () => true);
		await expect(askReminderPermissionOnce(explain, "c")).resolves.toBe(true);
		await expect(askReminderPermissionOnce(explain, "c")).resolves.toBe(false);
		expect(explain).toHaveBeenCalledTimes(1);
		expect(N.requestPermissionsAsync).toHaveBeenCalledTimes(1);
	});

	it("never asks the system after 'Not now'", async () => {
		const explain = jest.fn(async () => false);
		await expect(askReminderPermissionOnce(explain, "c")).resolves.toBe(false);
		expect(N.requestPermissionsAsync).not.toHaveBeenCalled();
	});

	it("asks nothing when the system already answered", async () => {
		N.getPermissionsAsync.mockResolvedValue({
			granted: false,
			canAskAgain: false,
			status: "denied",
		} as Permission);
		const explain = jest.fn(async () => true);
		await expect(askReminderPermissionOnce(explain, "c")).resolves.toBe(false);
		expect(explain).not.toHaveBeenCalled();
		await expect(requestReminderPermission("c")).resolves.toBe("denied");
	});

	it("on Android, creates the channel before the prompt", async () => {
		const os = Platform.OS;
		Object.defineProperty(Platform, "OS", { value: "android" });
		try {
			await requestReminderPermission("Open round reminder");
		} finally {
			Object.defineProperty(Platform, "OS", { value: os });
		}
		expect(N.setNotificationChannelAsync).toHaveBeenCalledWith(
			"round-reminder",
			expect.objectContaining({ name: "Open round reminder" }),
		);
		expect(
			N.setNotificationChannelAsync.mock.invocationCallOrder[0],
		).toBeLessThan(
			N.requestPermissionsAsync.mock.invocationCallOrder[0] ??
				Number.NEGATIVE_INFINITY,
		);
	});
});
