import { act, renderHook } from "@testing-library/react-native";
import { LocaleProvider } from "../../../i18n";
import { showAlert } from "../../../monitoring/native-presentation";
import { useLockedGps } from "./use-locked-gps";

let mockAlways = true;
jest.mock("expo-location", () => ({
	requestForegroundPermissionsAsync: async () => ({ granted: true }),
	requestBackgroundPermissionsAsync: async () => ({ granted: mockAlways }),
	getBackgroundPermissionsAsync: async () => ({
		granted: mockAlways,
		canAskAgain: false,
	}),
}));
jest.mock("../../../monitoring/native-presentation", () => ({
	showAlert: jest.fn(),
}));

const alerts = showAlert as jest.Mock;
beforeEach(() => alerts.mockClear());

it("changes one setting for Play and Profile", async () => {
	mockAlways = true;
	const play = await renderHook(() => useLockedGps(), {
		wrapper: LocaleProvider,
	});
	const profile = await renderHook(() => useLockedGps(), {
		wrapper: LocaleProvider,
	});
	await act(async () => play.result.current.setOn(true));
	expect(play.result.current.on).toBe(true);
	expect(profile.result.current.on).toBe(true);
	await act(async () => profile.result.current.setOn(false));
	expect(play.result.current.on).toBe(false);
	expect(alerts).not.toHaveBeenCalled();
});

it("stays off and explains when Always is refused", async () => {
	mockAlways = false;
	const { result } = await renderHook(() => useLockedGps(), {
		wrapper: LocaleProvider,
	});
	await act(async () => result.current.setOn(true));
	expect(result.current.on).toBe(false);
	expect(alerts).toHaveBeenCalledWith(
		"GPS while locked",
		expect.stringContaining("Settings"),
	);
});
