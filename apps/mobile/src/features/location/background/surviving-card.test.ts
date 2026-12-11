/**
 * A live hole card from before a restart, with the app opened on another screen
 * than Play (APP-1534): it ends once iOS says Always is missing.
 */
import { AppState, Platform } from "react-native";

const mockCards = [{ end: jest.fn() }, { end: jest.fn() }];
jest.mock("../../live/hole/hole-activity", () => ({
	__esModule: true,
	default: { getInstances: () => mockCards },
}));
jest.mock("../../../monitoring/report", () => ({
	reportLiveCardRefused: jest.fn(),
}));
jest.mock("expo-task-manager", () => ({ isTaskDefined: () => true }));
const mockRead = jest.fn();
jest.mock("expo-location", () => ({
	getBackgroundPermissionsAsync: () => mockRead(),
}));

const os = Platform.OS;
beforeEach(() => {
	jest.resetModules();
	jest.clearAllMocks();
	for (const card of mockCards) card.end.mockResolvedValue(undefined);
	Platform.OS = "ios";
});
afterAll(() => {
	Platform.OS = os;
});

/** What the root layout loads, up to the answer to the launch read. */
function launch(): Promise<void> {
	require("./background-location");
	const preference: typeof import("./background-location-preference") = require("./background-location-preference");
	return preference.alwaysReadAtLaunch;
}

it("ends every card left over when the launch read finds Always missing", async () => {
	mockRead.mockResolvedValue({ granted: false });
	await launch();
	for (const card of mockCards) {
		expect(card.end).toHaveBeenCalledWith("immediate");
	}
});

it("keeps the card while Always is allowed, until a later read misses it", async () => {
	const listen = jest.mocked(AppState.addEventListener);
	mockRead.mockResolvedValue({ granted: true });
	await launch();
	expect(mockCards[0]?.end).not.toHaveBeenCalled();

	mockRead.mockResolvedValue({ granted: false });
	for (const [, listener] of listen.mock.calls) listener("active");
	await Promise.resolve();
	await Promise.resolve();
	expect(mockCards[0]?.end).toHaveBeenCalledWith("immediate");
});

it("keeps the card when the permission cannot be read", async () => {
	mockRead.mockRejectedValue(new Error("no"));
	await launch();
	expect(mockCards[0]?.end).not.toHaveBeenCalled();
});
