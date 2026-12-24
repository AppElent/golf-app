/** A simulation outlasts the session gate's remount, not an account (APP-2146). */
import { act, renderHook } from "@testing-library/react-native";
import { SimulationModeProvider } from "./simulation-mode-provider";
import { useSimulationMode } from "./use-simulation-mode";

let mockUserId: string | null = "u1";
jest.mock("@clerk/expo", () => ({
	useAuth: () => ({ userId: mockUserId }),
}));

const mount = () =>
	renderHook(() => useSimulationMode(), { wrapper: SimulationModeProvider });

it("is still on when the provider mounts again for the same account", async () => {
	const first = await mount();
	expect(first.result.current.simulating).toBe(false);
	await act(async () => first.result.current.setSimulating(true));
	expect(first.result.current.simulating).toBe(true);
	await first.unmount();
	const again = await mount();
	expect(again.result.current.simulating).toBe(true);
	await again.unmount();
	mockUserId = "u2";
	const other = await mount();
	expect(other.result.current.simulating).toBe(false);
});
