/** Convex signs in again once signal is back (APP-1244). */
import { render, renderHook } from "@testing-library/react-native";
import { ReauthOnReconnect, useAuthWithReauth } from "./reauth";

let mockConvex = { isAuthenticated: true, isLoading: false };
let mockConnection = { isWebSocketConnected: true, connectionCount: 1 };
jest.mock("convex/react", () => ({
	useConvexAuth: () => mockConvex,
	useConvexConnectionState: () => mockConnection,
}));
jest.mock("@clerk/expo", () => ({
	useAuth: () => ({ isSignedIn: true, sessionId: "sess_1" }),
}));

it("changes the session id Convex watches once per reconnect without auth", async () => {
	const { result } = await renderHook(() => useAuthWithReauth());
	const before = result.current.sessionId;
	const view = await render(<ReauthOnReconnect />);
	expect(result.current.sessionId).toBe(before);
	// Back in signal, Convex signed out by a failed offline refresh.
	mockConvex = { isAuthenticated: false, isLoading: false };
	mockConnection = { isWebSocketConnected: true, connectionCount: 2 };
	await view.rerender(<ReauthOnReconnect />);
	const after = result.current.sessionId;
	expect(after).not.toBe(before);
	expect(after?.startsWith("sess_1#")).toBe(true);
	// The same connection does not ask again.
	await view.rerender(<ReauthOnReconnect />);
	expect(result.current.sessionId).toBe(after);
});
