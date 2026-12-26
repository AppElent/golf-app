import { createContext, type ReactNode, useState } from "react";

// A pending completion write can fail after its editor has unmounted.
// Keep recovery scoped to the signed-in session and never replace a newer edit.
type Draft = { text: string; base: string | null };
type Drafts = Record<string, Draft>;
export const NoteRecovery = createContext<{
	drafts: Drafts;
	update: (roundId: string, draft: Draft | undefined) => void;
} | null>(null);

export function NoteRecoveryProvider({ children }: { children: ReactNode }) {
	const [drafts, setDrafts] = useState<Drafts>({});
	function update(roundId: string, draft: Draft | undefined) {
		setDrafts((previous) => {
			if (draft === undefined && !previous[roundId]) return previous;
			const next = { ...previous };
			if (draft === undefined) delete next[roundId];
			else next[roundId] = draft;
			return next;
		});
	}
	return (
		<NoteRecovery.Provider value={{ drafts, update }}>
			{children}
		</NoteRecovery.Provider>
	);
}
