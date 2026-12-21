import { renderHook, waitFor } from "@testing-library/react-native";
import feed from "../../../../../../packages/core/src/__fixtures__/whats-new-feed.json";
import {
	PREFERENCE_KEYS,
	readPreference,
	writePreference,
} from "../../../prefs/local-preference";
import {
	resetAnnounceForTests,
	useAnnounceRelease,
} from "./use-announce-release";
import { resetWhatsNewForTests } from "./use-whats-new";

const mockPush = jest.fn();
let mockFocused = true;
jest.mock("expo-router", () => ({
	useIsFocused: () => mockFocused,
	useRouter: () => ({ push: mockPush }),
}));
// The fixture's 1.0.0 is in the App Store; its 1.1.0 is not yet.
let mockVersion = "1.0.0";
jest.mock("expo-constants", () => ({
	__esModule: true,
	default: {
		get expoConfig() {
			return { version: mockVersion };
		},
	},
}));

const fetchFeed = jest.spyOn(globalThis, "fetch");
const ok = () =>
	Promise.resolve({ ok: true, json: async () => feed } as unknown as Response);
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
	mockPush.mockClear();
	fetchFeed.mockReset();
	fetchFeed.mockImplementation(ok);
	mockFocused = true;
	mockVersion = "1.0.0";
	writePreference(PREFERENCE_KEYS.whatsNewSeen, "");
	resetAnnounceForTests();
	resetWhatsNewForTests();
});

it("shows the phone's release once after an update and remembers it", async () => {
	writePreference(PREFERENCE_KEYS.whatsNewSeen, "0.9.0@2026-10-01");
	await renderHook(useAnnounceRelease);
	await waitFor(() =>
		expect(mockPush).toHaveBeenCalledWith("/whats-new-release"),
	);
	expect(readPreference(PREFERENCE_KEYS.whatsNewSeen)).toBe("1.0.0@2026-11-25");

	// The next launch, same version: nothing.
	resetAnnounceForTests();
	mockPush.mockClear();
	await renderHook(useAnnounceRelease);
	await flush();
	expect(mockPush).not.toHaveBeenCalled();
});

it("checks once per launch", async () => {
	const first = await renderHook(useAnnounceRelease);
	await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1));
	await first.unmount();
	writePreference(PREFERENCE_KEYS.whatsNewSeen, "");
	await renderHook(useAnnounceRelease);
	await flush();
	expect(mockPush).toHaveBeenCalledTimes(1);
});

it("never announces a version that is not in the App Store yet", async () => {
	mockVersion = "1.1.0";
	await renderHook(useAnnounceRelease);
	await flush();
	expect(mockPush).not.toHaveBeenCalled();
});

it("shows nothing offline, and tries again on a later visit", async () => {
	fetchFeed.mockRejectedValueOnce(new TypeError("Network request failed"));
	const first = await renderHook(useAnnounceRelease);
	await flush();
	expect(mockPush).not.toHaveBeenCalled();
	await first.unmount();
	await renderHook(useAnnounceRelease);
	await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1));
});

it("waits while Home is covered", async () => {
	mockFocused = false;
	await renderHook(useAnnounceRelease);
	await flush();
	expect(fetchFeed).not.toHaveBeenCalled();
	expect(mockPush).not.toHaveBeenCalled();
});
