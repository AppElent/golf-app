import { outboxNl } from "../../../i18n/messages/outbox";
import { playEn, playNl } from "../../../i18n/messages/play";
import type { OutboxEntry } from "../../rounds/outbox/outbox-model";
import { syncNotice } from "../../rounds/outbox/sync-notice";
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

	describe("with holes waiting for signal (APP-2163)", () => {
		const hole = (holeIndex: number): OutboxEntry => ({
			id: `h${holeIndex}`,
			at: 1,
			roundId: "r1" as OutboxEntry["roundId"],
			kind: "saveHole",
			args: { holeIndex, scores: [{ playerIndex: 0, strokes: 4 }] },
		});
		const sync = (entries: OutboxEntry[], connected = false) =>
			syncNotice({ entries, connected, synced: false }, outboxNl, "nl");

		it("keeps Geen GPS and counts the waiting holes beside it", () => {
			expect(
				playNotice(
					{
						status: { kind: "noGps" },
						standing,
						simulated: false,
						sync: sync([hole(0), hole(1), hole(2)]),
					},
					playNl,
				),
			).toEqual({
				kind: "noGps",
				text: "Geen GPS · vanaf de tee",
				spoken: `${playNl.noGps}. Offline · 3 holes wachten op sync.`,
				sync: { kind: "waiting", text: "3 holes" },
			});
		});

		it("counts them while they send, too", () => {
			expect(
				playNotice(
					{
						status: { kind: "weak", meters: 18 },
						standing,
						simulated: false,
						sync: sync([hole(0)], true),
					},
					playNl,
				)?.sync,
			).toEqual({ kind: "sending", text: "1 hole" });
		});

		it("adds no count when only other changes wait", () => {
			const other: OutboxEntry = {
				id: "c1",
				at: 1,
				roundId: "r1" as OutboxEntry["roundId"],
				kind: "setCurrentHole",
				args: { holeIndex: 2 },
			};
			expect(
				playNotice(
					{
						status: { kind: "noGps" },
						standing,
						simulated: false,
						sync: sync([other]),
					},
					playNl,
				)?.sync,
			).toBeUndefined();
		});

		it("lets the waiting notice take the line when GPS is fine", () => {
			expect(
				playNotice(
					{
						status: null,
						standing,
						simulated: false,
						sync: sync([hole(0), hole(1)]),
					},
					playNl,
				),
			).toEqual({
				kind: "waiting",
				text: "Offline · 2 holes wachten op sync",
				spoken: "Offline · 2 holes wachten op sync",
			});
		});
	});

	it("is absent without a game, and in a simulation", () => {
		expect(
			playNotice({ status: null, standing: null, simulated: false }, playNl),
		).toBeNull();
		expect(notice(null, true)).toBeNull();
	});
});
