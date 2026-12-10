import { playEn, playNl } from "../../../i18n/messages/play";
import type { PlayStatus } from "./play-model";
import { playNotice } from "./play-notice";

const standing = "Skins · Eric 2";
const notice = (status: PlayStatus | null, simulated = false) =>
	playNotice({ status, standing, simulated }, playNl);

describe("playNotice", () => {
	it("puts what the numbers are worth before where the game stands", () => {
		expect(notice({ kind: "offHole" })).toEqual({
			kind: "offHole",
			text: "Niet op deze hole · vanaf de tee",
			spoken: playNl.offHole,
		});
		expect(notice(null)).toEqual({
			kind: "game",
			text: standing,
			spoken: standing,
		});
	});

	it("says how weak the GPS is", () => {
		expect(notice({ kind: "weak", meters: 18 })?.text).toBe("GPS ±18 m");
	});

	it("speaks the offline notice in full", () => {
		const offline = playNotice(
			{ status: { kind: "offline" }, standing: null, simulated: false },
			playEn,
		);
		expect(offline?.text).toBe("Offline · saved copy");
		expect(offline?.spoken).toBe(playEn.offlineBanner);
	});

	it("is absent without a game, and in a simulation", () => {
		expect(
			playNotice({ status: null, standing: null, simulated: false }, playNl),
		).toBeNull();
		expect(notice(null, true)).toBeNull();
	});
});
