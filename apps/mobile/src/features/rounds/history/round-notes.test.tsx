import { fireEvent, render, screen } from "@testing-library/react-native";
import type { Id } from "../../../convex/api";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";
import { RoundNotes } from "./round-notes";

const mockAmend = jest.fn().mockResolvedValue(null);
jest.mock("convex/react", () => ({ useMutation: () => mockAmend }));
jest.mock("../../../ui/toast", () => ({
	useToast: () => ({ error: jest.fn() }),
}));

const roundId = "round" as Id<"rounds">;
const tree = (notes: string | undefined) => (
	<AppearanceProvider>
		<LocaleProvider>
			<RoundNotes roundId={roundId} notes={notes} />
		</LocaleProvider>
	</AppearanceProvider>
);

describe("RoundNotes", () => {
	beforeEach(() => mockAmend.mockClear());

	it("takes notes saved elsewhere while unedited, and never saves over them", async () => {
		const view = await render(tree(undefined));
		await view.rerender(tree("Wind op de 7"));
		const field = screen.getByDisplayValue("Wind op de 7");
		await fireEvent(field, "blur");
		expect(mockAmend).not.toHaveBeenCalled();
	});

	it("defers an incoming edit until a clean focused field blurs", async () => {
		const view = await render(tree("A"));
		const field = screen.getByDisplayValue("A");
		await fireEvent(field, "focus");
		await view.rerender(tree("B"));
		expect(screen.getByDisplayValue("A")).toBeTruthy();
		await fireEvent(field, "blur");
		expect(screen.getByDisplayValue("B")).toBeTruthy();
		expect(mockAmend).not.toHaveBeenCalled();
	});
	it("keeps an edit in progress when notes change elsewhere", async () => {
		const view = await render(tree("A"));
		await fireEvent.changeText(screen.getByDisplayValue("A"), "Mijn tekst");
		await view.rerender(tree("Van elders"));
		expect(screen.getByDisplayValue("Mijn tekst")).toBeTruthy();
	});
});
