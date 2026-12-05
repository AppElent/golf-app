import { roundRecap } from "@fairway/core/recap";
import { render, screen } from "@testing-library/react-native";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";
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
});
