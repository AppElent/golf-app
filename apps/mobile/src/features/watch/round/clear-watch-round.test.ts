import { renderHook } from "@testing-library/react-native";
import { Platform } from "react-native";

const mockUpdate = jest.fn(async (_context: unknown) => "sent");
const mockSupported = jest.fn(() => true);
jest.mock("../../../../modules/watch-connectivity", () => ({
	updateWatchContext: (context: unknown) => mockUpdate(context),
	watchSupported: () => mockSupported(),
}));

import { useClearWatchRoundWhileSignedOut } from "./clear-watch-round";
import { WATCH_CONTEXT_VERSION } from "./watch-round-context";

const os = Platform.OS;

beforeEach(() => {
	mockUpdate.mockClear();
	mockSupported.mockReturnValue(true);
	Platform.OS = "ios";
});

afterAll(() => {
	Platform.OS = os;
});

describe("useClearWatchRoundWhileSignedOut", () => {
	it("sends the no-round context when the signed-out screens mount", async () => {
		await renderHook(() => useClearWatchRoundWhileSignedOut(true));
		expect(mockUpdate).toHaveBeenCalledTimes(1);
		expect(mockUpdate).toHaveBeenCalledWith({
			v: WATCH_CONTEXT_VERSION,
			state: "none",
		});
	});

	it("sends it again on the next launch, once per mount", async () => {
		const first = await renderHook(() =>
			useClearWatchRoundWhileSignedOut(true),
		);
		await first.rerender(undefined);
		await first.unmount();
		await renderHook(() => useClearWatchRoundWhileSignedOut(true));
		expect(mockUpdate).toHaveBeenCalledTimes(2);
	});

	it("keeps the round while signed in", async () => {
		await renderHook(() => useClearWatchRoundWhileSignedOut(false));
		expect(mockUpdate).not.toHaveBeenCalled();
	});

	it("sends nothing off iOS or without the module", async () => {
		Platform.OS = "android";
		await renderHook(() => useClearWatchRoundWhileSignedOut(true));
		Platform.OS = "ios";
		mockSupported.mockReturnValue(false);
		await renderHook(() => useClearWatchRoundWhileSignedOut(true));
		expect(mockUpdate).not.toHaveBeenCalled();
	});
});
