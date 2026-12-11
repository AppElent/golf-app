/**
 * "Always" withdrawn and given back in iOS Settings after "GPS while locked"
 * was switched on (APP-1534): the switch follows it, the choice stays stored.
 */
import { act, renderHook } from "@testing-library/react-native";
import * as Location from "expo-location";
import { AppState } from "react-native";
import { LocaleProvider } from "../../../i18n";
import { showAlert } from "../../../monitoring/native-presentation";
import {
	PREFERENCE_KEYS,
	writePreference,
} from "../../../prefs/local-preference";
import { useLockedGps } from "./use-locked-gps";

// The app launches (this file's imports) with its first read unanswered.
jest.mock("expo-location", () => ({
	requestForegroundPermissionsAsync: async () => ({ granted: true }),
	requestBackgroundPermissionsAsync: jest.fn(),
	getBackgroundPermissionsAsync: jest.fn(() => new Promise(() => {})),
}));
jest.mock("../../../monitoring/native-presentation", () => ({
	showAlert: jest.fn(),
}));

const loc = jest.mocked(Location);
const launchListeners = jest
	.mocked(AppState.addEventListener)
	.mock.calls.map(([, listener]) => listener);
const perm = (granted: boolean) =>
	({ granted, canAskAgain: false }) as Location.LocationPermissionResponse;

async function backToFairway() {
	await act(async () => {
		for (const listener of launchListeners) listener("active");
	});
}
async function setInSettings(granted: boolean) {
	loc.getBackgroundPermissionsAsync.mockResolvedValue(perm(granted));
	loc.requestBackgroundPermissionsAsync.mockResolvedValue(perm(granted));
	await backToFairway();
}
/** The switch as each render drew it, so a jump shows. */
async function openSwitch() {
	const drawn: boolean[] = [];
	const { result } = await renderHook(
		() => {
			const gps = useLockedGps();
			drawn.push(gps.on);
			return gps;
		},
		{ wrapper: LocaleProvider },
	);
	return { result, drawn };
}

beforeEach(() => {
	writePreference(PREFERENCE_KEYS.backgroundLocation, "on");
	jest.mocked(showAlert).mockClear();
});

// First: it relies on the launch read, which has not answered yet.
it("is off from a launch without Always, before and after that is read", async () => {
	const { result, drawn } = await openSwitch();
	expect(result.current.on).toBe(false);
	await setInSettings(false);
	expect(result.current.on).toBe(false);
	expect(drawn).not.toContain(true);
	expect(showAlert).not.toHaveBeenCalled();
});

it("follows Always on a screen that is already open", async () => {
	await setInSettings(true);
	const { result, drawn } = await openSwitch();
	expect(drawn).not.toContain(false);
	await setInSettings(false);
	expect(result.current.on).toBe(false);
	await setInSettings(true);
	expect(result.current.on).toBe(true);
	expect(showAlert).not.toHaveBeenCalled();
});

it("explains Settings when switched on without Always, and stays off", async () => {
	await setInSettings(false);
	const { result } = await openSwitch();
	await act(async () => result.current.setOn(true));
	expect(result.current.on).toBe(false);
	expect(showAlert).toHaveBeenCalledTimes(1);
	// The choice is still there for when Always is back.
	await setInSettings(true);
	expect(result.current.on).toBe(true);
});

/** Switches on with iOS's answer held back, and gives what shows meanwhile. */
async function switchOnHeld(
	result: Awaited<ReturnType<typeof openSwitch>>["result"],
) {
	let answer = (_: Location.LocationPermissionResponse) => {};
	loc.requestBackgroundPermissionsAsync.mockReturnValueOnce(
		new Promise((resolve) => {
			answer = resolve;
		}),
	);
	await act(async () => result.current.setOn(true));
	expect(showAlert).not.toHaveBeenCalled();
	return {
		shown: result.current.on,
		answer: (granted: boolean) => act(async () => answer(perm(granted))),
	};
}

it("never shows on while switching on again without Always", async () => {
	await setInSettings(false);
	const { result, drawn } = await openSwitch();
	const { answer } = await switchOnHeld(result);
	await answer(false);
	expect(showAlert).toHaveBeenCalledTimes(1);
	expect(drawn).not.toContain(true);
});

it("shows on once switching on again gets Always", async () => {
	await setInSettings(false);
	const { result } = await openSwitch();
	const { shown, answer } = await switchOnHeld(result);
	expect(shown).toBe(false);
	await answer(true);
	expect(result.current.on).toBe(true);
	expect(showAlert).not.toHaveBeenCalled();
});

it("shows a first choice while iOS asks for Always", async () => {
	writePreference(PREFERENCE_KEYS.backgroundLocation, "off");
	await setInSettings(false);
	const { result } = await openSwitch();
	const { shown, answer } = await switchOnHeld(result);
	expect(shown).toBe(true);
	await answer(false);
	expect(result.current.on).toBe(false);
});

it("stays off once switched off, whatever happens to Always", async () => {
	await setInSettings(true);
	const { result } = await openSwitch();
	await act(async () => result.current.setOn(false));
	expect(result.current.on).toBe(false);
	await setInSettings(false);
	await setInSettings(true);
	expect(result.current.on).toBe(false);
});

it("keeps what was known when the permission cannot be read", async () => {
	await setInSettings(true);
	const { result } = await openSwitch();
	loc.getBackgroundPermissionsAsync.mockRejectedValue(new Error("no"));
	await backToFairway();
	expect(result.current.on).toBe(true);
});

it("ignores a slow read that a later one overtook", async () => {
	await setInSettings(true);
	const { result } = await openSwitch();
	let late = (_: Location.LocationPermissionResponse) => {};
	loc.getBackgroundPermissionsAsync.mockReturnValueOnce(
		new Promise((resolve) => {
			late = resolve;
		}),
	);
	await backToFairway();
	await backToFairway();
	await act(async () => late(perm(false)));
	expect(result.current.on).toBe(true);
});
