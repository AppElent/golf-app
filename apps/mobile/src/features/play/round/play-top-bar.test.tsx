import { render } from "@testing-library/react-native";
import { Platform } from "react-native";
import { LocaleProvider } from "../../../i18n";
import {
	PREFERENCE_KEYS,
	writePreference,
} from "../../../prefs/local-preference";
import { AppearanceProvider } from "../../../theme";
import type { LockedGps } from "../../location/background/use-locked-gps";
import type { HudMenuAction } from "../hud/hud-menu-button";
import { PlayTopBar } from "./play-top-bar";

let mockMenu: readonly HudMenuAction[] = [];
jest.mock("../hud/hud-menu-button", () => ({
	HudMenuButton: ({ actions }: { actions: readonly HudMenuAction[] }) => {
		mockMenu = actions;
		return null;
	},
}));
jest.mock("expo-router", () => ({ useRouter: () => ({}) }));
jest.mock("expo-symbols", () => ({ SymbolView: () => null }));

const item = () => mockMenu.find((action) => action.id === "locked-gps");

async function renderBar(lockedGps?: LockedGps, offline = false) {
	writePreference(PREFERENCE_KEYS.locale, "nl");
	await render(
		<AppearanceProvider>
			<LocaleProvider>
				<PlayTopBar
					top={0}
					holeNumber="1"
					meta={{ par: 4, strokeIndex: 7 }}
					holeIndex={0}
					holeCount={18}
					units="m"
					onGoTo={jest.fn()}
					onOpenHoles={jest.fn()}
					ringZoom={1.5}
					onRingZoom={jest.fn()}
					lockedGps={lockedGps}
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
