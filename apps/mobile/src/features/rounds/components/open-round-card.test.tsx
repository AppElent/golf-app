/** The open-round card on Home: Play while in progress, its scorecard while
 *  its finish waits to sync (APP-2152). */
import { fireEvent, render, screen } from "@testing-library/react-native";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";
import type { ActiveRound } from "../use-active-round";
import { OpenRoundCard } from "./open-round-card";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));

const active = {
	round: { _id: "r1", currentHoleIndex: 2, holeRefs: ["1", "2", "3"] },
	course: { name: "De Oosterhoutse" },
	holes: [1, 2, 3].map((n) => ({ ref: String(n), par: 4, strokeIndex: n })),
	scores: [{ holeIndex: 0, playerIndex: 0, strokes: 5 }],
} as unknown as ActiveRound;

const card = (props: { finishWaiting?: boolean }) =>
	render(
		<AppearanceProvider>
			<LocaleProvider>
				<OpenRoundCard active={active} {...props} />
			</LocaleProvider>
		</AppearanceProvider>,
	);

beforeEach(() => mockPush.mockClear());

it("opens Play for a round in progress", async () => {
	await card({});
	await fireEvent.press(screen.getByTestId("open-round"));
	expect(mockPush).toHaveBeenCalledWith("/play");
});

it("opens the scorecard of a round whose finish waits to sync", async () => {
	await card({ finishWaiting: true });
	const button = screen.getByTestId("open-round");
	expect(button).toBeEnabled();
	expect(button.props.accessibilityHint).toBe("Opens its scorecard");
	expect(screen.getByText(/Waiting to sync/)).toBeTruthy();
	await fireEvent.press(button);
	expect(mockPush).toHaveBeenCalledWith({
		pathname: "/rounds/[roundId]",
		params: { roundId: "r1" },
	});
});
