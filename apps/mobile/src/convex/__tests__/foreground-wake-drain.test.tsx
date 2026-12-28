/**
 * The foreground wake through to the outbox (APP-2181): Convex stopped its
 * socket without telling the connection hook, which still says connected.
 * One wake must get a fresh token, bring the socket and auth back, and let
 * the queued write go, with no wake after.
 */
import { act, render } from "@testing-library/react-native";
import Storage from "expo-sqlite/kv-store";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import type { OutboxEntry } from "../../features/rounds/outbox/outbox-model";
import { OutboxProvider } from "../../features/rounds/outbox/outbox-provider";
import {
	appendEntry,
	readOutbox,
	resetOutboxMemory,
} from "../../features/rounds/outbox/outbox-store";
import { LocaleProvider } from "../../i18n";
import {
	FOREGROUND_GRACE_MS,
	RETRY_MS,
	useAuthWithReauth,
	WakeOnForeground,
	watchConvexSocket,
} from "../reauth";

// The client's socket, and Convex's auth; the hook keeps saying connected.
let mockSocket = false;
let mockAuthenticated = false;
const mockSetClub = jest.fn(async (_args: unknown) => null);
jest.mock("convex/react", () => ({
	useConvex: () => ({
		connectionState: () => ({ isWebSocketConnected: mockSocket }),
	}),
	useConvexConnectionState: () => ({ isWebSocketConnected: true }),
	useConvexAuth: () => ({
		isAuthenticated: mockAuthenticated,
		isLoading: false,
	}),
	useMutation: (mutation: never) => {
		const { getFunctionName } =
			jest.requireActual<typeof import("convex/server")>("convex/server");
		return getFunctionName(mutation) === "shots:setClub"
			? mockSetClub
			: jest.fn();
	},
}));
const mockClerkToken = jest.fn(async (_options?: unknown) => "jwt");
jest.mock("@clerk/expo", () => ({
	useAuth: () => ({
		isSignedIn: true,
		userId: "u1",
		sessionId: "sess_1",
		getToken: mockClerkToken,
	}),
}));
jest.mock("expo-crypto", () => ({ randomUUID: () => "uuid" }));
jest.mock("../query-cache", () => ({ useLiveQuery: () => undefined }));
jest.mock("../../monitoring/report", () => ({
	reportError: jest.fn(),
	reportOutboxRejected: jest.fn(),
}));
jest.mock("../../ui/toast", () => ({
	useToast: () => ({ error: jest.fn(), success: jest.fn() }),
}));

watchConvexSocket({
	connectionState: () => ({ isWebSocketConnected: mockSocket }),
} as never);

let wakes = 0;
let rerender = () => {};

/**
 * Convex as `reauth.tsx` describes it: auth set again on a stopped socket
 * asks for the cached token first; only an empty answer makes it fetch a
 * fresh one, which restarts the socket and signs in.
 */
function FakeConvex() {
	const auth = useAuthWithReauth();
	const latest = useRef(auth);
	latest.current = auth;
	const first = useRef(true);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new session id is auth set again
	useEffect(() => {
		if (first.current) {
			first.current = false;
			return;
		}
		wakes += 1;
		void (async () => {
			const cached = await latest.current.getToken({ template: "convex" });
			// A cached token only resumes a paused socket: this one stays stopped.
			if (cached) return;
			const fresh = await latest.current.getToken({
				template: "convex",
				skipCache: true,
			});
			if (fresh) {
				mockSocket = true;
				mockAuthenticated = true;
				rerender();
			}
		})();
	}, [auth.sessionId]);
	return null;
}

function App() {
	const [, setTick] = useState(0);
	rerender = () => setTick((n) => n + 1);
	return (
		<LocaleProvider>
			<FakeConvex />
			<WakeOnForeground />
			<OutboxProvider account="u1">{null}</OutboxProvider>
		</LocaleProvider>
	);
}

const club: OutboxEntry = {
	id: "m1-club",
	at: 1,
	roundId: "r1" as OutboxEntry["roundId"],
	kind: "club",
	args: { shotId: "s1" as never, club: "7i" },
};

beforeEach(() => {
	jest.useFakeTimers();
	(Storage as unknown as { __clear: () => void }).__clear();
	resetOutboxMemory();
	Object.defineProperty(AppState, "currentState", {
		value: "active",
		configurable: true,
	});
});

afterEach(() => {
	jest.useRealTimers();
});

it("drains the outbox after one wake, the app in front since launch", async () => {
	// Convex rejected a token and stopped the socket; the write waits.
	appendEntry("u1", club);
	await render(<App />);
	expect(mockSetClub).not.toHaveBeenCalled();
	expect(readOutbox("u1")).toHaveLength(1);
	await act(async () => {
		await jest.advanceTimersByTimeAsync(FOREGROUND_GRACE_MS);
	});
	expect(wakes).toBe(1);
	expect(mockClerkToken).toHaveBeenCalledWith({
		template: "convex",
		skipCache: true,
	});
	expect(mockSocket).toBe(true);
	await act(async () => {});
	expect(mockSetClub).toHaveBeenCalledTimes(1);
	expect(mockSetClub).toHaveBeenCalledWith({ shotId: "s1", club: "7i" });
	expect(readOutbox("u1")).toEqual([]);
	// Up again: no more probes, no second wake.
	mockClerkToken.mockClear();
	await act(async () => {
		await jest.advanceTimersByTimeAsync(3 * RETRY_MS);
	});
	expect(wakes).toBe(1);
	expect(mockClerkToken).not.toHaveBeenCalledWith({ skipCache: true });
});
