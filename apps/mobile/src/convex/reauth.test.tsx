/** Convex stays signed in through a dead zone, or signs in again (APP-1244). */
import { act, render, renderHook } from "@testing-library/react-native";
import type { ConvexReactClient } from "convex/react";
import {
	ATTEMPT_MS,
	CONNECTED_WAIT_MAX_MS,
	FOREGROUND_GRACE_MS,
	RETRY_MS,
	ReauthOnReconnect,
	useAuthWithReauth,
	WakeOnForeground,
	waitingGetToken,
	watchConvexSocket,
} from "./reauth";

let mockConvex = { isAuthenticated: true, isLoading: false };
let mockConnection = { isWebSocketConnected: true };
jest.mock("convex/react", () => ({
	useConvexAuth: () => mockConvex,
	useConvexConnectionState: () => mockConnection,
}));
const mockClerkToken = jest.fn();
let mockSession = { isSignedIn: true, userId: "u1", sessionId: "sess_1" };
jest.mock("@clerk/expo", () => ({
	useAuth: () => ({ ...mockSession, getToken: mockClerkToken }),
}));
let mockAppState: ((state: string) => void) | null = null;
jest.mock("react-native", () => ({
	AppState: {
		currentState: "active",
		addEventListener: (_: string, listener: (state: string) => void) => {
			mockAppState = listener;
			return { remove: () => {} };
		},
	},
}));

// The client's own socket state; null reads the same as the hook.
let mockClientSocket: boolean | null = null;
watchConvexSocket({
	connectionState: () => ({
		isWebSocketConnected:
			mockClientSocket ?? mockConnection.isWebSocketConnected,
	}),
} as unknown as ConvexReactClient);

beforeEach(() => {
	mockConvex = { isAuthenticated: true, isLoading: false };
	mockConnection = { isWebSocketConnected: true };
	mockClientSocket = null;
	mockSession = { isSignedIn: true, userId: "u1", sessionId: "sess_1" };
	mockClerkToken.mockReset();
	jest.useRealTimers();
});

describe("the token request", () => {
	it("waits through network failures and returns the token", async () => {
		jest.useFakeTimers();
		const getToken = jest
			.fn()
			.mockRejectedValueOnce(new TypeError("Network request failed"))
			.mockResolvedValueOnce(null)
			.mockResolvedValueOnce("jwt");
		const token = waitingGetToken(() => ({
			getToken,
			isSignedIn: true,
			connected: false,
		}))();
		await act(async () => {
			await jest.advanceTimersByTimeAsync(5000);
		});
		await expect(token).resolves.toBe("jwt");
		expect(getToken).toHaveBeenCalledTimes(3);
	});

	it("gives up at once when Clerk refuses", async () => {
		const getToken = jest.fn().mockRejectedValue(
			Object.assign(new Error("not found"), {
				clerkError: true,
				status: 404,
			}),
		);
		await expect(
			waitingGetToken(() => ({
				getToken,
				isSignedIn: true,
				connected: false,
			}))(),
		).resolves.toBeNull();
		expect(getToken).toHaveBeenCalledTimes(1);
	});

	it("waits as long as the socket is down", async () => {
		jest.useFakeTimers();
		const getToken = jest
			.fn()
			.mockRejectedValue(new TypeError("Network request failed"));
		let outcome: unknown = "pending";
		waitingGetToken(() => ({
			getToken,
			isSignedIn: true,
			connected: false,
		}))().then((token) => {
			outcome = token;
		});
		await act(async () => {
			await jest.advanceTimersByTimeAsync(3 * 60 * 60_000);
		});
		expect(outcome).toBe("pending");
		getToken.mockResolvedValue("jwt");
		await act(async () => {
			await jest.advanceTimersByTimeAsync(31_000);
		});
		expect(outcome).toBe("jwt");
	});

	it("gives up after a short wait with the socket up and Clerk failing", async () => {
		jest.useFakeTimers();
		const getToken = jest
			.fn()
			.mockRejectedValue(new TypeError("Network request failed"));
		let outcome: unknown = "pending";
		waitingGetToken(() => ({
			getToken,
			isSignedIn: true,
			connected: true,
		}))().then((token) => {
			outcome = token;
		});
		await act(async () => {
			await jest.advanceTimersByTimeAsync(CONNECTED_WAIT_MAX_MS + 31_000);
		});
		expect(outcome).toBeNull();
	});

	it("gives up after a short wait when Clerk answers, the socket stopped", async () => {
		jest.useFakeTimers();
		const getToken = jest.fn().mockRejectedValue(
			Object.assign(new Error("Too many requests"), {
				clerkError: true,
				status: 429,
			}),
		);
		let outcome: unknown = "pending";
		waitingGetToken(() => ({
			getToken,
			isSignedIn: true,
			connected: false,
		}))().then((token) => {
			outcome = token;
		});
		await act(async () => {
			await jest.advanceTimersByTimeAsync(CONNECTED_WAIT_MAX_MS + 31_000);
		});
		expect(outcome).toBeNull();
	});

	it("cuts off a token request that never answers, and tries again", async () => {
		jest.useFakeTimers();
		const getToken = jest
			.fn()
			.mockReturnValueOnce(new Promise(() => {}))
			.mockResolvedValueOnce("jwt");
		const token = waitingGetToken(() => ({
			getToken,
			isSignedIn: true,
			connected: false,
		}))();
		await act(async () => {
			await jest.advanceTimersByTimeAsync(ATTEMPT_MS + 1000);
		});
		await expect(token).resolves.toBe("jwt");
		expect(getToken).toHaveBeenCalledTimes(2);
	});

	it("stops waiting within a second of a sign-out", async () => {
		jest.useFakeTimers();
		let signedIn = true;
		const getToken = jest.fn().mockResolvedValue(null);
		let outcome: unknown = "pending";
		waitingGetToken(() => ({
			getToken,
			isSignedIn: signedIn,
			connected: false,
		}))().then((token) => {
			outcome = token;
		});
		await act(async () => {
			await jest.advanceTimersByTimeAsync(20_000);
		});
		signedIn = false;
		await act(async () => {
			await jest.advanceTimersByTimeAsync(1000);
		});
		expect(outcome).toBeNull();
	});

	it("gives up once Clerk signed out", async () => {
		const getToken = jest.fn().mockResolvedValue(null);
		await expect(
			waitingGetToken(() => ({
				getToken,
				isSignedIn: false,
				connected: false,
			}))(),
		).resolves.toBeNull();
	});
});

describe("the backstop", () => {
	it("sets auth again after a lapse, and again on a timer until it holds", async () => {
		jest.useFakeTimers();
		const { result } = await renderHook(() => useAuthWithReauth());
		const before = result.current.sessionId;
		const view = await render(<ReauthOnReconnect />);
		// Signal back, Convex signed out by a refresh that failed anyway.
		mockConvex = { isAuthenticated: false, isLoading: false };
		await view.rerender(<ReauthOnReconnect />);
		const first = result.current.sessionId;
		expect(first).not.toBe(before);
		expect(first?.startsWith("sess_1#")).toBe(true);
		// Still signed out: tried again after the wait, on a healthy socket.
		await act(async () => {
			await jest.advanceTimersByTimeAsync(RETRY_MS);
		});
		expect(result.current.sessionId).not.toBe(first);
	});

	it("gives a first sign-in its own try before setting auth again", async () => {
		jest.useFakeTimers();
		mockConvex = { isAuthenticated: false, isLoading: false };
		const { result } = await renderHook(() => useAuthWithReauth());
		const before = result.current.sessionId;
		await render(<ReauthOnReconnect />);
		expect(result.current.sessionId).toBe(before);
		await act(async () => {
			await jest.advanceTimersByTimeAsync(RETRY_MS);
		});
		expect(result.current.sessionId).not.toBe(before);
	});
});

describe("the foreground wake (APP-2146)", () => {
	/** Background, then foreground again. */
	const foreground = async () => {
		await act(async () => {
			mockAppState?.("background");
			mockAppState?.("active");
		});
	};

	it("sets auth again, first token empty, for a socket still down while Clerk answers", async () => {
		jest.useFakeTimers();
		mockClerkToken.mockResolvedValue("jwt");
		mockConnection = { isWebSocketConnected: false };
		const auth = await renderHook(() => useAuthWithReauth());
		await render(<WakeOnForeground />);
		await foreground();
		const before = auth.result.current.sessionId;
		await act(async () => {
			await jest.advanceTimersByTimeAsync(FOREGROUND_GRACE_MS);
		});
		await auth.rerender({});
		expect(auth.result.current.sessionId).not.toBe(before);
		// Convex's cached request answers empty, so it fetches a fresh token,
		// the way that restarts a stopped socket.
		await expect(
			auth.result.current.getToken({ template: "convex" }),
		).resolves.toBeNull();
		await expect(
			auth.result.current.getToken({ template: "convex", skipCache: true }),
		).resolves.toBe("jwt");
		// Only once.
		await expect(
			auth.result.current.getToken({ template: "convex" }),
		).resolves.toBe("jwt");
	});

	it("leaves a socket that came up on its own", async () => {
		jest.useFakeTimers();
		mockClerkToken.mockResolvedValue("jwt");
		mockConnection = { isWebSocketConnected: false };
		const auth = await renderHook(() => useAuthWithReauth());
		await render(<WakeOnForeground />);
		await foreground();
		const before = auth.result.current.sessionId;
		mockConnection = { isWebSocketConnected: true };
		await act(async () => {
			await jest.advanceTimersByTimeAsync(FOREGROUND_GRACE_MS + RETRY_MS);
		});
		await auth.rerender({});
		expect(auth.result.current.sessionId).toBe(before);
	});

	it("waits without signal, and wakes once Clerk answers", async () => {
		jest.useFakeTimers();
		mockClerkToken.mockRejectedValue(new TypeError("Network request failed"));
		mockConnection = { isWebSocketConnected: false };
		const auth = await renderHook(() => useAuthWithReauth());
		await render(<WakeOnForeground />);
		await foreground();
		const before = auth.result.current.sessionId;
		await act(async () => {
			await jest.advanceTimersByTimeAsync(FOREGROUND_GRACE_MS);
		});
		await auth.rerender({});
		expect(auth.result.current.sessionId).toBe(before);
		mockClerkToken.mockResolvedValue("jwt");
		await act(async () => {
			await jest.advanceTimersByTimeAsync(RETRY_MS);
		});
		await auth.rerender({});
		expect(auth.result.current.sessionId).not.toBe(before);
		await auth.result.current.getToken({ template: "convex" });
	});

	it("probes Clerk past its cache", async () => {
		jest.useFakeTimers();
		mockClerkToken.mockResolvedValue("jwt");
		mockConnection = { isWebSocketConnected: false };
		const auth = await renderHook(() => useAuthWithReauth());
		await render(<WakeOnForeground />);
		await foreground();
		await act(async () => {
			await jest.advanceTimersByTimeAsync(FOREGROUND_GRACE_MS);
		});
		expect(mockClerkToken).toHaveBeenCalledWith({ skipCache: true });
		await auth.rerender({});
		await auth.result.current.getToken({ template: "convex" });
	});

	it("never wakes while Convex's own token request is out, however long it takes", async () => {
		jest.useFakeTimers();
		mockConnection = { isWebSocketConnected: false };
		let answer: (token: string) => void = () => {};
		mockClerkToken.mockImplementation((options?: { template?: string }) =>
			options?.template === "convex"
				? new Promise<string>((resolve) => {
						answer = resolve;
					})
				: Promise.resolve("jwt"),
		);
		const auth = await renderHook(() => useAuthWithReauth());
		await render(<WakeOnForeground />);
		// Convex fetches a fresh token: slow, past several checks.
		const pending = auth.result.current.getToken({
			template: "convex",
			skipCache: true,
		});
		await foreground();
		const before = auth.result.current.sessionId;
		await act(async () => {
			await jest.advanceTimersByTimeAsync(FOREGROUND_GRACE_MS + 3 * RETRY_MS);
		});
		await auth.rerender({});
		expect(auth.result.current.sessionId).toBe(before);
		// It ends, and the socket is still down: now the wake.
		await act(async () => {
			answer("jwt");
			await pending;
		});
		await act(async () => {
			await jest.advanceTimersByTimeAsync(RETRY_MS);
		});
		await auth.rerender({});
		expect(auth.result.current.sessionId).not.toBe(before);
		await auth.result.current.getToken({ template: "convex" });
	});

	it("watches again when the socket drops later in front", async () => {
		jest.useFakeTimers();
		mockClerkToken.mockResolvedValue("jwt");
		mockConnection = { isWebSocketConnected: true };
		const auth = await renderHook(() => useAuthWithReauth());
		await render(<WakeOnForeground />);
		await foreground();
		await act(async () => {
			await jest.advanceTimersByTimeAsync(FOREGROUND_GRACE_MS + RETRY_MS);
		});
		const before = auth.result.current.sessionId;
		// Up at the checks; then a rejected token leaves it stopped.
		mockConnection = { isWebSocketConnected: false };
		await act(async () => {
			await jest.advanceTimersByTimeAsync(RETRY_MS + FOREGROUND_GRACE_MS);
		});
		await auth.rerender({});
		expect(auth.result.current.sessionId).not.toBe(before);
		await auth.result.current.getToken({ template: "convex" });
	});

	it("gives a socket newly seen down its grace before a probe", async () => {
		jest.useFakeTimers();
		mockClerkToken.mockResolvedValue("jwt");
		await render(<WakeOnForeground />);
		await foreground();
		await act(async () => {
			await jest.advanceTimersByTimeAsync(FOREGROUND_GRACE_MS);
		});
		mockConnection = { isWebSocketConnected: false };
		await act(async () => {
			await jest.advanceTimersByTimeAsync(RETRY_MS);
		});
		expect(mockClerkToken).not.toHaveBeenCalled();
		await act(async () => {
			await jest.advanceTimersByTimeAsync(FOREGROUND_GRACE_MS);
		});
		expect(mockClerkToken).toHaveBeenCalledWith({ skipCache: true });
	});

	it("wakes a socket Convex stopped while the hook still says up (APP-2181)", async () => {
		jest.useFakeTimers();
		mockClerkToken.mockResolvedValue("jwt");
		// The hook never hears of the stop: it keeps saying connected.
		mockConnection = { isWebSocketConnected: true };
		const auth = await renderHook(() => useAuthWithReauth());
		const wake = await render(<WakeOnForeground />);
		await foreground();
		await act(async () => {
			await jest.advanceTimersByTimeAsync(FOREGROUND_GRACE_MS);
		});
		const before = auth.result.current.sessionId;
		mockClientSocket = false;
		await wake.rerender(<WakeOnForeground />);
		await act(async () => {
			await jest.advanceTimersByTimeAsync(RETRY_MS + FOREGROUND_GRACE_MS);
		});
		await auth.rerender({});
		const woken = auth.result.current.sessionId;
		expect(woken).not.toBe(before);
		// The fresh token restarts the socket, and the outbox can drain: one
		// wake, no more probes while it stays up.
		await expect(
			auth.result.current.getToken({ template: "convex" }),
		).resolves.toBeNull();
		mockClientSocket = true;
		mockClerkToken.mockClear();
		await act(async () => {
			await jest.advanceTimersByTimeAsync(3 * RETRY_MS);
		});
		await auth.rerender({});
		expect(auth.result.current.sessionId).toBe(woken);
		expect(mockClerkToken).not.toHaveBeenCalledWith({ skipCache: true });
	});

	it("leaves another session alone when the probe answers after a switch", async () => {
		jest.useFakeTimers();
		mockConnection = { isWebSocketConnected: false };
		let answer: (token: string) => void = () => {};
		mockClerkToken.mockImplementation(
			(options?: { skipCache?: boolean; template?: string }) =>
				options?.skipCache && !options.template
					? new Promise<string>((resolve) => {
							answer = resolve;
						})
					: Promise.resolve("jwt-2"),
		);
		const auth = await renderHook(() => useAuthWithReauth());
		const gate = await render(<WakeOnForeground />);
		await foreground();
		await act(async () => {
			await jest.advanceTimersByTimeAsync(FOREGROUND_GRACE_MS);
		});
		// Another account signs in while the probe is out.
		mockSession = { isSignedIn: true, userId: "u2", sessionId: "sess_2" };
		await auth.rerender({});
		await gate.rerender(<WakeOnForeground />);
		const before = auth.result.current.sessionId;
		await act(async () => {
			answer("jwt");
		});
		await auth.rerender({});
		expect(auth.result.current.sessionId).toBe(before);
		// The new account's first token is its own, never answered empty.
		await expect(
			auth.result.current.getToken({ template: "convex" }),
		).resolves.toBe("jwt-2");
	});
});
