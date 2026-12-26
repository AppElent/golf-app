import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react-native";
import { getFunctionName } from "convex/server";
import { useQuery } from "../../../convex/query-cache";
import { LocaleProvider } from "../../../i18n";
import {
	PREFERENCE_KEYS,
	writePreference,
} from "../../../prefs/local-preference";
import { AppearanceProvider } from "../../../theme";
import { NoteRecoveryProvider } from "../history/note-recovery";
import { RoundNotes } from "../history/round-notes";
import { RoundCompleteScreen } from "./round-complete-screen";

jest.mock("react-native-safe-area-context", () => ({
	useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
// The React Native drawing, which the test renderer can read.
jest.mock("../../../ui/inset-list", () =>
	jest.requireActual("../../../ui/inset-list.tsx"),
);
const mockPage = jest.fn();
jest.mock("../../../convex/query-cache", () => ({
	useQuery: jest.fn(),
	usePaginatedQuery: () => mockPage(),
}));
const mockSetEntered = Object.assign(jest.fn().mockResolvedValue(null), {
	withOptimisticUpdate: jest.fn().mockImplementation(() => mockSetEntered),
});
jest.mock("convex/react", () => ({ useMutation: () => mockSetEntered }));
const mockToastError = jest.fn();
jest.mock("../../../ui/toast", () => ({
	useToast: () => ({ error: mockToastError }),
}));
const mockConfirm = jest.fn();
jest.mock("../../../ui/confirm-dialog", () => ({
	useConfirm: () => mockConfirm,
}));
const mockDismissTo = jest.fn();
const mockPush = jest.fn();
jest.mock("expo-router", () => ({
	usePreventRemove: jest.fn(),
	useLocalSearchParams: () => ({ roundId: "round" }),
	useRouter: () => ({ dismissTo: mockDismissTo, push: mockPush }),
}));
const mockShare = jest.fn();
jest.mock("../history/round-share", () => ({
	shareRound: (...args: unknown[]) => mockShare(...args),
}));
const mockLeakOpened = jest.fn();
jest.mock("../../stats/leak/round-leak-line", () => {
	const { Pressable, Text } =
		jest.requireActual<typeof import("react-native")>("react-native");
	return {
		RoundLeakLine: ({
			onBeforeOpen,
		}: {
			onBeforeOpen: () => boolean | Promise<boolean>;
		}) => (
			<Pressable
				accessibilityRole="button"
				onPress={async () => {
					if (await onBeforeOpen()) mockLeakOpened();
				}}
			>
				<Text>leak line</Text>
			</Pressable>
		),
	};
});

const holes = Array.from({ length: 9 }, (_, i) => ({
	ref: String(i + 10),
	par: 4,
	strokeIndex: i + 1,
}));

async function open(round: object, queries: Record<string, unknown> = {}) {
	writePreference(PREFERENCE_KEYS.locale, "nl");
	const detail = {
		round: {
			_id: "round",
			status: "finished",
			format: "stroke",
			startedAt: Date.UTC(2026, 11, 5, 12),
			holeRefs: holes.map(({ ref }) => ref),
			players: [{ name: "Eric", playingHandicap: 9 }],
			scoreDifferential: 12.1,
			...round,
		},
		course: { name: "Golfclub De Pan" },
		tee: { name: "Geel" },
		holes,
		scores: holes.map((_, holeIndex) =>
			holeIndex === 3
				? { holeIndex, playerIndex: 0, nr: true }
				: { holeIndex, playerIndex: 0, strokes: holeIndex === 0 ? 3 : 5 },
		),
	};
	const results: Record<string, unknown> = {
		"rounds:detail": detail,
		...queries,
	};
	jest
		.mocked(useQuery)
		.mockImplementation(
			(ref: unknown, ..._rest: unknown[]) =>
				results[getFunctionName(ref as never)] as never,
		);
	let onDetail = false;
	const tree = () => (
		<AppearanceProvider>
			<LocaleProvider>
				<NoteRecoveryProvider>
					{onDetail ? (
						<RoundNotes guardExit roundId={"round" as never} notes="A" />
					) : (
						<RoundCompleteScreen />
					)}
				</NoteRecoveryProvider>
			</LocaleProvider>
		</AppearanceProvider>
	);
	const view = await render(tree());
	return {
		detail,
		results,
		showDetail: () => {
			onDetail = true;
			return view.rerender(tree());
		},
		refresh: () => view.rerender(tree()),
	};
}

describe("RoundCompleteScreen", () => {
	beforeEach(() => {
		mockDismissTo.mockClear();
		mockConfirm.mockReset();
		mockPage.mockReturnValue({
			status: "Exhausted",
			results: [12.1, 16, 18, 20].map((differential, index) => ({
				_id: index === 0 ? "round" : String(index),
				startedAt: 10 - index,
				differential,
				courseId: "course",
				teeId: "tee",
				holes: holes.map((hole, i) => ({
					...hole,
					strokes: index === 0 && i < 2 ? 4 : 5,
				})),
			})),
		});
		mockSetEntered.mockClear();
		mockShare.mockClear();
	});

	it("waits for the entire history before claiming a lifetime record", async () => {
		const loadMore = jest.fn();
		mockPage.mockReturnValue({
			...mockPage(),
			status: "CanLoadMore",
			loadMore,
		});
		await open({});
		expect(loadMore).toHaveBeenCalledWith(50);
		expect(screen.queryByText(/Beste 9 holes ooit/)).toBeNull();
	});

	it("shows the handicap change before older personal-best pages arrive", async () => {
		const page = mockPage();
		mockPage.mockReturnValue({
			...page,
			status: "CanLoadMore",
			loadMore: jest.fn(),
			results: [
				...page.results,
				...Array.from({ length: 17 }, (_, i) => ({
					...page.results[1],
					_id: String(i + 5),
					differential: null,
				})),
			],
		});
		await open({});
		expect(screen.getByText("14,0 → 11,1")).toBeTruthy();
		expect(screen.queryByText(/Beste 9 holes ooit/)).toBeNull();
	});

	it.each(["retry", "new edit"])(
		"recovers a failed offline note until a successful %s",
		async (action) => {
			const { showDetail } = await open({ notes: "A" });
			await fireEvent.changeText(screen.getByLabelText("Notities"), "B");
			let fail!: () => void;
			mockSetEntered.mockReturnValueOnce(
				new Promise((_, reject) => {
					fail = () => reject(new Error("rejected"));
				}),
			);
			mockConfirm.mockResolvedValueOnce(true);
			jest.useFakeTimers();
			try {
				await fireEvent.press(screen.getByRole("button", { name: "Klaar" }));
				await act(async () => {
					jest.advanceTimersByTime(4000);
				});
				expect(mockDismissTo).toHaveBeenCalledTimes(1);
				await showDetail();
				await act(async () => fail());
				expect(screen.getByDisplayValue("A")).toBeTruthy();
				if (action === "new edit") {
					const field = screen.getByDisplayValue("A");
					await fireEvent.changeText(field, "C");
					await fireEvent(field, "blur");
					expect(mockSetEntered).toHaveBeenLastCalledWith(
						expect.objectContaining({ notes: "C" }),
					);
					expect(screen.queryByText("Dit concept opslaan")).toBeNull();
					expect(screen.getByDisplayValue("C")).toBeTruthy();
					return;
				}
				mockSetEntered.mockRejectedValueOnce(new Error("still offline"));
				await fireEvent.press(screen.getByText("Dit concept opslaan"));
				expect(screen.getByText("Dit concept opslaan")).toBeEnabled();
				await fireEvent.press(screen.getByText("Dit concept opslaan"));
				expect(screen.queryByText("Dit concept opslaan")).toBeNull();
				expect(screen.getByDisplayValue("B")).toBeTruthy();
				expect(mockSetEntered).toHaveBeenCalledTimes(3);
				expect(mockSetEntered).toHaveBeenLastCalledWith(
					expect.objectContaining({ notes: "B" }),
				);
			} finally {
				jest.useRealTimers();
			}
		},
	);

	it("keeps the draft if a delayed write fails while choosing to leave", async () => {
		await open({ notes: "A" });
		await fireEvent.changeText(screen.getByLabelText("Notities"), "B");
		let fail!: () => void;
		let leave!: () => void;
		mockSetEntered.mockReturnValueOnce(
			new Promise((_, reject) => {
				fail = () => reject(new Error("rejected"));
			}),
		);
		mockConfirm.mockReturnValueOnce(
			new Promise((resolve) => {
				leave = () => resolve(true);
			}),
		);
		jest.useFakeTimers();
		try {
			await fireEvent.press(screen.getByRole("button", { name: "Klaar" }));
			await act(async () => {
				jest.advanceTimersByTime(4000);
			});
			await act(async () => fail());
			await act(async () => leave());
			expect(mockDismissTo).not.toHaveBeenCalled();
			expect(screen.getByDisplayValue("B").props.editable).toBe(true);
		} finally {
			jest.useRealTimers();
		}
	});

	it("leads with the score and shows what the round did", async () => {
		await open({});
		expect(screen.getByText("Ronde klaar")).toBeTruthy();
		expect(screen.getByText("Geschatte differential")).toBeTruthy();
		expect(screen.getByLabelText(/^38 slagen, /)).toBeTruthy();
		expect(
			screen.getByText("Telt mee voor je indicatieve handicap"),
		).toBeTruthy();
		// 20, 18, 16 → 14; with 12,1 four rounds: 12,1 − 1.
		expect(screen.getByText("14,0 → 11,1")).toBeTruthy();
		expect(screen.getByText("Hole 10 · −1")).toBeTruthy();
		expect(screen.getByText("Beste 9 holes ooit: 43")).toBeTruthy();
		expect(screen.getByText("Was 45")).toBeTruthy();
		expect(screen.queryByText("Qualifying kaart")).toBeNull();
		// Hole 13 was picked up: the hero sums 8 of 9 holes.
		expect(screen.getByText(/^Over 8 van 9 holes · 1 /)).toBeTruthy();
	});

	it("closes onto round detail with Klaar, and shares the round", async () => {
		await open({});
		await fireEvent.press(screen.getByRole("button", { name: "Delen" }));
		expect(mockShare.mock.calls[0][1]).toContain("🏆 Beste 9 holes ooit: 43");
		const partial = "Over 8 van 9 holes · 1 opgeraapt";
		expect(mockShare.mock.calls[0][1]).toContain(partial);
		expect(
			screen.getAllByText(partial, { includeHiddenElements: true }),
		).toHaveLength(2);
		await fireEvent.press(screen.getByRole("button", { name: "Klaar" }));
		expect(mockDismissTo).toHaveBeenCalledWith({
			pathname: "/rounds/[roundId]",
			params: { roundId: "round" },
		});
	});

	it("opens the notes field from Notitie toevoegen", async () => {
		await open({});
		expect(screen.queryByText("Notities")).toBeNull();
		await fireEvent.press(
			screen.getByRole("button", { name: "Notitie toevoegen" }),
		);
		expect(screen.getByText("Notities")).toBeTruthy();
	});

	it("saves a typed note before Klaar closes, and stays open when it fails", async () => {
		await open({});
		await fireEvent.press(
			screen.getByRole("button", { name: "Notitie toevoegen" }),
		);
		const field = screen.getByLabelText("Notities");
		await fireEvent.changeText(field, "Wind op de 7");
		mockSetEntered.mockRejectedValueOnce(new Error("offline"));
		await fireEvent.press(screen.getByRole("button", { name: "Klaar" }));
		await waitFor(() => expect(mockSetEntered).toHaveBeenCalledTimes(1));
		expect(mockDismissTo).not.toHaveBeenCalled();
		await fireEvent.press(screen.getByRole("button", { name: "Klaar" }));
		await waitFor(() => expect(mockDismissTo).toHaveBeenCalledTimes(1));
		expect(mockSetEntered).toHaveBeenLastCalledWith(
			expect.objectContaining({ roundId: "round", notes: "Wind op de 7" }),
		);
	});

	it("locks the note while Klaar saves it, so what closes is what was typed", async () => {
		await open({});
		await fireEvent.press(
			screen.getByRole("button", { name: "Notitie toevoegen" }),
		);
		await fireEvent.changeText(screen.getByLabelText("Notities"), "A");
		let ack = () => {};
		mockSetEntered.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					ack = () => resolve(null);
				}),
		);
		await fireEvent.press(screen.getByRole("button", { name: "Klaar" }));
		expect(screen.getByLabelText("Notities").props.editable).toBe(false);
		await act(async () => ack());
		await waitFor(() => expect(mockDismissTo).toHaveBeenCalledTimes(1));
	});

	it.each([true, false])(
		"lets a golfer leave (%s) or stay during a pending save without navigating on late acknowledgement",
		async (leave) => {
			await open({ notes: "A" });
			await fireEvent.changeText(screen.getByLabelText("Notities"), "B");
			let ack!: () => void;
			mockSetEntered.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						ack = () => resolve(null);
					}),
			);
			mockConfirm.mockResolvedValueOnce(leave);
			jest.useFakeTimers();
			try {
				await fireEvent.press(screen.getByRole("button", { name: "Klaar" }));
				await act(async () => {
					jest.advanceTimersByTime(4000);
				});
				expect(mockConfirm).toHaveBeenCalledWith(
					expect.objectContaining({
						confirmLabel: "Ronde sluiten",
						cancelLabel: "Hier blijven",
					}),
				);
				expect(mockDismissTo).toHaveBeenCalledTimes(leave ? 1 : 0);
				if (!leave) {
					expect(screen.getByLabelText("Notities").props.editable).toBe(true);
					await fireEvent.changeText(screen.getByLabelText("Notities"), "C");
					await fireEvent(screen.getByLabelText("Notities"), "blur");
				}
				await act(async () => ack());
				expect(mockDismissTo).toHaveBeenCalledTimes(leave ? 1 : 0);
				expect(mockSetEntered.mock.calls.map(([args]) => args.notes)).toEqual(
					leave ? ["B"] : ["B", "C"],
				);
			} finally {
				jest.useRealTimers();
			}
		},
	);

	it("saves a typed note before the leak line opens its detail", async () => {
		mockLeakOpened.mockClear();
		await open({});
		await fireEvent.press(
			screen.getByRole("button", { name: "Notitie toevoegen" }),
		);
		await fireEvent.changeText(screen.getByLabelText("Notities"), "Putten");
		mockSetEntered.mockRejectedValueOnce(new Error("offline"));
		await fireEvent.press(screen.getByRole("button", { name: "leak line" }));
		await waitFor(() => expect(mockSetEntered).toHaveBeenCalledTimes(1));
		expect(mockLeakOpened).not.toHaveBeenCalled();
		expect(mockDismissTo).not.toHaveBeenCalled();
		await fireEvent.press(screen.getByRole("button", { name: "leak line" }));
		await waitFor(() => expect(mockLeakOpened).toHaveBeenCalledTimes(1));
		expect(mockDismissTo).toHaveBeenCalledTimes(1);
	});

	it("says nothing about counting before there is an index", async () => {
		mockPage.mockReturnValue({
			...mockPage(),
			results: mockPage().results.slice(0, 2),
		});
		await open({});
		expect(screen.getByText("12,1")).toBeTruthy();
		expect(screen.queryByText(/^Telt (niet )?mee/)).toBeNull();
	});

	it("shows the net score over just the seven holes both teams played", async () => {
		const { detail, results, refresh } = await open({});
		results["rounds:detail"] = {
			...detail,
			round: {
				...detail.round,
				scoreDifferential: undefined,
				format: "scramble",
				players: ["Eric", "Jan", "Jo", "Anne"].map((name, i) => ({
					name,
					playingHandicap: i < 2 ? 10 : 0,
				})),
				teams: [{ playerIndexes: [0, 1] }, { playerIndexes: [2, 3] }],
			},
			scores: holes
				.slice(0, 7)
				.flatMap((_, holeIndex) =>
					[0, 1].map((playerIndex) => ({ holeIndex, playerIndex, strokes: 5 })),
				),
		};
		await refresh();
		expect(screen.getByText("Netto")).toBeTruthy();
		expect(screen.getByText("30")).toBeTruthy();
		await fireEvent.press(screen.getByRole("button", { name: "Delen" }));
		expect(mockShare.mock.calls[0][1]).toContain("Team 1 30 · Team 2 35");
		expect(mockShare.mock.calls[0][1]).toContain("Over 7 van 9 holes");
	});

	it("follows the optimistic qualifying entry and Convex rollback after rejection", async () => {
		const { detail, results, refresh } = await open({
			qualifying: { marker: "Jan" },
		});
		const toggle = () =>
			screen.getByRole("switch", { name: "Ingevoerd in GOLF.NL" });
		const optimistic =
			mockSetEntered.withOptimisticUpdate.mock.calls.at(-1)?.[0];
		let reject!: () => void;
		mockSetEntered.mockImplementationOnce((args) => {
			optimistic(
				{
					getQuery: () => detail,
					setQuery: (_ref: unknown, _args: unknown, next: unknown) => {
						results["rounds:detail"] = next;
					},
				},
				args,
			);
			return new Promise((_, fail) => {
				reject = () => fail(new Error("rejected"));
			});
		});
		await fireEvent(toggle(), "valueChange", true);
		await refresh();
		expect(toggle()).toBeChecked();
		// Convex removes the optimistic layer, revealing the unchanged server row.
		results["rounds:detail"] = detail;
		await act(async () => reject());
		await refresh();
		expect(toggle()).not.toBeChecked();
		expect(mockToastError).toHaveBeenCalledWith(
			"Opslaan lukte niet. Probeer het opnieuw.",
		);
	});

	it("lists a qualifying round's strokes in card order and marks it entered", async () => {
		await open({ qualifying: { marker: "Jan de Vries" } });
		expect(screen.getByText("Qualifying kaart")).toBeTruthy();
		expect(screen.getByText("Jan de Vries")).toBeTruthy();
		expect(screen.getByLabelText("Hole 10: 3")).toBeTruthy();
		expect(screen.getByLabelText("Hole 13: Opgepakt")).toBeTruthy();
		expect(screen.getByText(/is een hole die je hebt opgepakt/)).toBeTruthy();
		expect(screen.queryByText(/Holes zonder score/)).toBeNull();
		await fireEvent(
			screen.getByRole("switch", { name: "Ingevoerd in GOLF.NL" }),
			"valueChange",
			true,
		);
		expect(mockSetEntered).toHaveBeenCalledWith({
			roundId: "round",
			entered: true,
		});
	});
});
