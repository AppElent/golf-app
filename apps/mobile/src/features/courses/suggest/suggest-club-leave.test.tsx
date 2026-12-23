import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";
import { SuggestClubScreen } from "./suggest-club-screen";

/**
 * Leaving a draft (APP-2064 review): the guard asks, and Discard lifts it
 * through Expo Router's `repeat`. The router is mocked so each case starts
 * clean; suggest-club-screen.test.tsx covers sending under a real router.
 */
type Guard = {
	prevent: boolean;
	callback: (e: { repeat: () => void }) => void;
};
const mockGuard: Guard = { prevent: false, callback: () => {} };
const mockBack = jest.fn();
const mockConfirm = jest.fn();

jest.mock("expo-router", () => ({
	useRouter: () => ({ back: mockBack }),
	useNavigation: () => ({}),
	usePreventRemove: (prevent: boolean, callback: Guard["callback"]) => {
		mockGuard.prevent = prevent;
		mockGuard.callback = callback;
	},
	Stack: { Screen: () => null },
}));
jest.mock("../../../convex/api", () => {
	const { anyApi } =
		jest.requireActual<typeof import("convex/server")>("convex/server");
	return { api: anyApi };
});
jest.mock("convex/react", () => ({
	useMutation: () => jest.fn(),
	useConvexConnectionState: () => ({
		hasEverConnected: true,
		isWebSocketConnected: true,
	}),
}));
jest.mock("../../../convex/http-actions", () => ({
	CONVEX_SITE_URL: "https://x.convex.site",
	useConvexToken: () => async () => "token",
}));
jest.mock("../../../ui/toast", () => ({
	useToast: () => ({ error: jest.fn(), success: jest.fn() }),
}));
jest.mock("../../../ui/confirm-dialog", () => ({
	useConfirm: () => mockConfirm,
}));
jest.mock("../../location/position/use-current-position", () => ({
	useCurrentPosition: () => ({
		state: { status: "denied" },
		request: jest.fn(),
	}),
}));
jest.mock("../../../ui/nav-header", () => ({ NavHeader: () => null }));
jest.mock("react-native-maps", () => {
	const { View } = jest.requireActual("react-native");
	return { __esModule: true, default: View };
});

beforeEach(() => {
	jest.clearAllMocks();
});

async function renderDirty() {
	await render(
		<SafeAreaProvider
			initialMetrics={{
				frame: { x: 0, y: 0, width: 375, height: 667 },
				insets: { top: 20, right: 0, bottom: 0, left: 0 },
			}}
		>
			<AppearanceProvider>
				<LocaleProvider>
					<SuggestClubScreen initialClub="" />
				</LocaleProvider>
			</AppearanceProvider>
		</SafeAreaProvider>,
	);
	expect(mockGuard.prevent).toBe(false);
	await fireEvent.changeText(screen.getByDisplayValue(""), "GC Zeewolde");
	expect(mockGuard.prevent).toBe(true);
}

it("keeps the draft and the guard when the user keeps editing", async () => {
	await renderDirty();
	mockConfirm.mockResolvedValueOnce(false);
	const repeat = jest.fn();
	await act(async () => mockGuard.callback({ repeat }));
	expect(repeat).not.toHaveBeenCalled();
	expect(mockGuard.prevent).toBe(true);
	expect(screen.getByDisplayValue("GC Zeewolde")).toBeTruthy();
});

it("lifts the guard and repeats the blocked action on Discard", async () => {
	await renderDirty();
	mockConfirm.mockResolvedValueOnce(true);
	const repeat = jest.fn();
	await act(async () => mockGuard.callback({ repeat }));
	expect(repeat).toHaveBeenCalledTimes(1);
	expect(mockGuard.prevent).toBe(false);
});
