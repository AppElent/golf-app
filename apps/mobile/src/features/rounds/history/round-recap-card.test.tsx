import { roundRecap } from "@fairway/core/recap";
import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { LocaleProvider } from "../../../i18n";
import {
	PREFERENCE_KEYS,
	writePreference,
} from "../../../prefs/local-preference";
import { AppearanceProvider, darkColors } from "../../../theme";
import { RoundRecapCard } from "./round-recap-card";

const pars = [4, 4, 3, 4, 5, 4, 4, 4, 4];
const holes = pars.map((par, i) => ({ par, strokeIndex: i + 1 }));
const refs = pars.map((_, i) => ({ ref: String(i + 1) }));

const card = (strokes: number[]) =>
	render(
		<AppearanceProvider>
			<LocaleProvider>
				<RoundRecapCard
					recap={roundRecap(holes, strokes, undefined)}
					holes={refs}
					nineLabels={["Out"]}
					vsPar={(n) => (n > 0 ? `+${n}` : String(n))}
				/>
			</LocaleProvider>
		</AppearanceProvider>,
	);

describe("RoundRecapCard", () => {
	it("counts an albatross on its own and names a hole-in-one", async () => {
		// Hole 3 (par 3) in 1, hole 5 (par 5) in 2.
		await card([4, 4, 1, 4, 2, 4, 4, 4, 4]);
		expect(screen.getByText("Hole-in-one on hole 3")).toBeTruthy();
		expect(screen.getByText("Albatross+")).toBeTruthy();
		expect(screen.getByText("Eagle")).toBeTruthy();
		expect(screen.getByText("Albatross on hole 5")).toBeTruthy();
	});

	it("keeps the usual five columns without an albatross", async () => {
		await card([4, 4, 3, 4, 5, 4, 4, 4, 5]);
		expect(screen.queryByText("Albatross+")).toBeNull();
		expect(screen.queryByText(/Hole-in-one/)).toBeNull();
		expect(screen.getByText("Double+")).toBeTruthy();
	});

	it("marks each result in its scoring colour", async () => {
		writePreference(PREFERENCE_KEYS.appearance, "dark");
		await card([4, 4, 1, 4, 2, 4, 4, 4, 4]);
		for (const bucket of [
			"albatross",
			"eagle",
			"birdie",
			"par",
			"bogey",
			"double",
		] as const) {
			const swatch = StyleSheet.flatten(
				screen.getByTestId(`recap-mark-${bucket}`).props.style,
			);
			expect(swatch.backgroundColor).toBe(darkColors[bucket]);
		}
		writePreference(PREFERENCE_KEYS.appearance, "system");
	});
});
