import {
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react-native";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";
import type { ActiveRound } from "../../rounds/use-active-round";
import { HomeSummaryScreen } from "./home-summary-screen";

/** A window that can take large text. */
const mockWindow = { width: 375, height: 667, scale: 2, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
	__esModule: true,
	default: () => mockWindow,
}));
const mockPush = jest.fn();
let mockActive: ActiveRound;

jest.mock("../../../convex/api", () => ({
	api: {
		rounds: { history: "history", abandon: "abandon" },
		settings: { get: "settings" },
	},
}));
jest.mock("../../../convex/query-cache", () => ({
	useQuery: (query: string) =>
		({ history: [], settings: { handicapIndex: 11.5 } })[query],
}));
jest.mock("convex/react", () => ({ useMutation: () => jest.fn() }));
jest.mock("expo-router", () => ({
	useRouter: () => ({ navigate: jest.fn(), push: mockPush }),
	useNavigation: () => ({ isFocused: () => true }),
}));
jest.mock("../../../ui/confirm-dialog", () => ({
	useConfirm: () => jest.fn(),
}));
jest.mock("../../../ui/toast", () => ({ useToast: () => ({}) }));
jest.mock("../../../updates/use-app-update", () => ({
	useAppUpdate: () => ({ ready: false, restart: jest.fn() }),
}));
// The React Native drawing of the rows: the SwiftUI one has no queryable text.
jest.mock("../../../ui/inset-list", () =>
	jest.requireActual("../../../ui/inset-list.tsx"),
);
jest.mock("../../rounds/use-active-round", () => ({
	useActiveRound: () => mockActive,
}));
jest.mock("../../simulation/mode/use-end-simulation", () => ({
	useEndSimulation: () => jest.fn(),
}));

const round = (simulated = false) =>
	({
		round: { _id: "round", currentHoleIndex: 1, simulated },
		course: { name: "De Oosterhoutse" },
		holes: [1, 2, 3].map((n) => ({ ref: String(n), par: 4, strokeIndex: n })),
		scores: [{ holeIndex: 0, playerIndex: 0, strokes: 5 }],
	}) as unknown as ActiveRound;

const home = (fontScale: number) => {
	mockWindow.fontScale = fontScale;
	return render(
		<AppearanceProvider>
			<LocaleProvider>
				<HomeSummaryScreen />
			</LocaleProvider>
		</AppearanceProvider>,
	);
};
const card = () =>
	screen.getByRole("button", { name: "Round in progress. De Oosterhoutse" });
const textColumn = () => within(card()).getByText("De Oosterhoutse").parent;

beforeEach(() => {
	jest.clearAllMocks();
	mockActive = round();
});

describe("the round in progress on Home (APP-1474)", () => {
	it("keeps Resume beside the text at the default size", async () => {
		await home(1);
		expect(card()).toHaveStyle({ flexDirection: "row", alignItems: "center" });
		expect(textColumn()).toHaveStyle({ flex: 1 });
	});

	// 1.35 is where the card stacks; 3.571 is the largest iOS text size.
	it.each([1.35, 3.571])(
		"puts Resume under the text at font scale %d",
		async (fontScale) => {
			await home(fontScale);
			expect(card()).toHaveStyle({
				flexDirection: "column",
				alignItems: "stretch",
			});
			expect(textColumn()).not.toHaveStyle({ flex: 1 });
			for (const text of [
				"Round in progress",
				"De Oosterhoutse",
				"Hole 2 · 1 of 3 played",
				"Resume",
			]) {
				// No line limit: the text wraps instead of being cut off.
				expect(
					within(card()).getByText(text).props.numberOfLines,
				).toBeUndefined();
			}
			await fireEvent.press(card());
			expect(mockPush).toHaveBeenCalledWith("/play");
		},
	);

	it("stacks a simulated round too", async () => {
		mockActive = round(true);
		await home(3.571);
		expect(card()).toHaveStyle({ flexDirection: "column" });
		expect(within(card()).getByText("Simulation — not saved")).toBeTruthy();
	});
});
