import { isValidKey, keyFromFragment } from "@fairway/core/competition";
import { useCallback, useEffect, useState } from "react";

/**
 * The scorer's flight key on this device (APP-1731), per competition code.
 * It lives in localStorage so the card comes back after the browser closes.
 * It is a write permission, not data: losing it costs nothing the organiser
 * cannot resend.
 */

const storageKey = (code: string) => `fairway.live.${code}`;

export function readFlightKey(code: string): string | null {
	try {
		const key = localStorage.getItem(storageKey(code));
		return key && isValidKey(key) ? key : null;
	} catch {
		return null;
	}
}

/** After Convex rejected `rejected`: the key stored now if another tab
 *  replaced it, else none. */
export function nextFlightKey(code: string, rejected: string): string | null {
	const stored = readFlightKey(code);
	return stored === rejected ? null : stored;
}

export function writeFlightKey(code: string, key: string | null) {
	try {
		if (key) localStorage.setItem(storageKey(code), key);
		else localStorage.removeItem(storageKey(code));
	} catch {
		// Private mode without storage: the key lasts only while this card stays open.
	}
}

/**
 * The flight key for `code`: from a scorer link's fragment (stored, then
 * removed from the address bar so it is not shared by accident), else from
 * this device. `undefined` until read on the client.
 */
export function useFlightKey(code: string) {
	const [key, setKey] = useState<string | null | undefined>(undefined);
	useEffect(() => {
		const fromLink = keyFromFragment(window.location.hash);
		if (fromLink) {
			writeFlightKey(code, fromLink);
			history.replaceState(
				history.state,
				"",
				window.location.pathname + window.location.search,
			);
		}
		setKey(fromLink ?? readFlightKey(code));
	}, [code]);
	const update = useCallback(
		(next: string | null) => {
			writeFlightKey(code, next);
			setKey(next);
		},
		[code],
	);
	return [key, update] as const;
}
