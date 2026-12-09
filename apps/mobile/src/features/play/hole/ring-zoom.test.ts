import {
	PREFERENCE_KEYS,
	writePreference,
} from "../../../prefs/local-preference";
import { readRingZoom } from "./ring-zoom";

describe("readRingZoom", () => {
	it("is 1.5 until chosen, then what was chosen", () => {
		expect(readRingZoom()).toBe(1.5);
		writePreference(PREFERENCE_KEYS.ringZoom, "2.5");
		expect(readRingZoom()).toBe(2.5);
	});
	it("ignores a value it does not know", () => {
		writePreference(PREFERENCE_KEYS.ringZoom, "7");
		expect(readRingZoom()).toBe(1.5);
	});
});
