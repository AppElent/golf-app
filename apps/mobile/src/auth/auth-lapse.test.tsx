/**
 * The signed-in shell as composed in `app/(app)/_layout.tsx`, through a lapse
 * of Convex auth without signal (APP-1244): the screens below the session
 * gate and the query cache stay mounted, so an open draft survives.
 */
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { useState } from "react";
import { Pressable, Text } from "react-native";
import { AppQueryCacheProvider } from "../convex/query-cache";
import { AppearanceProvider } from "../theme/appearance";
import { ConvexSessionGate } from "./convex-session-gate";

let mockAuth = { isAuthenticated: true };
let mockConnected = true;
jest.mock("convex/react", () => ({
	...jest.requireActual("convex/react"),
	useConvexAuth: () => ({ ...mockAuth, isLoading: false }),
	useConvexConnectionState: () => ({ isWebSocketConnected: mockConnected }),
	useQueries: (queries: Record<string, unknown>) =>
		"viewer" in queries ? { viewer: "u1" } : {},
}));
jest.mock("convex-helpers/react/cache", () => ({
	ConvexQueryCacheProvider: ({ children }: { children: unknown }) => children,
	useQueries: () => ({}),
	useQuery: () => undefined,
}));
jest.mock("../convex/last-known", () => ({
	...jest.requireActual("../convex/last-known"),
	confirmAccount: jest.fn(),
}));
jest.mock("@clerk/expo", () => ({
	useAuth: () => ({ userId: "u1", sessionId: "sess_1" }),
}));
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
	useReminderOpening: () => false,
}));

/** A score sheet's unsaved draft: lost if the subtree remounts. */
function Draft() {
	const [strokes, setStrokes] = useState(4);
	return (
		<Pressable onPress={() => setStrokes((n) => n + 1)}>
			<Text>{`draft ${strokes}`}</Text>
		</Pressable>
	);
}

const app = () => (
	<AppearanceProvider>
		<ConvexSessionGate>
			<AppQueryCacheProvider account="u1" fallback={<Text>blank</Text>}>
				<Draft />
			</AppQueryCacheProvider>
		</ConvexSessionGate>
	</AppearanceProvider>
);

it("keeps the screens and their draft through an offline auth lapse", async () => {
	const view = await render(app());
	await act(async () => fireEvent.press(screen.getByText("draft 4")));
	expect(screen.getByText("draft 5")).toBeTruthy();
	// The token refresh failed offline: Convex is signed out, the socket down.
	mockAuth = { isAuthenticated: false };
	mockConnected = false;
	await view.rerender(app());
	expect(screen.getByText("draft 5")).toBeTruthy();
	expect(screen.queryByText("blank")).toBeNull();
});
