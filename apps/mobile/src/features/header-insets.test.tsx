/**
 * The tab stacks have a transparent header on iOS, so a loading or empty state
 * outside a scroll view with automatic insets is drawn under the status bar.
 */
import {
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react-native";
import type { ReactNode } from "react";
import { LocaleProvider } from "../i18n";
import { AppearanceProvider } from "../theme";
import { ClubEditorScreen } from "./profile/clubs/club-editor-screen";
import { ClubsScreen } from "./profile/clubs/clubs-screen";
import { HandicapScreen } from "./profile/settings/handicap-screen";
import { HomeCourseScreen } from "./profile/settings/home-course-screen";
import { RoundDetailScreen } from "./rounds/history/round-detail-screen";
import { LeakScreen } from "./stats/leak/leak-screen";

/** Query results by function name; a missing one is still loading. */
let mockData: Record<string, unknown> = {};
const mockCreate = jest.fn(async (_club: { name: string }) => "club_1");

jest.mock("../convex/api", () => {
	const { anyApi } = jest.requireActual("convex/server");
	return { api: anyApi };
});
jest.mock("../convex/query-cache", () => {
	const { getFunctionName } = jest.requireActual("convex/server");
	const read = (query: never) => mockData[getFunctionName(query)];
	return { useQuery: read, useLiveQuery: read };
});
jest.mock("convex/react", () => ({ useMutation: () => mockCreate }));
jest.mock("./profile/use-units", () => ({ useUnits: () => "meters" }));
jest.mock("../ui/confirm-dialog", () => ({ useConfirm: () => jest.fn() }));
jest.mock("../ui/toast", () => ({ useToast: () => ({ error: jest.fn() }) }));
jest.mock("../ui/nav-header", () => ({ NavHeader: () => null }));
// The placeholder rows have no text to find them by.
jest.mock("../ui/skeleton", () => {
	const { Text } = jest.requireActual("react-native");
	return { SkeletonList: () => <Text>loading rows</Text> };
});
jest.mock("react-native-safe-area-context", () => ({
	useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock("expo-router", () => ({
	useFocusEffect: jest.fn(),
	useRouter: () => ({ back: jest.fn(), push: jest.fn() }),
	useLocalSearchParams: () => ({ clubId: "club_1", roundId: "round_1" }),
}));

const show = (ui: ReactNode) =>
	render(
		<AppearanceProvider>
			<LocaleProvider>{ui}</LocaleProvider>
		</AppearanceProvider>,
	);

/** Whether a scroll view that insets its content for the header holds `text`. */
function isBelowHeader(text: string) {
	for (let node = screen.getByText(text).parent; node; node = node.parent) {
		if (node.props.contentInsetAdjustmentBehavior === "automatic") return true;
	}
	return false;
}

beforeEach(() => {
	mockData = {};
	mockCreate.mockClear();
});

describe("content below the transparent header", () => {
	it("keeps the empty bag and its button there", async () => {
		mockData = { "clubs:list": [] };
		await show(<ClubsScreen />);
		expect(isBelowHeader("No clubs yet")).toBe(true);
		expect(isBelowHeader("Start with a standard bag")).toBe(true);
	});

	it("fills the empty bag from the button", async () => {
		mockData = { "clubs:list": [] };
		await show(<ClubsScreen />);
		await fireEvent.press(screen.getByText("Start with a standard bag"));
		await waitFor(() => expect(mockCreate).toHaveBeenCalled());
	});

	it.each([
		["the bag", <ClubsScreen key="bag" />],
		["the club editor", <ClubEditorScreen key="club" />],
		["Handicap", <HandicapScreen key="handicap" />],
		["Home course", <HomeCourseScreen key="course" />],
	])("keeps the loading rows of %s there", async (_name, ui) => {
		await show(ui);
		expect(isBelowHeader("loading rows")).toBe(true);
	});

	it("keeps a round that is not found there", async () => {
		mockData = { "rounds:detail": null };
		await show(<RoundDetailScreen />);
		expect(isBelowHeader("This round no longer exists.")).toBe(true);
	});

	it("keeps the leak screen without enough rounds there", async () => {
		mockData = { "rounds:leakRounds": { rounds: [], round: null } };
		await show(<LeakScreen />);
		expect(isBelowHeader("No stats yet")).toBe(true);
	});
});
