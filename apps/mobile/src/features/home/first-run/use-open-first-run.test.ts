import { act, renderHook } from "@testing-library/react-native";
import {
	PREFERENCE_KEYS,
	readPreference,
	writePreference,
} from "../../../prefs/local-preference";
import { resetFirstRunForTests, useOpenFirstRun } from "./use-open-first-run";

const mockPush = jest.fn();
let mockFocused = true;
jest.mock("expo-router", () => ({
	useRouter: () => ({ push: mockPush }),
	useIsFocused: () => mockFocused,
}));

const newAccount = { handicapIndex: null, homeCourseId: null, clubCount: 0 };

beforeEach(() => {
	jest.clearAllMocks();
	mockFocused = true;
	resetFirstRunForTests();
	writePreference(PREFERENCE_KEYS.firstRunSeen, "");
});

// "" reads as stored; the tests start from a phone that never saw it.
jest.mock("../../../prefs/local-preference", () => {
	const store = new Map<string, string>();
	return {
		PREFERENCE_KEYS: { firstRunSeen: "fairway:first-run-seen" },
		readPreference: (key: string) => store.get(key) || null,
		writePreference: (key: string, value: string) => {
			store.set(key, value);
			return true;
		},
	};
});

describe("opening the first run (APP-1247)", () => {
	it("opens once for a new account, and stores nothing until it closes", async () => {
		const { result, rerender } = await renderHook(
			(props: Parameters<typeof useOpenFirstRun>[0]) => useOpenFirstRun(props),
			{ initialProps: { account: newAccount, active: false } },
		);
		expect(mockPush.mock.calls).toEqual([["/first-run"]]);
		// A run cut short (the app killed) opens again on the next launch.
		expect(readPreference(PREFERENCE_KEYS.firstRunSeen)).toBeNull();
		// Home renders again at once, so its checklist mounts on screen.
		expect(result.current).toEqual({ state: "closed", seen: true });
		await act(() => rerender({ account: newAccount, active: false }));
		expect(mockPush).toHaveBeenCalledTimes(1);
	});

	it("waits for the account and the round", async () => {
		const { rerender } = await renderHook(
			(props: Parameters<typeof useOpenFirstRun>[0]) => useOpenFirstRun(props),
			{ initialProps: { account: null, active: undefined } as never },
		);
		expect(mockPush).not.toHaveBeenCalled();
		await act(() => rerender({ account: newAccount, active: true }));
		expect(mockPush).not.toHaveBeenCalled();
	});

	it("waits until Home is on screen", async () => {
		mockFocused = false;
		await renderHook(() =>
			useOpenFirstRun({ account: newAccount, active: false }),
		);
		expect(mockPush).not.toHaveBeenCalled();
		expect(readPreference(PREFERENCE_KEYS.firstRunSeen)).toBeNull();
	});

	it("never opens on a phone that saw it", async () => {
		writePreference(PREFERENCE_KEYS.firstRunSeen, "1");
		const { result } = await renderHook(() =>
			useOpenFirstRun({ account: newAccount, active: false }),
		);
		expect(mockPush).not.toHaveBeenCalled();
		expect(result.current).toEqual({ state: "closed", seen: true });
	});
});
