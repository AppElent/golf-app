import type { HoleAverages } from "@fairway/core/stats";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { LocaleProvider } from "../../../i18n";
import {
	PREFERENCE_KEYS,
	writePreference,
} from "../../../prefs/local-preference";
import { AppearanceProvider } from "../../../theme";
import type { CourseDetail } from "../../courses/course-detail";
import type { ActiveRound } from "../../rounds/use-active-round";
import { HoleListSheet } from "./hole-list-sheet";

jest.mock("react-native-maps", () => ({
	__esModule: true,
	default: "MapView",
}));
jest.mock("react-native-safe-area-context", () => ({
	useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
	__esModule: true,
	default: () => mockWindow,
}));
afterEach(() => {
	mockWindow.fontScale = 1;
});

const holes = Array.from({ length: 18 }, (_, i) => ({
	ref: String(i + 1),
	par: i === 2 ? 3 : 4,
	strokeIndex: i + 1,
	lengthMeters: 300 + i,
}));
const active = (startHoleIndex?: number) =>
	({
		round: { holeRefs: holes.map((h) => h.ref), startHoleIndex },
		course: { name: "De Oosterhoutse" },
		tee: { name: "geel", marker: "yellow" },
		holes,
		scores: [],
	}) as unknown as ActiveRound;
// Hole 1 has geometry, the others none.
const detail = {
	geometry: [
		{
			ref: "1",
			holeLine: [
				{ lat: 51.65, lng: 4.85 },
				{ lat: 51.653, lng: 4.85 },
			],
			fairways: [],
			greens: [],
			bunkers: [],
			water: [],
			tees: [],
		},
	],
} as unknown as CourseDetail;
const averages: HoleAverages = {
	rounds: 6,
	holes: [{ ref: "1", strokes: 5.3, putts: 2, firPct: 0.5, girPct: 0.17 }],
};

async function open(props: Partial<Parameters<typeof HoleListSheet>[0]> = {}) {
	writePreference(PREFERENCE_KEYS.locale, "nl");
	const onPick = jest.fn();
	const onClose = jest.fn();
	await render(
		<AppearanceProvider>
			<LocaleProvider>
				<HoleListSheet
					visible
					active={active()}
					detail={detail}
					averages={averages}
					units="m"
					currentIndex={1}
					onPick={onPick}
					onClose={onClose}
					{...props}
				/>
			</LocaleProvider>
		</AppearanceProvider>,
	);
	return { onPick, onClose };
}

const rows = () =>
	screen
		.getAllByRole("button")
		.map((row) => String(row.props.accessibilityLabel))
		.filter((label) => label.startsWith("Hole "));

describe("HoleListSheet", () => {
	it("shows every hole, its averages where there are any, and the hole in play", async () => {
		const { onPick, onClose } = await open();
		expect(rows()).toHaveLength(18);
		expect(rows()[0]).toBe(
			"Hole 1, par 4, 300 meter, HCP 1. Gemiddeld 5,3 slagen, fairway 50 procent, green in regulation 17 procent, 2,0 putts.",
		);
		expect(rows()[1]).toBe(
			"Hole 2, par 4, 301 meter, HCP 2. Je speelt deze hole.",
		);
		expect(
			screen.getByText("Jouw gemiddelde per hole uit 6 rondes op deze baan."),
		).toBeTruthy();
		expect(screen.getByText("5,3")).toBeTruthy();
		expect(screen.getAllByText("Nu")).toHaveLength(1);
		expect(screen.getByText("© OpenStreetMap-bijdragers")).toBeTruthy();

		await fireEvent.press(screen.getByLabelText(/^Hole 5,/));
		expect(onPick).toHaveBeenCalledWith(4);
		await fireEvent.press(screen.getByLabelText("Sluiten"));
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("moves the averages to one line in large text", async () => {
		mockWindow.fontScale = 1.5;
		await open();
		expect(
			screen.getByText("Gem. 5,3 · FW 50% · GIR 17% · Putts 2,0"),
		).toBeTruthy();
		expect(screen.queryByText("5,3")).toBeNull();
	});

	it("starts with the hole the round started on", async () => {
		await open({ active: active(9) });
		expect(rows()[0]).toMatch(/^Hole 10,/);
		expect(rows()[9]).toMatch(/^Hole 1,/);
	});

	it("says so before the first round here", async () => {
		await open({ averages: { rounds: 0, holes: [] } });
		expect(screen.getByText(/^Nog geen rondes op deze baan/)).toBeTruthy();
		expect(
			screen.queryByText("Gem.", { includeHiddenElements: true }),
		).toBeNull();
	});

	it("claims nothing about rounds without a connection, and still lists", async () => {
		await open({ averages: undefined, detail: null });
		expect(rows()).toHaveLength(18);
		expect(screen.queryByText(/rondes op deze baan/)).toBeNull();
		expect(screen.queryByText("© OpenStreetMap-bijdragers")).toBeNull();
	});
});
it("marks only noted course holes even from a back-nine start", async () => {
	await open({ active: active(9), notedRefs: new Set(["10"]) });
	expect(rows().filter((label) => label.includes("Holenotitie"))).toEqual([
		expect.stringMatching(/^Hole 10,/),
	]);
});
