import { renderHook } from "@testing-library/react-native";
import { lockAsync, OrientationLock } from "expo-screen-orientation";
import { useScorecardRotation } from "./scorecard-rotation";

jest.mock("expo-screen-orientation", () => ({
	lockAsync: jest.fn(() => Promise.resolve()),
	OrientationLock: { DEFAULT: 0, PORTRAIT_UP: 3 },
}));
const mockCleanups: (() => void)[] = [];
jest.mock("expo-router", () => ({
	useFocusEffect: (effect: () => () => void) => {
		mockCleanups.push(effect());
	},
}));

describe("useScorecardRotation", () => {
	it("turns sideways while in front and stands upright again after", async () => {
		await renderHook(() => useScorecardRotation());
		expect(lockAsync).toHaveBeenLastCalledWith(OrientationLock.DEFAULT);
		mockCleanups[0]();
		expect(lockAsync).toHaveBeenLastCalledWith(OrientationLock.PORTRAIT_UP);
	});
});
