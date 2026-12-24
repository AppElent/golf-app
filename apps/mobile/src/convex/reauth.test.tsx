/** Convex stays signed in through a dead zone, or signs in again (APP-1244). */
import { act, render, renderHook } from "@testing-library/react-native";
import {
	RETRY_MS,
	ReauthOnReconnect,
	useAuthWithReauth,
	waitingGetToken,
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
		const token = waitingGetToken(() => ({ getToken, isSignedIn: true }))();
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
			waitingGetToken(() => ({ getToken, isSignedIn: true }))(),
		).resolves.toBeNull();
		expect(getToken).toHaveBeenCalledTimes(1);
	});

	it("gives up once Clerk signed out", async () => {
		const getToken = jest.fn().mockResolvedValue(null);
		await expect(
			waitingGetToken(() => ({ getToken, isSignedIn: false }))(),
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

	it("leaves a first sign-in alone", async () => {
		mockConvex = { isAuthenticated: false, isLoading: false };
		const { result } = await renderHook(() => useAuthWithReauth());
		const before = result.current.sessionId;
		await render(<ReauthOnReconnect />);
		expect(result.current.sessionId).toBe(before);
	});
});
