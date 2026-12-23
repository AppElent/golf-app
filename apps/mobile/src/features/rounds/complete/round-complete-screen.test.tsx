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
import { RoundCompleteScreen } from "./round-complete-screen";

jest.mock("react-native-safe-area-context", () => ({
	useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
// The React Native drawing, which the test renderer can read.
jest.mock("../../../ui/inset-list", () =>
	jest.requireActual("../../../ui/inset-list.tsx"),
);
jest.mock("../../../convex/query-cache", () => ({ useQuery: jest.fn() }));
const mockSetEntered = Object.assign(jest.fn().mockResolvedValue(null), {
	withOptimisticUpdate: () => mockSetEntered,
});
jest.mock("convex/react", () => ({ useMutation: () => mockSetEntered }));
jest.mock("../../../ui/toast", () => ({
	useToast: () => ({ error: jest.fn() }),
}));
const mockBack = jest.fn();
const mockPush = jest.fn();
jest.mock("expo-router", () => ({
	useLocalSearchParams: () => ({ roundId: "round" }),
	useRouter: () => ({ back: mockBack, push: mockPush }),
}));
const mockShare = jest.fn();
jest.mock("../history/round-share", () => ({
	shareRound: (...args: unknown[]) => mockShare(...args),
}));
jest.mock("../history/share-card", () => {
	const { Text } =
		jest.requireActual<typeof import("react-native")>("react-native");
	return { ShareCard: () => <Text>share card</Text> };
});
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
		"rounds:personalBests": [
			{ kind: "bestEver", holeCount: 9, strokes: 43, previous: 45 },
		],
		"rounds:history": [
			{ _id: "round", differential: 12.1 },
			{ _id: "a", differential: 16 },
			{ _id: "b", differential: 18 },
			{ _id: "c", differential: 20 },
		],
		...queries,
	};
	jest
		.mocked(useQuery)
		.mockImplementation(
			(ref: unknown, ..._rest: unknown[]) =>
				results[getFunctionName(ref as never)] as never,
		);
	await render(
		<AppearanceProvider>
			<LocaleProvider>
				<RoundCompleteScreen />
			</LocaleProvider>
		</AppearanceProvider>,
	);
}

describe("RoundCompleteScreen", () => {
	beforeEach(() => {
		mockBack.mockClear();
		mockSetEntered.mockClear();
		mockShare.mockClear();
	});

	it("leads with the score and shows what the round did", async () => {
		await open({});
		expect(screen.getByText("Ronde klaar")).toBeTruthy();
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
		await fireEvent.press(screen.getByRole("button", { name: "Klaar" }));
		expect(mockBack).toHaveBeenCalledTimes(1);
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
		expect(mockBack).not.toHaveBeenCalled();
		await fireEvent.press(screen.getByRole("button", { name: "Klaar" }));
		await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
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
		await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
	});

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
		expect(mockBack).not.toHaveBeenCalled();
		await fireEvent.press(screen.getByRole("button", { name: "leak line" }));
		await waitFor(() => expect(mockLeakOpened).toHaveBeenCalledTimes(1));
		expect(mockBack).toHaveBeenCalledTimes(1);
	});

	it("says nothing about counting before there is an index", async () => {
		await open(
			{},
			{
				"rounds:history": [
					{ _id: "round", differential: 12.1 },
					{ _id: "a", differential: 16 },
				],
			},
		);
		expect(screen.getByText("12,1")).toBeTruthy();
		expect(screen.queryByText(/^Telt (niet )?mee/)).toBeNull();
	});

	it("lists a qualifying round's strokes in card order and marks it entered", async () => {
		await open({ qualifying: { marker: "Jan de Vries" } });
		expect(screen.getByText("Qualifying kaart")).toBeTruthy();
		expect(screen.getByText("Jan de Vries")).toBeTruthy();
		expect(screen.getByLabelText("Hole 10: 3")).toBeTruthy();
		expect(screen.getByLabelText("Hole 13: –")).toBeTruthy();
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
