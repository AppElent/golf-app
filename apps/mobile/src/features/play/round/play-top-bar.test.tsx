import { render } from "@testing-library/react-native";
import type { ComponentProps } from "react";
import { Platform } from "react-native";
import { LocaleProvider } from "../../../i18n";
import {
	PREFERENCE_KEYS,
	writePreference,
} from "../../../prefs/local-preference";
import { AppearanceProvider } from "../../../theme";
import type { LockedGps } from "../../location/background/use-locked-gps";
import type { HudMenuAction } from "../hud/hud-menu-button";
import type { PlayNotice } from "./play-notice";
import { PlayTopBar } from "./play-top-bar";

let mockMarker: { hasNote?: boolean; label: string };
let mockMenu: readonly HudMenuAction[] = [];
jest.mock("../hud/hud-menu-button", () => ({
	HudMenuButton: ({
		actions,
		hasNote,
		label,
	}: {
		actions: readonly HudMenuAction[];
		hasNote?: boolean;
		label: string;
	}) => {
		mockMenu = actions;
		mockMarker = { hasNote, label };
		return null;
	},
}));
jest.mock("expo-router", () => ({ useRouter: () => ({}) }));
jest.mock("expo-symbols", () => ({ SymbolView: () => null }));

const item = () => mockMenu.find((action) => action.id === "locked-gps");

async function renderBar(
	lockedGps?: LockedGps,
	offline = false,
	notice: PlayNotice | null = null,
	{
		playsLike = { on: true, setOn: jest.fn() },
		note,
		wind = null,
		units = "m",
		targets,
	}: {
		playsLike?: { on: boolean; setOn: (on: boolean) => void };
		units?: "m" | "yd";
		targets?: ComponentProps<typeof PlayTopBar>["targets"];
		note?: ComponentProps<typeof PlayTopBar>["note"];
		wind?: ComponentProps<typeof PlayTopBar>["wind"];
	} = {},
) {
	writePreference(PREFERENCE_KEYS.locale, "nl");
	return render(
		<AppearanceProvider>
			<LocaleProvider>
				<PlayTopBar
					top={0}
					holeNumber="1"
					meta={{ par: 4, strokeIndex: 7 }}
					holeIndex={0}
					holeCount={18}
					units={units}
					onGoTo={jest.fn()}
					onOpenHoles={jest.fn()}
					ringZoom={1.5}
					onRingZoom={jest.fn()}
					playsLike={playsLike}
					note={note}
					wind={wind}
					targets={targets}
					lockedGps={lockedGps}
					notice={notice}
					offline={offline}
				/>
			</LocaleProvider>
		</AppearanceProvider>,
	);
}

const os = Platform.OS;
beforeEach(() => {
	Platform.OS = "ios";
});
afterAll(() => {
	Platform.OS = os;
});

describe("PlayTopBar's round menu", () => {
	it.each([true, false])(
		"shows and switches GPS while locked (%s)",
		async (on) => {
			const setOn = jest.fn();
			await renderBar({ on, setOn });
			expect(item()).toMatchObject({
				title: "GPS bij vergrendeld scherm",
				selected: on,
			});
			item()?.onPress?.();
			expect(setOn).toHaveBeenCalledWith(!on);
		},
	);

	it("offers it offline too", async () => {
		await renderBar({ on: false, setOn: jest.fn() }, true);
		expect(item()).toBeDefined();
	});

	it("leaves it out of a simulated round and off Android", async () => {
		await renderBar();
		expect(item()).toBeUndefined();
		Platform.OS = "android";
		await renderBar({ on: false, setOn: jest.fn() });
		expect(item()).toBeUndefined();
	});
});

describe("PlayTopBar's notice", () => {
	it("shows the short text and speaks the long one, after the title", async () => {
		const { getByRole, getByText, toJSON } = await renderBar(undefined, false, {
			kind: "noGps",
			text: "Geen GPS",
			spoken: "Geen GPS. Afstanden vanaf de tee.",
		});
		expect(getByText("Geen GPS")).toBeTruthy();
		expect(
			getByRole("status", { name: "Geen GPS. Afstanden vanaf de tee." }),
		).toBeTruthy();
		const drawn = JSON.stringify(toJSON());
		expect(drawn.indexOf("notice-noGps")).toBeGreaterThan(
			drawn.indexOf("Volgende hole"),
		);
	});

	it("keeps the waiting holes beside the GPS notice (APP-2163)", async () => {
		const spoken =
			"Geen GPS — afstanden vanaf de tee. Offline · 3 holes wachten op sync.";
		const { getByRole, getByText, getByTestId } = await renderBar(
			undefined,
			false,
			{
				kind: "noGps",
				text: "Geen GPS · vanaf de tee",
				spoken,
				sync: { kind: "waiting", holes: 3 },
			},
		);
		expect(getByTestId("notice-noGps")).toBeTruthy();
		const hidden = { includeHiddenElements: true };
		expect(getByText("Geen GPS · vanaf de tee", hidden)).toBeTruthy();
		expect(getByTestId("notice-sync-waiting", hidden)).toBeTruthy();
		expect(getByText("3", hidden)).toBeTruthy();
		expect(getByRole("status", { name: spoken })).toBeTruthy();
	});

	it("has none without a notice", async () => {
		const { queryByRole } = await renderBar();
		expect(queryByRole("status")).toBeNull();
	});
});

describe("PlayTopBar's plays-like (APP-237)", () => {
	const plays = () => mockMenu.find((action) => action.id === "plays-like");

	it.each([true, false])("switches it from the menu (%s)", async (on) => {
		const setOn = jest.fn();
		await renderBar(undefined, false, null, { playsLike: { on, setOn } });
		expect(plays()).toMatchObject({
			title: "Speelt als (hoogte en wind)",
			selected: on,
		});
		plays()?.onPress?.();
		expect(setOn).toHaveBeenCalledWith(!on);
	});

	it("offers the switch offline too", async () => {
		await renderBar(undefined, true);
		expect(plays()).toBeDefined();
	});

	it("shows the wind in the title and speaks where it comes from", async () => {
		const { getByText, getByRole } = await renderBar(undefined, false, null, {
			wind: { speed: 18, rotateDegrees: 180, relation: "head" },
		});
		expect(getByText("18 km/u")).toBeTruthy();
		expect(
			getByRole("button", {
				name: "Hole 1, par 4. Alle holes tonen. Wind 18 kilometer per uur, tegen.",
			}),
		).toBeTruthy();
	});

	it("has no wind without one", async () => {
		const { queryByTestId } = await renderBar();
		expect(queryByTestId("hole-wind")).toBeNull();
	});
});

it("offers the checked pin and both lay-ups offline in the round menu", async () => {
	const onPin = jest.fn(),
		onLayUp = jest.fn();
	const at = { lat: 52, lng: 5 };
	await renderBar(undefined, true, null, {
		targets: {
			pin: "back",
			onPin,
			onLayUp,
			layUps: [
				{ kind: "water", meters: 15, at },
				{ kind: "leave", meters: 100, at },
			],
		},
	});
	const options = mockMenu.flatMap((item) => item.submenu ?? []);
	expect(options.find((item) => item.title === "Achter")?.selected).toBe(true);
	options.find((item) => item.title === "Midden")?.onPress?.();
	expect(onPin).toHaveBeenCalledWith("center");
	options.find((item) => item.title === "15 m voor water")?.onPress?.();
	options.find((item) => item.title === "100 m over")?.onPress?.();
	expect(onLayUp.mock.calls.map(([choice]) => choice.kind)).toEqual([
		"water",
		"leave",
	]);
});

it("omits unavailable menus and converts water margins to yards", async () => {
	await renderBar();
	expect(mockMenu.some((a) => a.id === "pin" || a.id === "lay-up")).toBe(false);
	const targets = {
		pin: "center" as const,
		onPin: jest.fn(),
		onLayUp: jest.fn(),
		layUps: [],
	};
	await renderBar(undefined, false, null, { targets });
	expect(mockMenu.some((a) => a.id === "pin")).toBe(true);
	expect(mockMenu.some((a) => a.id === "lay-up")).toBe(false);
	await renderBar(undefined, false, null, {
		units: "yd",
		targets: {
			...targets,
			layUps: [{ kind: "water", meters: 15, at: { lat: 52, lng: 5 } }],
		},
	});
	expect(mockMenu.find((a) => a.id === "lay-up")?.submenu?.[0].title).toBe(
		"16 yd voor water",
	);
});

describe("hole note menu action", () => {
	it("omits the note action and marker without an offline copy", async () => {
		await renderBar(undefined, true);
		expect(mockMenu.some((a) => a.id === "hole-note")).toBe(false);
		expect(mockMarker.hasNote).toBeFalsy();
		expect(mockMarker.label).toBe("Rondemenu");
	});
	it.each([
		[false, true, "Notitie toevoegen"],
		[true, true, "Notitie bekijken en wijzigen"],
		[true, false, "Notitie bekijken"],
	] as const)(
		"opens the right sheet (exists %s, editable %s)",
		async (exists, editable, title) => {
			const open = jest.fn();
			await renderBar(undefined, !editable, null, {
				note: { exists, editable, open },
			});
			expect(mockMarker).toEqual({
				hasNote: exists,
				label: exists ? "Rondemenu. Holenotitie" : "Rondemenu",
			});
			expect(mockMenu[0]).toMatchObject({ id: "hole-note", title });
			mockMenu[0].onPress?.();
			expect(open).toHaveBeenCalledTimes(1);
		},
	);
});
