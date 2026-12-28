import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { useLiveQuery } from "../../../convex/query-cache";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";
import { ScoreSheetScreen } from "./score-sheet-screen";

const mockMutation = jest.fn((_args: unknown) => Promise.resolve());
const mockRouter = { back: jest.fn(), replace: jest.fn() };
let mockHole = "0";

jest.mock("convex/react", () => ({ useMutation: () => mockMutation }));
jest.mock("../../../convex/query-cache", () => ({
	useLiveQuery: jest.fn(),
	useQuery: () => undefined,
}));
jest.mock("react-native-safe-area-context", () => ({
	useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("../use-active-round", () => ({
	useActiveRound: () => {
		throw new Error("a finished round's sheet never reads the active round");
	},
}));
jest.mock("../../profile/use-units", () => ({ useUnits: () => "meters" }));
const mockStartingClub = "Driver";
jest.mock("./use-tee-club", () => ({
	useTeeClub: () => ({ startingClub: mockStartingClub, bag: [] }),
}));
jest.mock("./use-finish-round", () => ({
	useFinishRound: () => ({ pending: false, error: null }),
}));
jest.mock("../../../ui/nav-header", () => ({ NavHeader: () => null }));
jest.mock("expo-router", () => {
	const { Pressable, Text } =
		jest.requireActual<typeof import("react-native")>("react-native");
	const Toolbar = ({ children }: { children: ReactNode }) => children;
	Toolbar.Button = ({
		children,
		onPress,
	}: {
		children: string;
		onPress: () => void;
	}) => (
		<Pressable accessibilityRole="button" onPress={onPress}>
			<Text>{children}</Text>
		</Pressable>
	);
	return {
		Stack: { Screen: () => null, Toolbar },
		useIsFocused: () => true,
		useLocalSearchParams: () => ({ hole: mockHole, roundId: "round" }),
		useRouter: () => mockRouter,
	};
});
jest.mock("expo-router/react-navigation", () => ({
	useHeaderHeight: () => 70,
}));

const holes = [1, 2, 3].map((n) => ({
	ref: String(n),
	par: 4,
	strokeIndex: n,
}));

/** A finished match: Eric and Piet, both scored on holes 1 and 2 only. */
function finished(status = "finished") {
	jest.mocked(useLiveQuery).mockReturnValue({
		round: {
			_id: "round",
			status,
			format: "match",
			formatOptions: { scoring: "gross" },
			currentHoleIndex: 2,
			players: [{ name: "Eric" }, { name: "Piet" }],
		},
		holes,
		scores: [0, 1].flatMap((holeIndex) => [
			{ holeIndex, playerIndex: 0, strokes: 5 },
			{ holeIndex, playerIndex: 1, strokes: 4 },
		]),
	});
}

const sheet = () => (
	<AppearanceProvider>
		<LocaleProvider>
			<ScoreSheetScreen />
		</LocaleProvider>
	</AppearanceProvider>
);

async function save() {
	await fireEvent.press(screen.getByRole("button", { name: "Save" }));
}

beforeEach(() => {
	mockMutation.mockClear();
	mockRouter.back.mockClear();
	mockRouter.replace.mockClear();
	mockHole = "0";
});

describe("fixing a finished round's hole (APP-2065)", () => {
	it("saves the flight partner's score through amend, then closes", async () => {
		finished();
		await render(sheet());
		await fireEvent.press(screen.getByRole("radio", { name: "Piet: 5" }));
		await save();

		expect(mockMutation).toHaveBeenCalledTimes(1);
		expect(mockMutation.mock.calls[0][0]).toEqual({
			operationId: expect.stringMatching(/^scores:round:0:/),
			roundId: "round",
			scores: [{ holeIndex: 0, playerIndex: 1, strokes: 5, nr: false }],
		});
		expect(mockRouter.back).toHaveBeenCalledTimes(1);
		expect(mockRouter.replace).not.toHaveBeenCalled();
	});

	it("never moves the round on, even on the last hole", async () => {
		finished();
		mockHole = "2";
		await render(sheet());
		await fireEvent.press(screen.getByRole("radio", { name: "Piet: 3" }));
		await save();

		const args = mockMutation.mock.calls[0][0] as Record<string, unknown>;
		expect(args).not.toHaveProperty("advanceTo");
		// The owner's untouched par on a hole they never played is left out.
		expect(args.scores).toEqual([
			{ holeIndex: 2, playerIndex: 1, strokes: 3, nr: false },
		]);
		expect(mockRouter.replace).not.toHaveBeenCalled();
	});

	it("saves the owner's par with the putts added on a hole they never played", async () => {
		finished();
		mockHole = "2";
		await render(sheet());
		await fireEvent.press(
			screen.getByRole("button", { name: "Increase Putts" }),
		);
		await save();

		const args = mockMutation.mock.calls[0][0] as { scores: unknown[] };
		expect(args.scores).toEqual([
			expect.objectContaining({
				holeIndex: 2,
				playerIndex: 0,
				// Marked, so a result another device stored meanwhile stays.
				startingPar: true,
				strokes: 4,
				nr: false,
				putts: expect.any(Number),
			}),
		]);
	});

	it("closes without a write when nothing changed", async () => {
		finished();
		await render(sheet());
		await save();
		expect(mockMutation).not.toHaveBeenCalled();
		expect(mockRouter.back).toHaveBeenCalledTimes(1);
	});

	it("refuses a round that is not finished", async () => {
		finished("active");
		await render(sheet());
		expect(screen.getByText("This round no longer exists.")).toBeTruthy();
	});
});
