import { useState } from "react";
import {
	PREFERENCE_KEYS,
	readPreference,
	writePreference,
} from "../../../prefs/local-preference";

/** How much the target ring magnifies the map inside it. */
export const RING_ZOOMS = [1, 1.5, 2, 2.5] as const;
export type RingZoom = (typeof RING_ZOOMS)[number];

const DEFAULT_RING_ZOOM: RingZoom = 1.5;

export function readRingZoom(): RingZoom {
	const stored = readPreference(PREFERENCE_KEYS.ringZoom);
	return (
		RING_ZOOMS.find((zoom) => String(zoom) === stored) ?? DEFAULT_RING_ZOOM
	);
}

/** Kept on this phone. */
export function useRingZoom() {
	const [ringZoom, setRingZoom] = useState(readRingZoom);
	return {
		ringZoom,
		setRingZoom: (zoom: RingZoom) => {
			setRingZoom(zoom);
			writePreference(PREFERENCE_KEYS.ringZoom, String(zoom));
		},
	};
}
