/** The signed-in screens through a lapse of auth without signal (APP-1244). */
import { act, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { AppearanceProvider } from "../theme/appearance";
import {
	ConvexSessionGate,
	ResumePlayAfterOffline,
} from "./convex-session-gate";

let mockAuth = { isAuthenticated: true };
let mockConnected = true;
let mockStalled = false;
let mockCopy: object | null = null;
const mockPush = jest.fn();
jest.mock("convex/react", () => ({
	useConvexAuth: () => ({ ...mockAuth, isLoading: false }),
	useConvexConnectionState: () => ({ isWebSocketConnected: mockConnected }),
}));
let mockUserId: string | null = "u1";
jest.mock("@clerk/expo", () => ({
	useAuth: () => ({ userId: mockUserId, sessionId: "sess" }),
}));
let mockPathname = "/";
jest.mock("expo-router", () => ({
	usePathname: () => mockPathname,
	useRouter: () => ({ push: mockPush }),
}));
jest.mock("../convex/offline-banner", () => ({
	OfflineBanner: () => null,
	useStalledOffline: () => mockStalled,
}));
jest.mock("../features/play/offline/offline-play", () => ({
	OfflinePlay: () => {
		const { Text } = jest.requireActual("react-native");
		return <Text>offline play</Text>;
	},
}));
jest.mock("../features/play/offline/offline-waiting-round", () => ({
	OfflineWaitingRound: () => {
		const { Text } = jest.requireActual("react-native");
		return <Text>waiting round</Text>;
	},
}));
jest.mock("../features/play/offline/offline-round", () => ({
	offlineRound: () => mockCopy,
}));
let mockOutbox: object[] = [];
let mockOpening = false;
jest.mock("../features/rounds/outbox/outbox-store", () => ({
	readOutbox: () => mockOutbox,
	subscribeOutbox: () => () => {},
}));
jest.mock("../features/rounds/reminder/round-reminder", () => ({
	useReminderOpening: () => mockOpening,
}));

const app = () => (
	<AppearanceProvider>
		<ConvexSessionGate>
			<Text>screens</Text>
			<ResumePlayAfterOffline />
		</ConvexSessionGate>
	</AppearanceProvider>
);

beforeEach(() => {
	mockAuth = { isAuthenticated: true };
	mockConnected = true;
	mockUserId = "u1";
	mockStalled = false;
	mockCopy = null;
	mockOutbox = [];
	mockOpening = false;
	mockPathname = "/";
	mockPush.mockClear();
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

it("draws a round finished without signal after a cold start, then opens its detail (APP-2152)", async () => {
	jest.useFakeTimers();
	mockAuth = { isAuthenticated: false };
	mockConnected = false;
	mockStalled = true;
	mockCopy = { account: "u1", waiting: true, active: { round: { _id: "r1" } } };
	const view = await render(app());
	expect(screen.getByText("waiting round")).toBeTruthy();
	expect(screen.queryByText("offline play")).toBeNull();
	mockAuth = { isAuthenticated: true };
	mockConnected = true;
	mockStalled = false;
	await view.rerender(app());
	expect(screen.getByText("screens")).toBeTruthy();
	await act(async () => {
		jest.runOnlyPendingTimers();
	});
	expect(mockPush).toHaveBeenCalledWith({
		pathname: "/rounds/[roundId]",
		params: { roundId: "r1" },
	});
	jest.useRealTimers();
});

it("still reopens play after a cold start mid-round", async () => {
	jest.useFakeTimers();
	mockAuth = { isAuthenticated: false };
	mockConnected = false;
	mockStalled = true;
	mockCopy = { account: "u1", active: { round: { _id: "r1" } } };
	const view = await render(app());
	expect(screen.getByText("offline play")).toBeTruthy();
	mockAuth = { isAuthenticated: true };
	mockConnected = true;
	await view.rerender(app());
	await act(async () => {
		jest.runOnlyPendingTimers();
	});
	expect(mockPush).toHaveBeenCalledWith("/play");
	jest.useRealTimers();
});

it("opens the round's detail when it was finished after the copy was held", async () => {
	jest.useFakeTimers();
	mockAuth = { isAuthenticated: false };
	mockConnected = false;
	mockStalled = true;
	mockCopy = { account: "u1", active: { round: { _id: "r1" } } };
	const view = await render(app());
	expect(screen.getByText("offline play")).toBeTruthy();
	// Finished on the real screens while the auth was lapsed.
	mockOutbox = [{ id: "e1", roundId: "r1", kind: "finish", args: {} }];
	mockAuth = { isAuthenticated: true };
	mockConnected = true;
	await view.rerender(app());
	await act(async () => {
		jest.runOnlyPendingTimers();
	});
	expect(mockPush).toHaveBeenCalledWith({
		pathname: "/rounds/[roundId]",
		params: { roundId: "r1" },
	});
	jest.useRealTimers();
});

it("resumes nothing for another account signing in", async () => {
	jest.useFakeTimers();
	mockAuth = { isAuthenticated: false };
	mockConnected = false;
	mockStalled = true;
	mockCopy = { account: "u1", waiting: true, active: { round: { _id: "r1" } } };
	const view = await render(app());
	expect(screen.getByText("waiting round")).toBeTruthy();
	mockCopy = null;
	mockUserId = "u2";
	mockAuth = { isAuthenticated: true };
	mockConnected = true;
	await view.rerender(app());
	await act(async () => {
		jest.runOnlyPendingTimers();
	});
	expect(mockPush).not.toHaveBeenCalled();
	jest.useRealTimers();
});

describe("a tapped open-round reminder (APP-2135)", () => {
	/** Cold start mid-round without signal, then signal back. */
	async function reconnect() {
		mockAuth = { isAuthenticated: false };
		mockConnected = false;
		mockStalled = true;
		mockCopy = { account: "u1", active: { round: { _id: "r1" } } };
		const view = await render(app());
		expect(screen.getByText("offline play")).toBeTruthy();
		mockAuth = { isAuthenticated: true };
		mockConnected = true;
		mockStalled = false;
		await view.rerender(app());
		await act(async () => {
			jest.runOnlyPendingTimers();
		});
		return view;
	}

	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());

	it("never pushes Play while its scorecard is pending, however long that takes", async () => {
		mockOpening = true;
		const view = await reconnect();
		// Far past the old 5-second window, the scorecard still queued.
		await act(async () => {
			jest.advanceTimersByTime(30_000);
		});
		await view.rerender(app());
		await act(async () => {
			jest.runOnlyPendingTimers();
		});
		expect(mockPush).not.toHaveBeenCalled();
		// The scorecard opened: the recovery stays there.
		mockOpening = false;
		mockPathname = "/scorecard";
		await view.rerender(app());
		await act(async () => {
			jest.runOnlyPendingTimers();
		});
		expect(mockPush).not.toHaveBeenCalled();
	});

	it("stays on the scorecard once it is in front, though the wait has not ended", async () => {
		mockOpening = true;
		const view = await reconnect();
		mockPathname = "/scorecard";
		await view.rerender(app());
		await act(async () => {
			jest.runOnlyPendingTimers();
		});
		expect(mockPush).not.toHaveBeenCalled();
		// Consumed: a later end of the wait elsewhere pushes nothing.
		mockOpening = false;
		mockPathname = "/";
		await view.rerender(app());
		await act(async () => {
			jest.runOnlyPendingTimers();
		});
		expect(mockPush).not.toHaveBeenCalled();
	});

	it("reopens Play as before once the pending scorecard is dropped elsewhere", async () => {
		mockOpening = true;
		const view = await reconnect();
		expect(mockPush).not.toHaveBeenCalled();
		mockOpening = false;
		await view.rerender(app());
		await act(async () => {
			jest.runOnlyPendingTimers();
		});
		expect(mockPush).toHaveBeenCalledTimes(1);
		expect(mockPush).toHaveBeenCalledWith("/play");
	});
});

it("draws the scorecard, not play, for a round finished on the kept screens (APP-2146)", async () => {
	const view = await render(app());
	// A dead zone long enough to hold the copy of the round being played.
	mockAuth = { isAuthenticated: false };
	mockConnected = false;
	mockStalled = true;
	mockCopy = { account: "u1", active: { round: { _id: "r1" } } };
	await view.rerender(app());
	expect(screen.getByText("screens")).toBeTruthy();
	// Finished there; read again, the copy is the waiting round.
	mockOutbox = [{ id: "e1", roundId: "r1", kind: "finish", args: {} }];
	mockCopy = { account: "u1", waiting: true, active: { round: { _id: "r1" } } };
	// Signal back, Convex not signed in yet.
	mockConnected = true;
	mockStalled = false;
	await view.rerender(app());
	expect(screen.getByText("waiting round")).toBeTruthy();
	expect(screen.queryByText("offline play")).toBeNull();
});

it("draws nothing rather than play when the finished round's copy is unreadable", async () => {
	const view = await render(app());
	mockAuth = { isAuthenticated: false };
	mockConnected = false;
	mockStalled = true;
	mockCopy = { account: "u1", active: { round: { _id: "r1" } } };
	await view.rerender(app());
	mockOutbox = [{ id: "e1", roundId: "r1", kind: "finish", args: {} }];
	mockCopy = null;
	mockConnected = true;
	mockStalled = false;
	await view.rerender(app());
	expect(screen.queryByText("offline play")).toBeNull();
	expect(screen.queryByText("screens")).toBeNull();
});
