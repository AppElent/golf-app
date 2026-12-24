/** The signed-in screens through a lapse of auth without signal (APP-1244). */
import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { AppearanceProvider } from "../theme/appearance";
import { ConvexSessionGate } from "./convex-session-gate";

let mockAuth = { isAuthenticated: true };
let mockConnected = true;
jest.mock("convex/react", () => ({
	useConvexAuth: () => ({ ...mockAuth, isLoading: false }),
	useConvexConnectionState: () => ({ isWebSocketConnected: mockConnected }),
}));
let mockUserId: string | null = "u1";
jest.mock("@clerk/expo", () => ({ useAuth: () => ({ userId: mockUserId }) }));
jest.mock("expo-router", () => ({
	usePathname: () => "/",
	useRouter: () => ({ push: jest.fn() }),
}));
jest.mock("../convex/offline-banner", () => ({
	OfflineBanner: () => null,
	useStalledOffline: () => false,
}));
jest.mock("../features/play/offline/offline-play", () => ({
	OfflinePlay: () => null,
}));
jest.mock("../features/play/offline/offline-round", () => ({
	offlineRound: () => null,
}));
jest.mock("../features/rounds/reminder/round-reminder", () => ({
	reminderJustOpened: () => false,
}));

const app = () => (
	<AppearanceProvider>
		<ConvexSessionGate>
			<Text>screens</Text>
		</ConvexSessionGate>
	</AppearanceProvider>
);

beforeEach(() => {
	mockAuth = { isAuthenticated: true };
	mockConnected = true;
	mockUserId = "u1";
});

it("keeps the screens when Convex drops auth without signal", async () => {
	const view = await render(app());
	expect(screen.getByText("screens")).toBeTruthy();
	// The token refresh failed offline: Convex is signed out, the socket down.
	mockAuth = { isAuthenticated: false };
	mockConnected = false;
	await view.rerender(app());
	expect(screen.getByText("screens")).toBeTruthy();
	// Signal back, Convex not yet signed in again: the screens wait.
	mockConnected = true;
	await view.rerender(app());
	expect(screen.queryByText("screens")).toBeNull();
	mockAuth = { isAuthenticated: true };
	await view.rerender(app());
	expect(screen.getByText("screens")).toBeTruthy();
});

it("keeps nothing for an account Convex never confirmed in this run", async () => {
	mockAuth = { isAuthenticated: false };
	mockConnected = false;
	await render(app());
	expect(screen.queryByText("screens")).toBeNull();
});

it("keeps nothing once Clerk holds another account", async () => {
	const view = await render(app());
	mockAuth = { isAuthenticated: false };
	mockConnected = false;
	mockUserId = "u2";
	await view.rerender(app());
	expect(screen.queryByText("screens")).toBeNull();
});
