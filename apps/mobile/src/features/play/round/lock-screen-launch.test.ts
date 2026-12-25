/**
 * Play opened on a cold launch, before iOS has said whether Always is still
 * allowed (APP-1534): nothing shows on or starts until it is known.
 */
import { act, renderHook } from "@testing-library/react-native";
import * as Location from "expo-location";
import { AppState, Platform } from "react-native";
import { LocaleProvider } from "../../../i18n";
import {
	PREFERENCE_KEYS,
	writePreference,
} from "../../../prefs/local-preference";
import { alwaysReadAtLaunch } from "../../location/background/background-location-preference";
import { useLockedGps } from "../../location/background/use-locked-gps";
import { useLockScreenHole } from "./use-lock-screen-hole";

const mockStart = jest.fn(() => ({
	update: jest.fn(async () => {}),
	end: jest.fn(async () => {}),
}));
jest.mock("../../live/hole/hole-activity", () => ({
	__esModule: true,
	default: { start: () => mockStart(), getInstances: () => [] },
}));
jest.mock("../../../monitoring/report", () => ({
	reportLiveCardRefused: jest.fn(),
}));
jest.mock("../../../monitoring/native-presentation", () => ({
	showAlert: jest.fn(),
}));
jest.mock("expo-linking", () => ({ createURL: () => "fairway://play" }));
jest.mock("expo-task-manager", () => ({
	isTaskDefined: () => false,
	defineTask: jest.fn(),
}));
// Every read stays open until the test answers it; the first is the launch's.
jest.mock("expo-location", () => ({
	Accuracy: { High: 4 },
	ActivityType: { Fitness: 3 },
	getBackgroundPermissionsAsync: jest.fn(() => {
		let answer = (_: { granted: boolean }) => {};
		const read = new Promise((resolve) => {
			answer = resolve;
		});
		return Object.assign(read, {
			answer: (v: boolean) => answer({ granted: v }),
		});
	}),
	hasStartedLocationUpdatesAsync: async () => false,
	startLocationUpdatesAsync: jest.fn(async () => {}),
}));

const reads = jest.mocked(Location.getBackgroundPermissionsAsync).mock.results;
const answerRead = (index: number, granted: boolean) =>
	act(async () => reads[index]?.value.answer(granted));
const becomeActive = jest.mocked(AppState.addEventListener).mock.calls.map(
	([, listener]) =>
		() =>
			listener("active"),
);

const position = { lat: 52.001, lng: 5 };
const props = {
	conditions: { samples: null, wind: null },
	anchors: {
		tee: { lat: 52, lng: 5 },
		green: { lat: 52.0036, lng: 5 },
		greenRing: null,
		spanMeters: 400,
	},
	meta: { ref: "1", par: 4, strokeIndex: 7 },
	holeTitle: "Hole 1",
	courseName: "Welderen",
	score: "",
	units: "m" as const,
	position,
	enabled: true,
};

const os = Platform.OS;
beforeAll(() => {
	Platform.OS = "ios";
});
afterAll(() => {
	Platform.OS = os;
});

// One test: the launch read happens once, when the module loads.
it("waits for the launch read, then follows what it and later reads say", async () => {
	writePreference(PREFERENCE_KEYS.backgroundLocation, "on");
	let launchRead = false;
	void alwaysReadAtLaunch.then(() => {
		launchRead = true;
	});
	const { result, unmount } = await renderHook(
		() => {
			useLockScreenHole(props);
			return useLockedGps();
		},
		{ wrapper: LocaleProvider },
	);
	// A fix is already there, as when the first foreground one wins the race.
	expect(result.current.on).toBe(false);
	expect(mockStart).not.toHaveBeenCalled();
	expect(Location.startLocationUpdatesAsync).not.toHaveBeenCalled();
	expect(launchRead).toBe(false);

	// The app becomes active meanwhile: the launch read still counts.
	await act(async () => {
		for (const listener of becomeActive) listener();
	});
	await answerRead(0, false);
	expect(launchRead).toBe(true);
	expect(result.current.on).toBe(false);
	expect(mockStart).not.toHaveBeenCalled();

	await answerRead(1, true);
	expect(result.current.on).toBe(true);
	expect(mockStart).toHaveBeenCalledTimes(1);
	await unmount();
});
