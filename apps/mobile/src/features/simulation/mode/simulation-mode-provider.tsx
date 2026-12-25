import { useAuth } from "@clerk/expo";
import { type ReactNode, useCallback, useMemo, useState } from "react";
import { SimulationModeContext } from "./use-simulation-mode";

// In memory on purpose: a restarted app is back in the real round. Kept
// here, per account, so the session gate unmounting the screens through an
// auth lapse does not end a simulation (APP-2146).
let remembered: { account: string; simulating: boolean } | null = null;

export function SimulationModeProvider({ children }: { children: ReactNode }) {
	const { userId } = useAuth();
	const [simulating, setState] = useState(
		() => !!userId && remembered?.account === userId && remembered.simulating,
	);
	const setSimulating = useCallback(
		(next: boolean) => {
			remembered = userId ? { account: userId, simulating: next } : null;
			setState(next);
		},
		[userId],
	);
	const value = useMemo(
		() => ({ simulating, setSimulating }),
		[simulating, setSimulating],
	);
	return (
		<SimulationModeContext.Provider value={value}>
			{children}
		</SimulationModeContext.Provider>
	);
}
