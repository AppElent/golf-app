import { fireEvent, render, screen } from "@testing-library/react-native";
import { useState } from "react";
import { StyleSheet, type ViewStyle } from "react-native";
import { AppearanceProvider } from "../theme";
import { ChoiceGrid, ChoiceTile } from "./choice-tile";
import { STACK_FONT_SCALE } from "./text-scale";

const mockWindow = { width: 375, height: 667, scale: 2, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
	__esModule: true,
	default: () => mockWindow,
}));
afterEach(() => {
	mockWindow.fontScale = 1;
});

const DEFAULT = 1;
/** `fontScale` at the largest accessibility text size. */
const LARGEST = 3.57;

type Node = {
	props: {
		style?: ViewStyle;
		accessibilityRole?: string;
		accessibilityLabel?: string;
	};
	children: (Node | string)[] | null;
};

const TILES = [
	{ label: "Strokeplay", detail: "Elke slag telt" },
	{ label: "Stableford", detail: "Punten per hole" },
	{ label: "Texas", detail: "2–4 spelers", disabled: true },
];

function Grid() {
	const [selected, setSelected] = useState("Strokeplay");
	return (
		<AppearanceProvider>
			<ChoiceGrid label="Spelvorm">
				{TILES.map((tile) => (
					<ChoiceTile
						key={tile.label}
						{...tile}
						selected={tile.label === selected}
						onPress={() => setSelected(tile.label)}
					/>
				))}
			</ChoiceGrid>
		</AppearanceProvider>
	);
}

/** Each line of the grid: its tiles by spoken label, `null` for an empty column. */
function lines() {
	const grid = screen.toJSON() as unknown as Node;
	return (grid.children as Node[]).map((row) => {
		expect(StyleSheet.flatten(row.props.style)?.flexDirection).toBe("row");
		return (row.children as Node[]).map((cell) => {
			// Equal shares of the line, so a tile alone on it is full width.
			expect(StyleSheet.flatten(cell.props.style)?.flex).toBe(1);
			return cell.props.accessibilityLabel ?? null;
		});
	});
}

const TWO_COLUMNS = [
	["Strokeplay, Elke slag telt", "Stableford, Punten per hole"],
	["Texas, 2–4 spelers", null],
];
const ONE_COLUMN = [
	["Strokeplay, Elke slag telt"],
	["Stableford, Punten per hole"],
	["Texas, 2–4 spelers"],
];

describe("ChoiceGrid", () => {
	it.each([
		["the default text size", DEFAULT, TWO_COLUMNS],
		["just below the threshold", STACK_FONT_SCALE - 0.01, TWO_COLUMNS],
		["the threshold", STACK_FONT_SCALE, ONE_COLUMN],
		["the largest text size", LARGEST, ONE_COLUMN],
	])("lays out its tiles at %s", async (_, fontScale, expected) => {
		mockWindow.fontScale = fontScale;
		await render(<Grid />);
		expect(lines()).toEqual(expected);
	});

	it("keeps the choice, the order and the spoken state when the text size changes", async () => {
		const view = await render(<Grid />);
		await fireEvent.press(screen.getByText("Stableford"));

		const spoken = () =>
			screen
				.getAllByRole("radio")
				.map(({ props }) => [
					props.accessibilityLabel,
					props.accessibilityState,
				]);
		const before = spoken();
		expect(before).toEqual([
			["Strokeplay, Elke slag telt", { checked: false, disabled: false }],
			["Stableford, Punten per hole", { checked: true, disabled: false }],
			["Texas, 2–4 spelers", { checked: false, disabled: true }],
		]);

		mockWindow.fontScale = LARGEST;
		await view.rerender(<Grid />);
		expect(lines()).toEqual(ONE_COLUMN);
		expect(spoken()).toEqual(before);
	});
});
