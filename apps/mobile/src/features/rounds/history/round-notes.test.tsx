import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router, Stack } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { Text } from "react-native";
import type { Id } from "../../../convex/api";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";
import { RoundNotes } from "./round-notes";

const mockConfirm = jest.fn();
jest.mock("../../../ui/confirm-dialog", () => ({
	useConfirm: () => mockConfirm,
}));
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
	it("keeps a queued revert when another device edits during the first save", async () => {
		let finish = () => {};
		mockAmend.mockImplementationOnce(
			() =>
				new Promise<void>((resolve) => {
					finish = resolve;
				}),
		);
		const view = await render(tree("A"));
		const field = screen.getByDisplayValue("A");
		await fireEvent.changeText(field, "B");
		await fireEvent(field, "blur");
		await fireEvent(field, "focus");
		await fireEvent.changeText(field, "A");
		await view.rerender(tree("C"));
		await fireEvent(field, "blur");
		expect(screen.getByDisplayValue("A")).toBeTruthy();
		await act(async () => finish());
		expect(screen.getByDisplayValue("A")).toBeTruthy();
		await view.rerender(tree("D"));
		expect(screen.getByDisplayValue("D")).toBeTruthy();
		expect(mockAmend.mock.calls.map(([args]) => args.notes)).toEqual([
			"B",
			"A",
		]);
	});

	it("applies a deferred update once a failed edit is reverted", async () => {
		mockAmend.mockRejectedValueOnce(new Error("offline"));
		const view = await render(tree("A"));
		const field = screen.getByDisplayValue("A");
		await fireEvent(field, "focus");
		await fireEvent.changeText(field, "B");
		await view.rerender(tree("C"));
		await fireEvent(field, "blur");
		expect(screen.getByDisplayValue("B")).toBeTruthy();
		await fireEvent.changeText(field, "A");
		await fireEvent(field, "blur");
		expect(screen.getByDisplayValue("C")).toBeTruthy();
		expect(mockAmend).toHaveBeenCalledTimes(1);
	});

	it("keeps an edit in progress when notes change elsewhere", async () => {
		const view = await render(tree("A"));
		await fireEvent.changeText(screen.getByDisplayValue("A"), "Mijn tekst");
		await view.rerender(tree("Van elders"));
		expect(screen.getByDisplayValue("Mijn tekst")).toBeTruthy();
	});
});

it("keeps a failed note on Cancel and pops the guarded route on Leave", async () => {
	await renderRouter(
		{
			_layout: () => (
				<AppearanceProvider>
					<LocaleProvider>
						<Stack />
					</LocaleProvider>
				</AppearanceProvider>
			),
			index: () => <Text>Round list</Text>,
			"rounds/[roundId]": () => (
				<RoundNotes guardExit roundId={roundId} notes="A" />
			),
		},
		{ initialUrl: "/" },
	);
	await act(async () => router.push("/rounds/round"));
	const field = screen.getByDisplayValue("A");
	await fireEvent.changeText(field, "B");
	mockAmend.mockRejectedValueOnce(new Error("offline"));
	await fireEvent(field, "blur");
	mockConfirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
	await act(async () => router.back());
	expect(screen.getByDisplayValue("B")).toBeTruthy();
	await act(async () => router.back());
	expect(mockConfirm).toHaveBeenCalledTimes(2);
	expect(screen.getByText("Round list")).toBeTruthy();
	expect(screen.queryByDisplayValue("B")).toBeNull();
});
