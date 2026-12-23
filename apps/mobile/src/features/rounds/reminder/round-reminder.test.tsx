/**
 * The open-round reminder (APP-2062): scheduled four hours after the last
 * saved hole, moved when the golfer resumes, and cancelled once the round is
 * finished or discarded, or reminders are turned off.
 */
import { act, render } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import { LocaleProvider } from "../../../i18n";
import {
	PREFERENCE_KEYS,
	readPreference,
} from "../../../prefs/local-preference";
import type { ActiveRound } from "../use-active-round";
import {
	askReminderPermissionOnce,
	leavesHolesOpen,
	noteRoundResumed,
	REMINDER_DELAY_MS,
	REMINDER_ID,
	REMINDER_URL,
	reminderTime,
	setRemindersOn,
} from "./round-reminder";
import { RoundReminderBridge } from "./round-reminder-bridge";

const mockPush = jest.fn();
let mockActive: ActiveRound | null | undefined;
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("../../../convex/query-cache", () => ({
	useLiveQuery: () => mockActive,
}));
jest.mock("../../../monitoring/report", () => ({ reportError: jest.fn() }));

const N = jest.mocked(Notifications);
const HOUR = 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 23, 14, 0);

/** Three holes; `saved` holds the minutes ago each scored hole was saved. */
function round(saved: number[], extra: Partial<ActiveRound["round"]> = {}) {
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
			strokes: 5,
			_creationTime: NOW - minutesAgo * 60_000,
		})),
	} as unknown as ActiveRound;
}

function scheduledAt(): number | undefined {
	const call = N.scheduleNotificationAsync.mock.calls.at(-1)?.[0];
	return (call?.trigger as { date: number } | undefined)?.date;
}

async function mount() {
	const view = await render(
		<LocaleProvider>
			<RoundReminderBridge />
		</LocaleProvider>,
	);
	await act(async () => {});
	return {
		update: async () => {
			await view.rerender(
				<LocaleProvider>
					<RoundReminderBridge />
				</LocaleProvider>,
			);
			await act(async () => {});
		},
	};
}

beforeEach(() => {
	jest.clearAllMocks();
	jest.useFakeTimers({ now: NOW, doNotFake: ["nextTick", "setImmediate"] });
	setRemindersOn(true);
	mockActive = undefined;
});

afterEach(() => {
	jest.useRealTimers();
});

describe("reminderTime", () => {
	it("is four hours after the last saved hole", () => {
		expect(reminderTime(round([90, 30]), undefined, NOW)).toBe(
			NOW - 30 * 60_000 + REMINDER_DELAY_MS,
		);
	});

	it("starts again when the golfer resumed after that", () => {
		const resumed = NOW - 10 * 60_000;
		expect(reminderTime(round([90, 30]), resumed, NOW)).toBe(
			resumed + REMINDER_DELAY_MS,
		);
	});

	it("is none for a practice round, a round with nothing to finish, or a time past", () => {
		expect(reminderTime(round([30], { simulated: true }), undefined, NOW)).toBe(
			null,
		);
		expect(reminderTime(round([]), undefined, NOW)).toBe(null);
		expect(reminderTime(round([5 * 60]), undefined, NOW)).toBe(null);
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

	it("schedules one reminder that opens the finish dialog", async () => {
		mockActive = round([30]);
		await mount();
		expect(N.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
		const request = N.scheduleNotificationAsync.mock.calls[0]?.[0];
		expect(request?.identifier).toBe(REMINDER_ID);
		expect(request?.content.data).toEqual({ url: REMINDER_URL });
		expect(scheduledAt()).toBe(NOW - 30 * 60_000 + 4 * HOUR);
	});

	it.each([
		["finished", null],
		["discarded", null],
	])("cancels it once the round is %s", async (_, after) => {
		mockActive = round([30]);
		const view = await mount();
		N.scheduleNotificationAsync.mockClear();
		N.cancelScheduledNotificationAsync.mockClear();
		// Finishing and discarding both leave no active round.
		mockActive = after;
		await view.update();
		expect(N.cancelScheduledNotificationAsync).toHaveBeenCalledWith(
			REMINDER_ID,
		);
		expect(N.scheduleNotificationAsync).not.toHaveBeenCalled();
	});

	it("cancels the pending reminder on resume and starts the four hours again", async () => {
		mockActive = round([60]);
		await mount();
		const first = scheduledAt();
		N.cancelScheduledNotificationAsync.mockClear();
		await act(async () => noteRoundResumed("round_1", NOW));
		expect(N.cancelScheduledNotificationAsync).toHaveBeenCalledWith(
			REMINDER_ID,
		);
		expect(scheduledAt()).toBe(NOW + 4 * HOUR);
		expect(scheduledAt()).not.toBe(first);
	});

	it("moves it when another hole is saved", async () => {
		mockActive = round([60]);
		const view = await mount();
		mockActive = round([60, 0]);
		await view.update();
		expect(scheduledAt()).toBe(NOW + 4 * HOUR);
	});

	it("schedules none, and cancels any, once Profile turned reminders off", async () => {
		mockActive = round([30]);
		await mount();
		N.scheduleNotificationAsync.mockClear();
		N.cancelScheduledNotificationAsync.mockClear();
		await act(async () => setRemindersOn(false));
		expect(readPreference(PREFERENCE_KEYS.roundReminder)).toBe("off");
		expect(N.cancelScheduledNotificationAsync).toHaveBeenCalledWith(
			REMINDER_ID,
		);
		expect(N.scheduleNotificationAsync).not.toHaveBeenCalled();
	});

	it("opens the finish dialog when the reminder is tapped", async () => {
		mockActive = round([30]);
		N.useLastNotificationResponse.mockReturnValue({
			actionIdentifier: Notifications.DEFAULT_ACTION_IDENTIFIER,
			notification: {
				date: NOW,
				request: {
					identifier: REMINDER_ID,
					content: { data: { url: REMINDER_URL } },
				},
			},
		} as unknown as Notifications.NotificationResponse);
		const view = await mount();
		await view.update();
		expect(mockPush).toHaveBeenCalledTimes(1);
		expect(mockPush).toHaveBeenCalledWith(REMINDER_URL);
		expect(N.clearLastNotificationResponse).toHaveBeenCalled();
		N.useLastNotificationResponse.mockReturnValue(undefined);
	});
});

describe("askReminderPermissionOnce", () => {
	beforeEach(() => {
		require("expo-sqlite/kv-store").default.__clear();
	});

	it("explains, then asks the system, once", async () => {
		const explain = jest.fn(async () => true);
		await expect(askReminderPermissionOnce(explain)).resolves.toBe(true);
		await expect(askReminderPermissionOnce(explain)).resolves.toBe(false);
		expect(explain).toHaveBeenCalledTimes(1);
		expect(N.requestPermissionsAsync).toHaveBeenCalledTimes(1);
	});

	it("never asks the system after 'Not now'", async () => {
		const explain = jest.fn(async () => false);
		await expect(askReminderPermissionOnce(explain)).resolves.toBe(false);
		expect(N.requestPermissionsAsync).not.toHaveBeenCalled();
	});

	it("asks nothing when the system already answered", async () => {
		N.getPermissionsAsync.mockResolvedValueOnce({
			granted: false,
			canAskAgain: false,
			status: "denied",
		} as Awaited<ReturnType<typeof Notifications.getPermissionsAsync>>);
		const explain = jest.fn(async () => true);
		await expect(askReminderPermissionOnce(explain)).resolves.toBe(false);
		expect(explain).not.toHaveBeenCalled();
	});
});
