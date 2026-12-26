import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { useQuery } from "../../../convex/query-cache";
import { LocaleProvider } from "../../../i18n";
import {
	PREFERENCE_KEYS,
	writePreference,
} from "../../../prefs/local-preference";
import { AppearanceProvider } from "../../../theme";
import { RoundDetailScreen } from "./round-detail-screen";
import { ShareCard } from "./share-card";

jest.mock("../../../convex/query-cache", () => ({ useQuery: jest.fn() }));
let mockWaiting: object | null = null;
let mockOutbox: object | null = null;
jest.mock("../outbox/use-finish-waiting-round", () => ({
	useFinishWaitingRound: () => mockWaiting,
}));
jest.mock("../outbox/outbox-context", () => ({
	useOptionalOutbox: () => mockOutbox,
}));
const mockAmend = jest.fn().mockResolvedValue(null);
jest.mock("convex/react", () => ({ useMutation: () => mockAmend }));
jest.mock("../../../ui/toast", () => ({
	useToast: () => ({ error: jest.fn() }),
}));
const mockConfirm = jest.fn();
jest.mock("../../../ui/confirm-dialog", () => ({
	useConfirm: () => mockConfirm,
}));
const mockGuard = {
	active: false,
	leave: async (_event: { repeat: () => void }) => {},
};
const mockPush = jest.fn();
jest.mock("../components/scorecard-rotation", () => ({
	useScorecardRotation: jest.fn(),
}));
jest.mock("expo-router", () => ({
	usePreventRemove: (active: boolean, leave: typeof mockGuard.leave) => {
		mockGuard.active = active;
		mockGuard.leave = leave;
	},
	useLocalSearchParams: () => ({ roundId: "round" }),
	useRouter: () => ({ back: jest.fn(), push: mockPush }),
}));
jest.mock("../../../ui/nav-header", () => {
	const { Text } =
		jest.requireActual<typeof import("react-native")>("react-native");
	return {
		NavHeader: ({ right }: { right?: { label: string } }) => (
			<Text>{right ? right.label : "no action"}</Text>
		),
	};
});
jest.mock("./use-delete-round", () => ({
	useDeleteRound: () => ({ pending: false, error: null }),
}));
jest.mock("./round-share", () => ({ shareRound: jest.fn() }));
jest.mock("./share-card", () => {
	const { Text } =
		jest.requireActual<typeof import("react-native")>("react-native");
	return { ShareCard: jest.fn(() => <Text>share card</Text>) };
});
jest.mock("../../stats/leak/round-leak-line", () => {
	const { Text } =
		jest.requireActual<typeof import("react-native")>("react-native");
	return { RoundLeakLine: () => <Text>leak line</Text> };
});

type Score = {
	holeIndex: number;
	playerIndex: number;
	strokes?: number;
	nr?: boolean;
	putts?: number;
};

const holes = Array.from({ length: 18 }, (_, i) => ({
	ref: String(i + 1),
	par: 4,
	strokeIndex: i + 1,
}));
/** Every hole in `strokes`, one entry per hole; null is a pick-up. */
const played = (strokes: (number | null)[], playerIndex = 0): Score[] =>
	strokes.map((n, holeIndex) =>
		n === null
			? { holeIndex, playerIndex, nr: true }
			: { holeIndex, playerIndex, strokes: n },
	);

async function open(round: object, scores: Score[]) {
	writePreference(PREFERENCE_KEYS.locale, "nl");
	jest.mocked(useQuery).mockReturnValue({
		round: {
			_id: "round",
			status: "finished",
			format: "stableford",
			startedAt: Date.UTC(2026, 11, 5, 12),
			holeRefs: holes.map(({ ref }) => ref),
			players: [{ name: "Eric", playingHandicap: 18 }],
			...round,
		},
		course: { name: "Golfclub De Pan" },
		tee: { name: "Geel" },
		holes,
		scores,
	});
	return render(tree());
}

const tree = () => (
	<AppearanceProvider>
		<LocaleProvider>
			<RoundDetailScreen />
		</LocaleProvider>
	</AppearanceProvider>
);

describe("RoundDetailScreen", () => {
	beforeEach(() => {
		mockAmend.mockClear();
		mockPush.mockClear();
		mockWaiting = null;
		mockOutbox = null;
	});

	it("draws a round finished without signal from the outbox, read-only, until it syncs (APP-2152)", async () => {
		const scores = played([4, 5, 3]);
		mockWaiting = {
			round: {
				_id: "round",
				status: "active",
				format: "stableford",
				startedAt: Date.UTC(2026, 11, 5, 12),
				holeRefs: holes.map(({ ref }) => ref),
				players: [{ name: "Eric", playingHandicap: 18 }],
				currentHoleIndex: 2,
			},
			course: { name: "Golfclub De Pan" },
			tee: { name: "Geel" },
			holes,
			scores,
			finishWaiting: true,
		};
		const finish = { kind: "finish", roundId: "round", args: {} };
		mockOutbox = {
			synced: false,
			entries: [
				{
					kind: "saveHole",
					roundId: "round",
					args: { holeIndex: 2, scores: [] },
				},
				finish,
			],
		};
		// Offline the server's answer never comes; the outbox copy needs none.
		const view = await open({ status: "active" }, []);
		jest.mocked(useQuery).mockReturnValue(undefined);
		await view.rerender(tree());
		expect(screen.getByText(/· Wacht op sync/)).toBeTruthy();
		expect(
			screen.getByText("Afgerond · wordt verstuurd zodra je bereik hebt"),
		).toBeTruthy();
		// The dots sit in the hole row, which a screen reader skips here.
		const hidden = { includeHiddenElements: true };
		expect(screen.getByTestId("waiting-2", hidden)).toBeTruthy();
		expect(screen.queryByTestId("waiting-1", hidden)).toBeNull();
		expect(screen.getByLabelText(/^Eric, Uit 12: /)).toBeTruthy();
		// A screen reader hears which hole waits, as the dot shows.
		expect(
			screen.getByLabelText(/hole 3: 3 slagen, totaal gelijk, Wacht op sync/),
		).toBeTruthy();
		expect(screen.queryByLabelText(/4 slagen, Wacht op sync/)).toBeNull();
		// Amend, notes and delete wait for the server to finish it.
		expect(screen.queryByText("Scores wijzigen")).toBeNull();
		expect(screen.queryByText("Ronde verwijderen")).toBeNull();
		expect(screen.queryByLabelText("Notities")).toBeNull();

		// Back in signal: the outbox drained and the server has it finished.
		mockWaiting = null;
		mockOutbox = { synced: true, justSettled: "round", entries: [] };
		jest.mocked(useQuery).mockReturnValue({
			round: {
				_id: "round",
				status: "finished",
				format: "stableford",
				startedAt: Date.UTC(2026, 11, 5, 12),
				holeRefs: holes.map(({ ref }) => ref),
				players: [{ name: "Eric", playingHandicap: 18 }],
			},
			course: { name: "Golfclub De Pan" },
			tee: { name: "Geel" },
			holes,
			scores,
		});
		await view.rerender(tree());
		expect(screen.getByTestId("round-sync")).toHaveTextContent(
			"Gesynchroniseerd",
		);
		expect(screen.queryByText(/Wacht op sync/)).toBeNull();
		expect(screen.getByText("Scores wijzigen")).toBeTruthy();
	});

	it("confirms a finish that landed before it mounted (APP-2163)", async () => {
		// A cold-start reconnect: the replay drained before detail opened.
		mockOutbox = { synced: true, justSettled: "round", entries: [] };
		await open({}, played([4, 5, 3]));
		expect(screen.getByTestId("round-sync")).toHaveTextContent(
			"Gesynchroniseerd",
		);
		expect(screen.getByText("Scores wijzigen")).toBeTruthy();
	});

	it("confirms a finish a late live answer settled, and lets it go (APP-2163)", async () => {
		mockOutbox = {
			synced: false,
			justSettled: null,
			entries: [{ kind: "finish", roundId: "round", args: {} }],
		};
		const view = await open({}, played([4, 5, 3]));
		expect(screen.getByText(/· Wacht op sync/)).toBeTruthy();
		// The live answer settles it; nothing drained, so `synced` stays off.
		mockOutbox = { synced: false, justSettled: "round", entries: [] };
		await view.rerender(tree());
		expect(screen.getByTestId("round-sync")).toHaveTextContent(
			"Gesynchroniseerd",
		);
		// The timer clears it: no lingering "landed" state.
		mockOutbox = { synced: false, justSettled: null, entries: [] };
		await view.rerender(tree());
		expect(screen.queryByTestId("round-sync")).toBeNull();
	});

	it("confirms nothing for another round's finish (APP-2163)", async () => {
		mockOutbox = { synced: true, justSettled: "other", entries: [] };
		await open({}, played([4, 5, 3]));
		expect(screen.queryByTestId("round-sync")).toBeNull();
	});

	it("stays read-only while its finish waits, though the server finished it elsewhere", async () => {
		mockOutbox = {
			synced: false,
			entries: [
				{
					kind: "saveHole",
					roundId: "round",
					args: {
						holeIndex: 0,
						scores: [{ playerIndex: 0, strokes: 7 }],
					},
				},
				{ kind: "finish", roundId: "round", args: {} },
			],
		};
		await open({}, played([4, 5, 3]));
		expect(screen.getByText(/· Wacht op sync/)).toBeTruthy();
		// The queued score is drawn over the server's.
		expect(screen.getByLabelText(/^Eric, Uit 15: /)).toBeTruthy();
		expect(screen.queryByText("Scores wijzigen")).toBeNull();
		expect(screen.queryByText("Ronde verwijderen")).toBeNull();
		expect(screen.queryByLabelText("Notities")).toBeNull();
	});

	it("says nothing is synced when its finish was refused, nor at a later drain", async () => {
		mockOutbox = {
			synced: false,
			entries: [{ kind: "finish", roundId: "round", args: {} }],
		};
		const view = await open({ status: "active" }, played([4]));
		mockWaiting = {
			...jest.mocked(useQuery).mock.results.at(-1)?.value,
			finishWaiting: true,
		};
		await view.rerender(tree());
		expect(screen.getByText(/· Wacht op sync/)).toBeTruthy();
		// Refused: the replay drops it and drains; the round stays active.
		mockWaiting = null;
		mockOutbox = { synced: true, justSettled: "round", entries: [] };
		await view.rerender(tree());
		expect(screen.queryByTestId("round-sync")).toBeNull();
		mockOutbox = { synced: false, justSettled: null, entries: [] };
		await view.rerender(tree());
		// Finished later from the play screen, other writes drain.
		const before = jest.mocked(useQuery).mock.results.at(-1)?.value;
		jest.mocked(useQuery).mockReturnValue({
			...before,
			round: { ...before.round, status: "finished" },
		});
		mockOutbox = { synced: true, justSettled: null, entries: [] };
		await view.rerender(tree());
		expect(screen.queryByTestId("round-sync")).toBeNull();
	});

	it("says when a finished round's scores were changed (APP-2065)", async () => {
		await open({}, played(holes.map(() => 5)));
		expect(screen.queryByText(/^Gewijzigd op/)).toBeNull();

		await open(
			{ amendedAt: new Date(2026, 11, 16, 20).getTime() },
			played(holes.map(() => 5)),
		);
		expect(screen.getByText("Gewijzigd op 16 december 2026")).toBeTruthy();
	});

	it("opens a hole's score sheet after Scores wijzigen (APP-2065)", async () => {
		await open({}, played(holes.map(() => 5)));
		// Read-only first: one row per nine, no cell buttons.
		expect(screen.getByLabelText(/^Eric, Uit 45: /)).toBeTruthy();
		expect(
			screen.queryByText("Tik op een hole om de scores te wijzigen."),
		).toBeNull();

		expect(screen.getByText("Ronde verwijderen")).toBeTruthy();
		await fireEvent.press(
			screen.getByRole("button", { name: "Scores wijzigen" }),
		);
		expect(
			screen.getByText("Tik op een hole om de scores te wijzigen."),
		).toBeTruthy();
		expect(screen.queryByText("Ronde verwijderen")).toBeNull();
		await fireEvent.press(
			screen.getByRole("button", {
				name: "Hole 7 bewerken, Eric, 5 slagen, totaal 7 boven",
			}),
		);
		expect(mockPush).toHaveBeenCalledWith({
			pathname: "/score",
			params: { hole: "6", roundId: "round" },
		});

		await fireEvent.press(screen.getByRole("button", { name: "Klaar" }));
		expect(screen.getByText("Ronde verwijderen")).toBeTruthy();
		expect(screen.getByLabelText(/^Eric, Uit 45: /)).toBeTruthy();
	});

	it("offers no score fixing on a round in play", async () => {
		await open({ status: "active", amendedAt: 1 }, played([4, 5, 3]));
		expect(screen.queryByText("Scores wijzigen")).toBeNull();
		expect(screen.queryByText(/^Gewijzigd op/)).toBeNull();
	});

	it("protects pending and failed edits until leaving is confirmed", async () => {
		let rejectSave = () => {};
		mockAmend.mockImplementationOnce(
			() =>
				new Promise((_resolve, reject) => {
					rejectSave = () => reject(new Error("offline"));
				}),
		);
		await open({ notes: "A" }, played(holes.map(() => 5)));
		const field = screen.getByDisplayValue("A");
		expect(mockGuard.active).toBe(false);
		await fireEvent.changeText(field, "B");
		expect(mockGuard.active).toBe(true);
		await fireEvent(field, "blur");
		const repeat = jest.fn();
		mockConfirm.mockResolvedValueOnce(false);
		await mockGuard.leave({ repeat });
		expect(repeat).not.toHaveBeenCalled();
		await act(async () => rejectSave());
		expect(mockGuard.active).toBe(true);
		expect(screen.getByDisplayValue("B")).toBeTruthy();
		mockConfirm.mockResolvedValueOnce(true);
		await act(async () => mockGuard.leave({ repeat }));
		expect(mockGuard.active).toBe(false);
		expect(repeat).toHaveBeenCalledTimes(1);
	});
	it("shows the notes and saves a change on blur (APP-2061)", async () => {
		await open({ notes: "wind 5 bft" }, played(holes.map(() => 5)));
		const field = screen.getByDisplayValue("wind 5 bft");
		await fireEvent.changeText(field, "  wind 5 bft, nieuwe driver ");
		await fireEvent(field, "blur");
		expect(mockGuard.active).toBe(false);
		expect(mockAmend).toHaveBeenCalledWith(
			expect.objectContaining({
				roundId: "round",
				notes: "wind 5 bft, nieuwe driver",
			}),
		);
	});

	it("saves a revert made while the first save is still in flight", async () => {
		let settle = () => {};
		mockAmend.mockImplementationOnce(
			() =>
				new Promise<null>((resolve) => {
					settle = () => resolve(null);
				}),
		);
		await open({ notes: "A" }, played(holes.map(() => 5)));
		const field = screen.getByDisplayValue("A");
		await fireEvent.changeText(field, "B");
		await fireEvent(field, "blur");
		await fireEvent.changeText(field, "A");
		await fireEvent(field, "blur");
		await act(async () => settle());
		expect(mockAmend.mock.calls.map(([args]) => args.notes)).toEqual([
			"B",
			"A",
		]);
	});

	it("sends a later edit after saves failed (APP-2061 review)", async () => {
		let fail = () => {};
		mockAmend.mockImplementationOnce(
			() =>
				new Promise<null>((_, reject) => {
					fail = () => reject(new Error("offline"));
				}),
		);
		await open({ notes: "A" }, played(holes.map(() => 5)));
		const field = screen.getByDisplayValue("A");
		await fireEvent.changeText(field, "B");
		await fireEvent(field, "blur");
		await fireEvent.changeText(field, "C");
		await fireEvent(field, "blur");
		await act(async () => fail());
		// The server still holds A: going back to B saves it.
		await fireEvent.changeText(field, "B");
		await fireEvent(field, "blur");
		expect(mockAmend.mock.calls.map(([args]) => args.notes)).toEqual([
			"B",
			"B",
		]);
	});

	it("keeps a stored differential over the under-9 explanation", async () => {
		await open(
			{ scoreDifferential: 20.1 },
			played(holes.slice(0, 8).map(() => 5)),
		);
		expect(screen.queryByText(/minder dan 9 holes/)).toBeNull();
	});

	it("does not save notes that did not change", async () => {
		await open({ notes: "wind" }, played(holes.map(() => 5)));
		await fireEvent(screen.getByDisplayValue("wind"), "blur");
		expect(mockAmend).not.toHaveBeenCalled();
	});

	it("says why a round under 9 holes does not count (APP-2061)", async () => {
		await open(
			{ scoreDifferential: null },
			played(holes.slice(0, 8).map(() => 5)),
		);
		expect(screen.getByText(/minder dan 9 holes/)).toBeTruthy();
	});

	it("leads a stableford round with score and points", async () => {
		await open({ scoreDifferential: 13.9 }, played(holes.map(() => 5)));
		expect(screen.getByLabelText("Score, 90, +18")).toBeTruthy();
		expect(screen.getByLabelText("Punten, 36")).toBeTruthy();
		expect(screen.getByLabelText("Netto, 72, E")).toBeTruthy();
		expect(screen.getByLabelText("Differential, 13,9")).toBeTruthy();
		expect(screen.queryByText(/^Over /)).toBeNull();
		expect(screen.getByLabelText("18 bogeys")).toBeTruthy();
		expect(screen.getByText("leak line")).toBeTruthy();
		expect(screen.getByText("Delen")).toBeTruthy();
		expect(screen.getByText("Ronde verwijderen")).toBeTruthy();
	});

	it("gives the share image the same stats as before", async () => {
		await open({ scoreDifferential: 13.9 }, played(holes.map(() => 5)));
		const [props] = jest.mocked(ShareCard).mock.lastCall ?? [];
		expect([
			props?.score,
			props?.toPar,
			...(props?.stats ?? []).map(({ label }) => label),
		]).toEqual(["90", "+18", "Netto", "Punten", "Differential"]);
	});

	it("keeps the off-screen share image away from screen readers", async () => {
		await open({}, played(holes.map(() => 5)));
		expect(screen.queryByText("share card")).toBeNull();
		expect(
			screen.getByText("share card", { includeHiddenElements: true }),
		).toBeTruthy();
	});

	it("says a hole was picked up", async () => {
		await open({}, played([null, ...holes.slice(1).map(() => 4)]));
		expect(screen.getByText("Over 17 van 18 holes · 1 opgeraapt")).toBeTruthy();
	});

	it("shows a round in play over the holes played so far", async () => {
		await open({ status: "active" }, played([4, 5, 3]));
		expect(screen.getByText(/ · Bezig$/)).toBeTruthy();
		expect(screen.getByText("Over 3 van 18 holes")).toBeTruthy();
		expect(screen.queryByText("leak line")).toBeNull();
		expect(screen.queryByText("Ronde verwijderen")).toBeNull();
	});

	it("has dashes, an empty card and nothing to share before the first score", async () => {
		await open({ status: "active" }, []);
		expect(screen.getByLabelText("Score, –")).toBeTruthy();
		expect(screen.getByLabelText("Punten, –")).toBeTruthy();
		expect(screen.getByText("Scorekaart")).toBeTruthy();
		expect(screen.queryByText("Beste hole")).toBeNull();
		expect(screen.getByText("no action")).toBeTruthy();
	});

	it("shows the team's score in a scramble", async () => {
		await open(
			{
				format: "scramble",
				formatOptions: { scoring: "gross" },
				players: [{ name: "Eric" }, { name: "Piet" }],
				teams: [{ playerIndexes: [0, 1] }],
			},
			played(holes.map(() => 4)),
		);
		expect(screen.getByLabelText("Teamscore, 72")).toBeTruthy();
		expect(screen.getByLabelText("T.o.v. par, E")).toBeTruthy();
		expect(
			screen.getByLabelText(/^Team, Uit 36: hole 1: 4 slagen, totaal gelijk; /),
		).toBeTruthy();
	});

	it("gives every side of a match a row", async () => {
		await open(
			{
				format: "match",
				formatOptions: { scoring: "net" },
				players: [
					{ name: "Eric", playingHandicap: 0 },
					{ name: "Piet", playingHandicap: 0 },
				],
			},
			[
				...played(holes.map(() => 4)),
				...played(
					holes.map(() => 5),
					1,
				),
			],
		);
		expect(screen.getByText("Eric wint 10&8")).toBeTruthy();
		expect(screen.getByLabelText(/^Eric, Uit 36: /)).toBeTruthy();
		expect(screen.getByLabelText(/^Piet, In 45: /)).toBeTruthy();
	});
});
