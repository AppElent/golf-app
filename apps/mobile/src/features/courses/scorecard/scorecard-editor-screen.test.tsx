import { act, fireEvent, screen, within } from "@testing-library/react-native";
import { ConvexError } from "convex/values";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { Text } from "react-native";
import ScorecardRoute from "../../../../app/(app)/(tabs)/(home)/scorecard/[courseId]";
import type { Id } from "../../../convex/api";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";
import { scorecardCardHref } from "../../rounds/setup/round-setup-model";
import { forgetAllPendingWrites } from "./pending-writes";
import { ScorecardEditorScreen } from "./scorecard-editor-screen";

const mocks = {
	save: jest.fn(),
	setSuggested: jest.fn(),
	confirm: jest.fn(),
	success: jest.fn(),
	detail: undefined as unknown,
};

jest.mock("../../../convex/api", () => {
	const { anyApi } =
		jest.requireActual<typeof import("convex/server")>("convex/server");
	return { api: anyApi };
});
jest.mock("convex/react", () => {
	const { getFunctionName } =
		jest.requireActual<typeof import("convex/server")>("convex/server");
	return {
		useMutation: (ref: never) =>
			getFunctionName(ref) === "courses:saveScorecard"
				? mocks.save
				: mocks.setSuggested,
	};
});
jest.mock("../../../convex/query-cache", () => ({
	useLiveQuery: () => mocks.detail,
}));
jest.mock("../../../feedback/haptics", () => ({
	haptics: new Proxy({}, { get: () => jest.fn() }),
}));
jest.mock("../../../ui/toast", () => ({
	useToast: () => ({ error: jest.fn(), success: mocks.success }),
}));
jest.mock("../../../ui/confirm-dialog", () => ({
	useConfirm: () => mocks.confirm,
}));
// The cross-platform rows, so the test can read and press them.
jest.mock("../../../ui/inset-list", () =>
	jest.requireActual("../../../ui/inset-list.tsx"),
);
type MockAction = { label: string; onPress: () => void; disabled?: boolean };
jest.mock("../../../ui/nav-header", () => {
	const { Pressable, Text } = jest.requireActual("react-native");
	return {
		NavHeader: ({ left, right }: { left?: MockAction; right?: MockAction }) => (
			<>
				{[left, right].map((a) =>
					a ? (
						<Pressable
							key={a.label}
							accessibilityState={{ disabled: a.disabled }}
							onPress={a.disabled ? undefined : a.onPress}
						>
							<Text>{a.label}</Text>
						</Pressable>
					) : null,
				)}
			</>
		),
	};
});

const COURSE = "course1" as Id<"courses">;

/** A 9-hole card with par and SI on holes 1 and 2, white tee for men. */
function detail() {
	return {
		course: {
			_id: COURSE,
			_creationTime: 1,
			name: "Duinen",
			club: "Noordwijkse",
			city: "Noordwijk",
			ownerId: "u1",
		},
		suggested: false,
		tees: [
			{
				name: "Wit · heren",
				marker: "white",
				courseRating: 71.2,
				slopeRating: 131,
			},
		],
		holes: Array.from({ length: 9 }, (_, i) => ({
			number: i + 1,
			...(i < 2 ? { par: 4, strokeIndex: i + 1 } : {}),
			...(i === 0 ? { lengths: { white: 350 } } : {}),
		})),
		geometry: null,
	};
}

beforeEach(() => {
	forgetAllPendingWrites();
	mocks.save.mockReset();
	mocks.setSuggested.mockReset();
	mocks.confirm.mockReset();
	mocks.success.mockReset();
	mocks.detail = detail();
});

async function open(resume = false) {
	await renderRouter(
		{
			_layout: () => (
				<AppearanceProvider>
					<LocaleProvider>
						<Stack />
					</LocaleProvider>
				</AppearanceProvider>
			),
			index: () => <Text>Setup</Text>,
			"scorecard/[courseId]": () => (
				<ScorecardEditorScreen courseId={COURSE} resume={resume} />
			),
		},
		{ initialUrl: "/" },
	);
	await act(async () => router.push(`/scorecard/${COURSE}`));
}

const pressHole = async (n: number) =>
	act(async () => fireEvent.press(screen.getByText(`Hole ${n}`)));
const closeSheet = async () =>
	act(async () => fireEvent.press(screen.getAllByText("Done")[0]));

it("opens the first hole still missing par or SI from Complete the card", async () => {
	await open(true);
	expect(screen.getByText("Hole 3 of 9")).toBeTruthy();
});

it("keeps what was typed when a sheet closes, and saves a half card", async () => {
	await open();
	expect(screen.getByText("2 of 9 holes filled in")).toBeTruthy();
	expect(screen.getByText("Saved")).toBeTruthy();

	await pressHole(3);
	await act(async () => fireEvent.press(screen.getByText("5")));
	await act(async () =>
		fireEvent.changeText(screen.getByLabelText("Stroke index (SI)"), "9"),
	);
	await closeSheet();
	expect(screen.getByText("Par 5 · SI 9")).toBeTruthy();
	expect(screen.getByText("3 of 9 holes filled in")).toBeTruthy();

	mocks.save.mockResolvedValue(null);
	await act(async () => fireEvent.press(screen.getByText("Save")));
	expect(mocks.save).toHaveBeenCalledTimes(1);
	const sent = mocks.save.mock.calls[0][0];
	expect(sent.courseId).toBe(COURSE);
	expect(sent.holes[2]).toMatchObject({ number: 3, par: 5, strokeIndex: 9 });
	expect(mocks.success).toHaveBeenCalledWith(
		"Saved. Complete the card before you play.",
	);
	expect(await screen.findByText("Setup")).toBeTruthy();
});

it("asks before Cancel throws changes away", async () => {
	await open();
	await pressHole(3);
	await act(async () => fireEvent.press(screen.getByText("4")));
	await closeSheet();

	mocks.confirm.mockResolvedValue(false);
	await act(async () => fireEvent.press(screen.getByText("Cancel")));
	expect(mocks.confirm).toHaveBeenCalledWith(
		expect.objectContaining({ title: "Changes not saved" }),
	);
	expect(screen.getByText("Par 4 · SI missing")).toBeTruthy();

	mocks.confirm.mockResolvedValue(true);
	await act(async () => fireEvent.press(screen.getByText("Cancel")));
	expect(await screen.findByText("Setup")).toBeTruthy();
});

it("blocks Save on a repeated SI, flagged on every hole involved", async () => {
	await open();
	await pressHole(3);
	await act(async () =>
		fireEvent.changeText(screen.getByLabelText("Stroke index (SI)"), "1"),
	);
	await closeSheet();
	expect(screen.getByText("1 thing to fix.")).toBeTruthy();
	expect(
		screen.getByText("SI 1 is on hole 3 too. Use each number once."),
	).toBeTruthy();
	expect(
		screen.getByText("SI 1 is on hole 1 too. Use each number once."),
	).toBeTruthy();
	await act(async () => fireEvent.press(screen.getByText("Save")));
	expect(mocks.save).not.toHaveBeenCalled();
});

it("saves once while a save is running, then shows the server's refusal at the field", async () => {
	await open();
	await pressHole(3);
	await act(async () => fireEvent.press(screen.getByText("4")));
	await closeSheet();

	let refuse: (e: unknown) => void = () => {};
	mocks.save.mockReturnValue(
		new Promise((_, reject) => {
			refuse = reject;
		}),
	);
	await act(async () => fireEvent.press(screen.getByText("Save")));
	await act(async () => fireEvent.press(screen.getByText("Save")));
	expect(mocks.save).toHaveBeenCalledTimes(1);

	await act(async () =>
		refuse(
			new ConvexError({
				code: "invalidScorecard",
				issues: [
					{
						field: "hole.3.par",
						code: "par",
						message: "Par is between 3 and 6.",
					},
				],
			}),
		),
	);
	expect(screen.getByText("Par is between 3 and 6.")).toBeTruthy();
});

describe("a tee field's error waits until the field was left", () => {
	const SLOPE = "Slope is between 55 and 155.";
	const teeSheet = () => within(screen.getByTestId("scorecard-tee-sheet"));
	const womenSlope = () => teeSheet().getByLabelText("Women, Slope");
	const typeWomenRating = async () => {
		await act(async () => fireEvent.press(screen.getByText("White")));
		await act(async () =>
			fireEvent.changeText(
				teeSheet().getByLabelText("Women, Course rating"),
				"70.1",
			),
		);
	};

	it("keeps Slope unmarked while course rating is being typed", async () => {
		await open();
		await typeWomenRating();
		expect(teeSheet().queryByText(SLOPE)).toBeNull();
		expect(womenSlope().props.accessibilityHint).toBeUndefined();
		await closeSheet();
		// The draft is still invalid: the editor counts it and Save stays off.
		expect(screen.getByText("1 thing to fix.")).toBeTruthy();
		await act(async () => fireEvent.press(screen.getByText("Save")));
		expect(mocks.save).not.toHaveBeenCalled();
	});

	it("marks Slope once it was left empty, and clears it once valid", async () => {
		await open();
		await typeWomenRating();
		await act(async () => fireEvent(womenSlope(), "focus"));
		await act(async () => fireEvent(womenSlope(), "blur"));
		expect(teeSheet().getByText(SLOPE)).toBeTruthy();
		expect(womenSlope().props.accessibilityHint).toBe(SLOPE);
		await act(async () => fireEvent.changeText(womenSlope(), "128"));
		expect(teeSheet().queryByText(SLOPE)).toBeNull();
		expect(womenSlope().props.accessibilityHint).toBeUndefined();
	});

	it("marks Slope when the sheet is opened again after Done", async () => {
		await open();
		await typeWomenRating();
		await closeSheet();
		await act(async () => fireEvent.press(screen.getByText("White")));
		expect(teeSheet().getByText(SLOPE)).toBeTruthy();
		expect(womenSlope().props.accessibilityHint).toBe(SLOPE);
	});
});

it("marks a hole's SI only once it was left", async () => {
	await open();
	await pressHole(3);
	const si = () =>
		within(screen.getByTestId("scorecard-hole-sheet")).getByLabelText(
			"Stroke index (SI)",
		);
	const message = "SI 1 is on hole 1 too. Use each number once.";
	await act(async () => fireEvent.changeText(si(), "1"));
	expect(si().props.accessibilityHint).toBeUndefined();
	await act(async () => fireEvent(si(), "blur"));
	expect(si().props.accessibilityHint).toBe(message);
});

it("asks before removing a tee that has lengths", async () => {
	await open();
	await act(async () => fireEvent.press(screen.getByText("White")));
	mocks.confirm.mockResolvedValue(false);
	await act(async () => fireEvent.press(screen.getByText("Remove tee")));
	expect(mocks.confirm).toHaveBeenCalledWith(
		expect.objectContaining({
			title: "Remove White?",
			message: "The length of 1 hole goes with it.",
		}),
	);
	expect(screen.getByText("Remove tee")).toBeTruthy();
});

it("says so when the course is gone", async () => {
	mocks.detail = null;
	await open();
	expect(screen.getByText("This course no longer exists.")).toBeTruthy();
});

it("stays read-only through a late save, and asks before leaving it", async () => {
	jest.useFakeTimers();
	try {
		await open();
		await pressHole(3);
		await act(async () => fireEvent.press(screen.getByText("4")));
		await closeSheet();
		mocks.save.mockReturnValue(new Promise(() => {}));
		await act(async () => fireEvent.press(screen.getByText("Save")));
		await act(async () => jest.advanceTimersByTime(20_000));
		expect(
			screen.getByText(
				"No answer yet. Saving as soon as the connection is back.",
			),
		).toBeTruthy();
		expect(
			screen.queryByText("Not saved. Check your connection and try again."),
		).toBeNull();

		mocks.confirm.mockResolvedValue(false);
		await act(async () => fireEvent.press(screen.getByText("Cancel")));
		expect(mocks.confirm).toHaveBeenCalledWith(
			expect.objectContaining({ title: "Still saving" }),
		);
	} finally {
		jest.useRealTimers();
	}
});

it("starts a card opened again from a save still out, so a second save keeps it", async () => {
	await open();
	await pressHole(3);
	await act(async () => fireEvent.press(screen.getByText("4")));
	await closeSheet();
	let answer: () => void = () => {};
	mocks.save.mockReturnValueOnce(
		new Promise<null>((resolve) => {
			answer = () => resolve(null);
		}),
	);
	await act(async () => fireEvent.press(screen.getByText("Save")));
	mocks.confirm.mockResolvedValue(true);
	await act(async () => fireEvent.press(screen.getByText("Cancel")));
	expect(await screen.findByText("Setup")).toBeTruthy();

	// The server data does not have the save yet; the card waits for it.
	await act(async () => router.push(`/scorecard/${COURSE}`));
	expect(screen.queryByText("Hole 3")).toBeNull();
	await act(async () => answer());
	expect(await screen.findByText("Par 4 · SI missing")).toBeTruthy();

	await pressHole(4);
	await act(async () => fireEvent.press(screen.getByText("5")));
	await closeSheet();
	mocks.save.mockResolvedValueOnce(null);
	await act(async () => fireEvent.press(screen.getByText("Save")));
	expect(mocks.save).toHaveBeenCalledTimes(2);
	const second = mocks.save.mock.calls[1][0];
	expect(second.holes[2]).toMatchObject({ number: 3, par: 4 });
	expect(second.holes[3]).toMatchObject({ number: 4, par: 5 });
});

it("keeps a simulated round simulated from setup through the card to Start a round", async () => {
	const full = detail();
	full.holes = full.holes.map((h, i) => ({
		...h,
		par: 4,
		...(i < 8 ? { strokeIndex: i + 1 } : {}),
	}));
	mocks.detail = full;
	await renderRouter(
		{
			_layout: () => (
				<AppearanceProvider>
					<LocaleProvider>
						<Stack />
					</LocaleProvider>
				</AppearanceProvider>
			),
			index: () => <Text>Home</Text>,
			"setup/[courseId]": function Setup() {
				const { simulate } = useLocalSearchParams<{ simulate?: string }>();
				return <Text>{simulate === "1" ? "Simulated setup" : "Setup"}</Text>;
			},
			"scorecard/[courseId]": ScorecardRoute,
		},
		{ initialUrl: "/" },
	);
	await act(async () => router.push(`/setup/${COURSE}?simulate=1`));
	// The link setup opens the card with, as a simulated round sets it.
	await act(async () =>
		router.push(scorecardCardHref(COURSE, { complete: false, simulate: true })),
	);
	expect(screen.getByText("Hole 9 of 9")).toBeTruthy();
	await act(async () =>
		fireEvent.changeText(screen.getByLabelText("Stroke index (SI)"), "9"),
	);
	await closeSheet();
	mocks.save.mockResolvedValue(null);
	await act(async () => fireEvent.press(screen.getByText("Save")));
	await act(async () =>
		fireEvent.press(await screen.findByText("Start a round")),
	);
	expect(await screen.findByText("Simulated setup")).toBeTruthy();
});
