/**
 * "GPS while locked" switched during a round (APP-1414): the live hole card
 * and the background updates start and stop without leaving Play.
 */
import type { LatLng } from "@fairway/core/geo";
import { act, renderHook } from "@testing-library/react-native";
import * as Location from "expo-location";
import { AppState, Platform } from "react-native";
import { LocaleProvider } from "../../../i18n";
import { withoutLiveHole } from "../../live/hole/live-hole";
import { setBackgroundLocationPreferred } from "../../location/background/background-location-preference";
import { useLockScreenHole } from "./use-lock-screen-hole";

const mockCard = {
	update: jest.fn(async () => {}),
	end: jest.fn(async () => {}),
};
const mockStart = jest.fn((_props: unknown, _url: string) => mockCard);
jest.mock("../../live/hole/hole-activity", () => ({
	__esModule: true,
	default: {
		start: (props: unknown, url: string) => mockStart(props, url),
		getInstances: () => [],
	},
}));
jest.mock("../../../monitoring/report", () => ({
	reportLiveCardRefused: jest.fn(),
}));
jest.mock("expo-linking", () => ({ createURL: () => "fairway://play" }));
jest.mock("expo-task-manager", () => ({
	isTaskDefined: () => false,
	defineTask: jest.fn(),
}));
let mockTracking = false;
let mockAlways = true;
jest.mock("expo-location", () => ({
	Accuracy: { High: 4 },
	ActivityType: { Fitness: 3 },
	requestForegroundPermissionsAsync: async () => ({ granted: true }),
	requestBackgroundPermissionsAsync: async () => ({ granted: true }),
	getBackgroundPermissionsAsync: async () => ({ granted: mockAlways }),
	hasStartedLocationUpdatesAsync: async () => mockTracking,
	startLocationUpdatesAsync: jest.fn(async () => {
		mockTracking = true;
	}),
	stopLocationUpdatesAsync: jest.fn(async () => {
		mockTracking = false;
	}),
}));

const anchors = {
	tee: { lat: 52, lng: 5 },
	green: { lat: 52.0036, lng: 5 },
	greenRing: null,
	spanMeters: 400,
};
const onHole: LatLng = { lat: 52.001, lng: 5 };

const props = {
	conditions: { samples: null, wind: null },
	anchors: anchors as typeof anchors | null,
	meta: { ref: "1", par: 4, strokeIndex: 7 },
	holeTitle: "Hole 1",
	courseName: "Welderen",
	score: "",
	units: "m" as const,
	position: onHole as LatLng | null,
	enabled: true,
};

const play = (initial: Partial<typeof props> = {}) =>
	renderHook((next: typeof props) => useLockScreenHole(next), {
		initialProps: { ...props, ...initial },
		wrapper: LocaleProvider,
	});
const turn = (on: boolean) =>
	act(async () => {
		await setBackgroundLocationPreferred(on);
	});

/** Registered once, when the module loads. */
const appStateListeners = jest
	.mocked(AppState.addEventListener)
	.mock.calls.map(([, listener]) => listener);
/** Always changed in iOS Settings, then back to Fairway. */
const always = (granted: boolean) =>
	act(async () => {
		mockAlways = granted;
		for (const listener of appStateListeners) listener("active");
	});

const os = Platform.OS;
beforeEach(async () => {
	Platform.OS = "ios";
	await setBackgroundLocationPreferred(false);
	jest.clearAllMocks();
	mockTracking = false;
	await always(true);
});
afterAll(() => {
	Platform.OS = os;
});

it("starts no card and no tracking with the setting off", async () => {
	const { unmount } = await play();
	expect(mockStart).not.toHaveBeenCalled();
	expect(Location.startLocationUpdatesAsync).not.toHaveBeenCalled();
	await unmount();
});

it("starts both when switched on, from the fix there already is", async () => {
	const { rerender, unmount } = await play();
	// A score while it is off must not lose that fix.
	await rerender({ ...props, score: "+1" });
	await turn(true);
	expect(mockStart).toHaveBeenCalledTimes(1);
	expect(mockStart).toHaveBeenCalledWith(
		expect.objectContaining({ hole: "Hole 1", score: "+1" }),
		"fairway://play",
	);
	expect(mockTracking).toBe(true);
	await unmount();
});

it("ends both when switched off, and starts them again", async () => {
	await setBackgroundLocationPreferred(true);
	const { unmount } = await play();
	expect(mockStart).toHaveBeenCalledTimes(1);
	await turn(false);
	expect(mockCard.end).toHaveBeenCalledWith("immediate");
	expect(mockTracking).toBe(false);
	await turn(true);
	expect(mockStart).toHaveBeenCalledTimes(2);
	expect(mockTracking).toBe(true);
	await unmount();
	expect(mockCard.end).toHaveBeenCalledTimes(2);
	expect(mockTracking).toBe(false);
});

it("keeps tracking when switched off and on in one go", async () => {
	await setBackgroundLocationPreferred(true);
	const { unmount } = await play();
	await act(async () => {
		void setBackgroundLocationPreferred(false);
		await setBackgroundLocationPreferred(true);
	});
	expect(mockTracking).toBe(true);
	await unmount();
});

it("ends the card on a hole without a map too", async () => {
	await setBackgroundLocationPreferred(true);
	const { rerender, unmount } = await play();
	await rerender({ ...props, anchors: null });
	await turn(false);
	expect(mockCard.end).toHaveBeenCalledWith("immediate");
	await unmount();
});

it("starts nothing away from the hole or in a simulated round", async () => {
	await setBackgroundLocationPreferred(true);
	const away = await play({ position: { lat: 53, lng: 5 } });
	expect(mockStart).not.toHaveBeenCalled();
	await away.unmount();
	jest.clearAllMocks();
	const simulated = await play({ enabled: false });
	expect(mockStart).not.toHaveBeenCalled();
	expect(Location.startLocationUpdatesAsync).not.toHaveBeenCalled();
	await simulated.unmount();
});

it("brings the card back on the next fix after a failed abandon", async () => {
	await setBackgroundLocationPreferred(true);
	const { rerender, unmount } = await play();
	expect(mockStart).toHaveBeenCalledTimes(1);
	let fail = () => {};
	const abandon = withoutLiveHole(
		() =>
			new Promise<void>((_, reject) => {
				fail = () => reject(new Error("offline"));
			}),
	).catch(() => {});
	expect(mockCard.end).toHaveBeenCalledWith("immediate");
	// Play stays mounted under the scorecard, and so does its tracking.
	await rerender({ ...props, score: "+1", position: { lat: 52.0011, lng: 5 } });
	expect(mockStart).toHaveBeenCalledTimes(1);
	expect(mockTracking).toBe(true);
	await act(async () => {
		fail();
		await abandon;
	});
	expect(mockStart).toHaveBeenCalledTimes(1);
	await rerender({ ...props, score: "+1", position: { lat: 52.0012, lng: 5 } });
	expect(mockStart).toHaveBeenCalledTimes(2);
	expect(mockStart).toHaveBeenLastCalledWith(
		expect.objectContaining({ hole: "Hole 1", score: "+1" }),
		"fairway://play",
	);
	await unmount();
});

it("ends both when Always is withdrawn, and starts them once it is back", async () => {
	await setBackgroundLocationPreferred(true);
	const { rerender, unmount } = await play();
	expect(mockStart).toHaveBeenCalledTimes(1);
	expect(mockTracking).toBe(true);

	await always(false);
	expect(mockCard.end).toHaveBeenCalledWith("immediate");
	expect(mockTracking).toBe(false);
	// Neither a score nor a new fix brings the card back.
	await rerender({ ...props, score: "+1", position: { lat: 52.0011, lng: 5 } });
	expect(mockStart).toHaveBeenCalledTimes(1);

	await always(true);
	expect(mockStart).toHaveBeenCalledTimes(2);
	expect(mockTracking).toBe(true);
	await unmount();
});

it("starts neither when Play opens without Always", async () => {
	await setBackgroundLocationPreferred(true);
	await always(false);
	const { unmount } = await play();
	expect(mockStart).not.toHaveBeenCalled();
	expect(Location.startLocationUpdatesAsync).not.toHaveBeenCalled();
	await unmount();
});

it("restores the card at the same position when the hole map returns", async () => {
	await setBackgroundLocationPreferred(true);
	const { rerender, unmount } = await play();
	expect(mockStart).toHaveBeenCalledTimes(1);
	await rerender({ ...props, anchors: null });
	expect(mockCard.end).toHaveBeenCalledWith("immediate");
	await rerender(props);
	expect(mockStart).toHaveBeenCalledTimes(2);
	await unmount();
});
