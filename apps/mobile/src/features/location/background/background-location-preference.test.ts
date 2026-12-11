import * as Location from "expo-location";
import { AppState, type AppStateStatus } from "react-native";
import {
	PREFERENCE_KEYS,
	readPreference,
	writePreference,
} from "../../../prefs/local-preference";
import {
	backgroundLocationPreferred,
	forgetAlwaysAskedIfReset,
	setBackgroundLocationPreferred,
} from "./background-location-preference";

jest.mock("expo-location", () => ({
	PermissionStatus: { UNDETERMINED: "undetermined" },
	getForegroundPermissionsAsync: jest.fn(),
	requestForegroundPermissionsAsync: jest.fn(),
	getBackgroundPermissionsAsync: jest.fn(),
	requestBackgroundPermissionsAsync: jest.fn(),
}));

const loc = Location as jest.Mocked<typeof Location>;
const perm = (granted: boolean, canAskAgain = true) =>
	({ granted, canAskAgain }) as Location.LocationPermissionResponse;

const foreground = (status: "granted" | "undetermined") =>
	loc.getForegroundPermissionsAsync.mockResolvedValue({
		status,
	} as Location.LocationPermissionResponse);
const askedBefore = () =>
	readPreference(PREFERENCE_KEYS.alwaysLocationAsked) === "yes";

/** Before iOS 27 a prompt keeps the app "inactive" until it is answered. */
let appState: (state: AppStateStatus) => void = () => {};
const removeListener = jest.fn();

beforeEach(async () => {
	jest.useFakeTimers();
	jest.resetAllMocks();
	jest.spyOn(AppState, "addEventListener").mockImplementation((_, listener) => {
		appState = listener as typeof appState;
		return { remove: removeListener } as ReturnType<
			typeof AppState.addEventListener
		>;
	});
	loc.requestForegroundPermissionsAsync.mockResolvedValue(perm(true));
	foreground("granted");
	writePreference(PREFERENCE_KEYS.alwaysLocationAsked, "no");
	await setBackgroundLocationPreferred(false);
});
afterEach(() => jest.useRealTimers());

it("waits for the iOS 'Change to Always' prompt before deciding", async () => {
	loc.getBackgroundPermissionsAsync
		.mockResolvedValueOnce(perm(false, true)) // before asking
		.mockResolvedValueOnce(perm(false, false)) // prompt still up
		.mockResolvedValueOnce(perm(true)); // user chose Always
	loc.requestBackgroundPermissionsAsync.mockResolvedValue(perm(false, false));

	const result = setBackgroundLocationPreferred(true);
	await jest.advanceTimersByTimeAsync(1000);

	await expect(result).resolves.toEqual({ on: true, needsSettings: false });
	expect(backgroundLocationPreferred()).toBe(true);
});

it("says so soon after the prompt closes without Always", async () => {
	loc.getBackgroundPermissionsAsync.mockResolvedValue(perm(false, true));
	loc.requestBackgroundPermissionsAsync.mockResolvedValue(perm(false, true));

	const done = jest.fn();
	const result = setBackgroundLocationPreferred(true).then(done);
	await jest.advanceTimersByTimeAsync(100);
	appState("inactive");
	await jest.advanceTimersByTimeAsync(5000);
	expect(done).not.toHaveBeenCalled();
	appState("active");
	await jest.advanceTimersByTimeAsync(1000);
	await result;

	expect(done).toHaveBeenCalledWith({ on: false, needsSettings: true });
	expect(backgroundLocationPreferred()).toBe(false);
	expect(removeListener).toHaveBeenCalled();
});

/**
 * The order logged on iOS 27.0 (APP-1487): the request resolves after 1.7 s
 * with "when in use", no AppState change while the prompt is open, and
 * "inactive" then "active" 27 ms apart about 0.4 s after it is answered.
 */
describe("on iOS 27, which does not report an open prompt", () => {
	let always = false;
	beforeEach(() => {
		always = false;
		let asked = false;
		loc.getBackgroundPermissionsAsync.mockImplementation(async () =>
			perm(always, always || !asked),
		);
		loc.requestBackgroundPermissionsAsync.mockImplementation(async () => {
			asked = true;
			await new Promise((r) => setTimeout(r, 1700));
			return perm(always, always);
		});
	});

	async function promptCloses() {
		await jest.advanceTimersByTimeAsync(400);
		appState("inactive");
		await jest.advanceTimersByTimeAsync(27);
		appState("active");
	}

	it.each([300, 5000, 20_000])(
		"turns on when Always is chosen after %i ms",
		async (ms) => {
			const done = jest.fn();
			void setBackgroundLocationPreferred(true).then(done);
			await jest.advanceTimersByTimeAsync(ms);
			expect(done).not.toHaveBeenCalled();
			always = true;
			await promptCloses();
			await jest.advanceTimersByTimeAsync(2000);

			expect(done).toHaveBeenCalledWith({ on: true, needsSettings: false });
			expect(backgroundLocationPreferred()).toBe(true);
		},
	);

	it.each([300, 5000, 20_000])(
		"sends the user to Settings only once the prompt closed, after %i ms",
		async (ms) => {
			const done = jest.fn();
			void setBackgroundLocationPreferred(true).then(done);
			await jest.advanceTimersByTimeAsync(ms);
			expect(done).not.toHaveBeenCalled();
			await promptCloses();
			await jest.advanceTimersByTimeAsync(2000);

			expect(done).toHaveBeenCalledWith({ on: false, needsSettings: true });
			expect(askedBefore()).toBe(true);
		},
	);

	it("stops waiting without an alert when no answer shows", async () => {
		const done = jest.fn();
		void setBackgroundLocationPreferred(true).then(done);
		await jest.advanceTimersByTimeAsync(55_000);
		expect(done).not.toHaveBeenCalled();
		await jest.advanceTimersByTimeAsync(10_000);

		expect(done).toHaveBeenCalledWith({ on: false, needsSettings: false });
		expect(removeListener).toHaveBeenCalled();
	});

	it("lets an off win while the prompt is being answered", async () => {
		const done = jest.fn();
		void setBackgroundLocationPreferred(true).then(done);
		await jest.advanceTimersByTimeAsync(5000);
		await setBackgroundLocationPreferred(false);
		always = true;
		await promptCloses();
		await jest.advanceTimersByTimeAsync(2000);

		expect(done).toHaveBeenCalledWith({ on: false, needsSettings: false });
		expect(backgroundLocationPreferred()).toBe(false);
	});

	it("does not wait for a prompt iOS already showed in an earlier launch", async () => {
		writePreference(PREFERENCE_KEYS.alwaysLocationAsked, "yes");
		const done = jest.fn();
		void setBackgroundLocationPreferred(true).then(done);
		await jest.advanceTimersByTimeAsync(2500);

		expect(done).toHaveBeenCalledWith({ on: false, needsSettings: true });
	});

	it("expects the prompt again once location is not determined", async () => {
		writePreference(PREFERENCE_KEYS.alwaysLocationAsked, "yes");
		await forgetAlwaysAskedIfReset();
		expect(askedBefore()).toBe(true);
		foreground("undetermined");
		const done = jest.fn();
		void setBackgroundLocationPreferred(true).then(done);
		await jest.advanceTimersByTimeAsync(5000);
		expect(done).not.toHaveBeenCalled();
		always = true;
		await jest.advanceTimersByTimeAsync(1000);

		expect(done).toHaveBeenCalledWith({ on: true, needsSettings: false });
	});
});

it("waits for a second prompt that follows the first one's close", async () => {
	loc.getBackgroundPermissionsAsync.mockResolvedValue(perm(false, true));
	loc.requestBackgroundPermissionsAsync.mockResolvedValue(perm(false, false));
	const done = jest.fn();
	void setBackgroundLocationPreferred(true).then(done);
	await jest.advanceTimersByTimeAsync(0);
	appState("active"); // the first prompt
	await jest.advanceTimersByTimeAsync(300);
	appState("inactive"); // the second one opens
	await jest.advanceTimersByTimeAsync(5000);
	expect(done).not.toHaveBeenCalled();
	loc.getBackgroundPermissionsAsync.mockResolvedValue(perm(true));
	appState("active");
	await jest.advanceTimersByTimeAsync(1000);

	expect(done).toHaveBeenCalledWith({ on: true, needsSettings: false });
});

it("keeps a later off when the prompt is answered with Always", async () => {
	loc.getBackgroundPermissionsAsync
		.mockResolvedValueOnce(perm(false, true))
		.mockResolvedValue(perm(true));
	loc.requestBackgroundPermissionsAsync.mockResolvedValue(perm(false, false));

	const result = setBackgroundLocationPreferred(true);
	await setBackgroundLocationPreferred(false);
	await jest.advanceTimersByTimeAsync(1000);

	await expect(result).resolves.toEqual({ on: false, needsSettings: false });
	expect(backgroundLocationPreferred()).toBe(false);
});

it("sends the user to Settings when iOS can no longer ask", async () => {
	loc.getBackgroundPermissionsAsync.mockResolvedValue(perm(false, false));
	loc.requestBackgroundPermissionsAsync.mockResolvedValue(perm(false, false));

	await expect(setBackgroundLocationPreferred(true)).resolves.toEqual({
		on: false,
		needsSettings: true,
	});
	expect(backgroundLocationPreferred()).toBe(false);
});

it("stays off when location is refused outright", async () => {
	loc.requestForegroundPermissionsAsync.mockResolvedValue(perm(false, false));

	await expect(setBackgroundLocationPreferred(true)).resolves.toEqual({
		on: false,
		needsSettings: true,
	});
	expect(loc.requestBackgroundPermissionsAsync).not.toHaveBeenCalled();
	expect(backgroundLocationPreferred()).toBe(false);
});

it("turns off without asking", async () => {
	loc.getBackgroundPermissionsAsync.mockResolvedValue(perm(true));
	loc.requestBackgroundPermissionsAsync.mockResolvedValue(perm(true));
	await setBackgroundLocationPreferred(true);
	expect(backgroundLocationPreferred()).toBe(true);
	loc.requestForegroundPermissionsAsync.mockClear();

	await expect(setBackgroundLocationPreferred(false)).resolves.toEqual({
		on: false,
		needsSettings: false,
	});
	expect(loc.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
	expect(backgroundLocationPreferred()).toBe(false);
});
