/** Convex stays signed in through a dead zone, or signs in again (APP-1244). */
import { act, render, renderHook } from "@testing-library/react-native";
import type { ConvexReactClient } from "convex/react";
import {
	ATTEMPT_MS,
	CONNECTED_WAIT_MAX_MS,
	RETRY_MS,
	ReauthOnReconnect,
	useAuthWithReauth,
	waitingGetToken,
	watchConvexSocket,
} from "./reauth";

let mockConvex = { isAuthenticated: true, isLoading: false };
let mockConnection = { isWebSocketConnected: true };
jest.mock("convex/react", () => ({
	useConvexAuth: () => mockConvex,
	useConvexConnectionState: () => mockConnection,
}));
jest.mock("@clerk/expo", () => ({
	useAuth: () => ({
		isSignedIn: true,
		userId: "u1",
		sessionId: "sess_1",
		getToken: jest.fn(),
	}),
}));

watchConvexSocket({
	connectionState: () => mockConnection,
} as unknown as ConvexReactClient);

beforeEach(() => {
	mockConvex = { isAuthenticated: true, isLoading: false };
	mockConnection = { isWebSocketConnected: true };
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
