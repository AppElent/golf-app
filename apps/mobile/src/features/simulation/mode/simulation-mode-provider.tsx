import { useAuth } from "@clerk/expo";
import { type ReactNode, useCallback, useMemo, useState } from "react";
import { SimulationModeContext } from "./use-simulation-mode";

// In memory on purpose: a restarted app is back in the real round. Kept
// here, per Clerk session, so the session gate unmounting the screens through an
// auth lapse does not end a simulation (APP-2146).
let remembered: { session: string; simulating: boolean } | null = null;

export function SimulationModeProvider({ children }: { children: ReactNode }) {
	const { userId, sessionId } = useAuth();
	const session = userId && sessionId ? `${sessionId}:${userId}` : null;
	return (
		<SessionMode key={session} session={session}>
			{children}
		</SessionMode>
	);
}

function SessionMode({
	session,
	children,
}: {
	session: string | null;
	children: ReactNode;
}) {
	const [simulating, setState] = useState(
		() => !!session && remembered?.session === session && remembered.simulating,
	);
	const setSimulating = useCallback(
		(next: boolean) => {
			remembered = session ? { session, simulating: next } : null;
			setState(next);
		},
		[session],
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
