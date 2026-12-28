/**
 * The session gate and the query-cache provider together, through a second
 * disconnect before auth came back (APP-2181): disconnect → lapse with the
 * socket up → disconnect → recovery. The gate unmounts the screens in the
 * lapse and mounts them again in the second disconnect; they must come back
 * with the round, not the provider's blank fallback.
 */
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import type { FunctionReference } from "convex/server";
import { Pressable, Text } from "react-native";
import { AppQueryCacheProvider } from "../../convex/query-cache";
import {
	type OutboxApi,
	OutboxContext,
} from "../../features/rounds/outbox/outbox-context";
import type { OutboxEntry } from "../../features/rounds/outbox/outbox-model";
import {
	useActiveRound,
	usePlayCourse,
} from "../../features/rounds/use-active-round";
import { SimulationModeProvider } from "../../features/simulation/mode/simulation-mode-provider";
import { useSimulationMode } from "../../features/simulation/mode/use-simulation-mode";
import { AppearanceProvider } from "../../theme/appearance";
import {
	ConvexSessionGate,
	ResumePlayAfterOffline,
} from "../convex-session-gate";

let mockAuthenticated = true;
let mockConnected = true;
let mockStalled = false;
let mockOutbox: OutboxEntry[] = [];
// A new account and Clerk session per test: what is held in memory
// outlasts a mount.
let mockAccount = 0;
let mockSession = 0;
// The live viewer answers; false while its first answer is on its way.
let mockViewerAnswered = true;
const mockPush = jest.fn();

jest.mock("convex/react", () => ({
	useConvexAuth: () => ({
		isAuthenticated: mockAuthenticated,
		isLoading: false,
	}),
	useConvexConnectionState: () => ({ isWebSocketConnected: mockConnected }),
	// Only the provider's viewer batch.
	useQueries: (queries: Record<string, unknown>) =>
		"viewer" in queries
			? { viewer: mockViewerAnswered ? `u${mockAccount}` : undefined }
			: {},
}));
jest.mock("@clerk/expo", () => ({
	useAuth: () => ({
		userId: `u${mockAccount}`,
		sessionId: `sess_${mockSession}`,
	}),
}));
jest.mock("convex-helpers/react/cache", () => ({
	ConvexQueryCacheProvider: ({ children }: { children: unknown }) => children,
	useQueries: () => ({}),
	// Signed out by the lapse, Convex answers as no one.
	useQuery: (query: FunctionReference<"query">, args: unknown) => {
		if (args === "skip") return undefined;
		if (!mockAuthenticated) return null;
		const { getFunctionName } = jest.requireActual("convex/server");
		if (getFunctionName(query) === "courses:get")
			return { course: { name: "Dunes" } };
		return getFunctionName(query) === "rounds:activeSimulation"
			? { round: { _id: "s1" }, holes: [], scores: [] }
			: { round: { _id: "r1", courseId: "c1" }, holes: [], scores: [] };
	},
}));
jest.mock("../../convex/last-known", () => ({
	confirmAccount: () => {},
	diskScope: (account: string) => account,
	entryKey: () => "key",
	readEntry: () => undefined,
	writeEntryOnce: () => {},
}));
jest.mock("expo-router", () => ({
	usePathname: () => "/",
	useRouter: () => ({ push: mockPush }),
}));
jest.mock("../../convex/offline-banner", () => ({
	OfflineBanner: () => null,
	useStalledOffline: () => mockStalled,
}));
jest.mock("../../features/play/offline/offline-play", () => ({
	OfflinePlay: () => {
		const { Text } = jest.requireActual("react-native");
		return <Text>offline play</Text>;
	},
}));
jest.mock("../../features/play/offline/offline-waiting-round", () => ({
	OfflineWaitingRound: () => {
		const { Text } = jest.requireActual("react-native");
		return <Text>waiting round</Text>;
	},
}));
// The saved copy, read with the outbox as it is: a queued finish makes it
// the waiting round's.
jest.mock("../../features/play/offline/offline-round", () => ({
	offlineRound: () => ({
		account: `u${mockAccount}`,
		active: { round: { _id: "r1" } },
		...(mockOutbox.some((entry) => entry.kind === "finish")
			? { waiting: true }
			: {}),
	}),
}));
jest.mock("../../features/rounds/outbox/outbox-store", () => ({
	readOutbox: () => mockOutbox,
	subscribeOutbox: () => () => {},
}));
jest.mock("../../features/rounds/reminder/round-reminder", () => ({
	useReminderOpening: () => false,
}));

function Screens() {
	const round = useActiveRound();
	const course = usePlayCourse(round);
	const { simulating, setSimulating } = useSimulationMode();
	return (
		<>
			<Text>
				{round
					? `${simulating ? "simulating" : "round"} ${round.round._id}`
					: "no round"}
			</Text>
			<Text>{course?.course.name}</Text>
			<Pressable onPress={() => setSimulating(true)}>
				<Text>simulate</Text>
			</Pressable>
		</>
	);
}

const app = () => (
	<AppearanceProvider>
		<ConvexSessionGate>
			<AppQueryCacheProvider
				account={`u${mockAccount}`}
				fallback={<Text>blank</Text>}
			>
				<OutboxContext.Provider
					value={{ entries: mockOutbox } as unknown as OutboxApi}
				>
					<SimulationModeProvider>
						<Screens />
						<ResumePlayAfterOffline />
					</SimulationModeProvider>
				</OutboxContext.Provider>
			</AppQueryCacheProvider>
		</ConvexSessionGate>
	</AppearanceProvider>
);

/** Signal and Convex auth as they are now. */
const set = async (
	view: Awaited<ReturnType<typeof render>>,
	state: { authenticated: boolean; connected: boolean },
) => {
	mockAuthenticated = state.authenticated;
	mockConnected = state.connected;
	// The dead zone lasted past its grace.
	mockStalled = !state.authenticated;
	await view.rerender(app());
};

const offline = { authenticated: false, connected: false };
const lapse = { authenticated: false, connected: true };
const back = { authenticated: true, connected: true };

beforeEach(() => {
	jest.useFakeTimers();
	mockAccount += 1;
	mockSession += 1;
	mockViewerAnswered = true;
	mockAuthenticated = true;
	mockConnected = true;
	mockStalled = false;
	mockOutbox = [];
	mockPush.mockClear();
});

afterEach(() => {
	jest.useRealTimers();
});

it("keeps the round through a second disconnect before auth came back", async () => {
	const view = await render(app());
	expect(screen.getByText("round r1")).toBeTruthy();
	await set(view, offline);
	expect(screen.getByText("round r1")).toBeTruthy();
	// Signal back, auth not yet: the gate draws the held round.
	await set(view, lapse);
	expect(screen.getByText("offline play")).toBeTruthy();
	// Gone again before auth came back: the screens mount again, on the round.
	await set(view, offline);
	expect(screen.queryByText("blank")).toBeNull();
	expect(screen.getByText("round r1")).toBeTruthy();
	expect(screen.getByText("Dunes")).toBeTruthy();
	// Signed in again, the viewer's answer still on its way: the provider
	// draws its fallback, and Play waits for the screens.
	mockViewerAnswered = false;
	await set(view, back);
	expect(screen.getByText("blank")).toBeTruthy();
	await act(async () => {
		jest.runOnlyPendingTimers();
	});
	expect(mockPush).not.toHaveBeenCalled();
	mockViewerAnswered = true;
	await view.rerender(app());
	expect(screen.getByText("round r1")).toBeTruthy();
	await act(async () => {
		jest.runOnlyPendingTimers();
	});
	expect(mockPush).toHaveBeenCalledWith("/play");
});

it("keeps simulation mode through a second disconnect", async () => {
	const view = await render(app());
	await act(async () => {
		fireEvent.press(screen.getByText("simulate"));
	});
	expect(screen.getByText("simulating s1")).toBeTruthy();
	await set(view, offline);
	await set(view, lapse);
	await set(view, offline);
	expect(screen.getByText("simulating s1")).toBeTruthy();
	await set(view, back);
	expect(screen.getByText("simulating s1")).toBeTruthy();
});

it("never brings Play back for a round finished on the kept screens", async () => {
	const view = await render(app());
	await set(view, offline);
	mockOutbox = [
		{ id: "f", at: 1, roundId: "r1", kind: "finish", args: {} } as OutboxEntry,
	];
	await view.rerender(app());
	expect(screen.getByText("no round")).toBeTruthy();
	await set(view, lapse);
	expect(screen.queryByText("offline play")).toBeNull();
	await set(view, offline);
	expect(screen.getByText("no round")).toBeTruthy();
	await set(view, back);
	expect(screen.getByText("no round")).toBeTruthy();
	await act(async () => {
		jest.runOnlyPendingTimers();
	});
	expect(mockPush).not.toHaveBeenCalledWith("/play");
	expect(mockPush).toHaveBeenCalledWith({
		pathname: "/rounds/[roundId]",
		params: { roundId: "r1" },
	});
});

it("keeps nothing for another account", async () => {
	const view = await render(app());
	await set(view, offline);
	await set(view, lapse);
	// Another account signed in meanwhile: nothing confirmed for it.
	mockAccount += 1;
	mockSession += 1;
	await set(view, offline);
	expect(screen.queryByText("round r1")).toBeNull();
});

it("keeps nothing for a new Clerk session of the same account", async () => {
	const view = await render(app());
	await set(view, offline);
	await set(view, lapse);
	// Signed out and in again: the provider was never ready in this session.
	mockSession += 1;
	await set(view, offline);
	expect(screen.getByText("offline play")).toBeTruthy();
	expect(screen.queryByText("blank")).toBeNull();
	expect(screen.queryByText("round r1")).toBeNull();
});
