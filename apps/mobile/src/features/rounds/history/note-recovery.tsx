import { createContext, type ReactNode, useState } from "react";

// A pending completion write can fail after its editor has unmounted.
// Keep recovery scoped to the signed-in session and never replace a newer edit.
type Drafts = Record<string, string>;
export const NoteRecovery = createContext<{
	drafts: Drafts;
	update: (roundId: string, text: string | undefined) => void;
} | null>(null);

export function NoteRecoveryProvider({ children }: { children: ReactNode }) {
	const [drafts, setDrafts] = useState<Drafts>({});
	function update(roundId: string, text: string | undefined) {
		setDrafts((previous) => {
			const next = { ...previous };
			if (text === undefined) delete next[roundId];
			else next[roundId] = text;
			return next;
		});
	}
	return (
		<NoteRecovery.Provider value={{ drafts, update }}>
			{children}
		</NoteRecovery.Provider>
	);
}
