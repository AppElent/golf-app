/** Shared by `keyboard-space.ios.tsx` and `keyboard-space.tsx` (Android). */
import type { ReactNode } from "react";

export interface KeyboardSpaceProps {
	children: ReactNode;
	/**
	 * Empty room at the bottom of the children that the keyboard may cover, such
	 * as the home indicator's under a fixed button. iOS only.
	 */
	coverable?: number;
}
