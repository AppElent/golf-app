import * as Sentry from "@sentry/react-native";
import {
	openBrowserAsync,
	type WebBrowserResult,
	WebBrowserResultType,
} from "expo-web-browser";
import { showAlert } from "../../monitoring/native-presentation";
import {
	DISMISS_SETTLE_MS,
	resetShakeToReportForTests,
	startShakeToReport,
} from "../../monitoring/shake-to-report";
import { openInBrowser } from "./open-in-browser";

jest.mock("expo-web-browser", () => ({
	WebBrowserResultType: { CANCEL: "cancel" },
	openBrowserAsync: jest.fn(() => Promise.resolve({ type: "opened" })),
}));
jest.mock("../../monitoring/native-presentation", () => ({
	...jest.requireActual("../../monitoring/native-presentation"),
	showAlert: jest.fn(),
}));

const failure = { title: "Privacy policy", message: "Could not open." };

beforeEach(() => {
	jest.mocked(openBrowserAsync).mockClear();
	jest.mocked(showAlert).mockClear();
});

it("opens the page in the in-app browser", async () => {
	await openInBrowser("https://fairway.appelent.nl/privacy", failure);
	expect(openBrowserAsync).toHaveBeenCalledWith(
		"https://fairway.appelent.nl/privacy",
	);
	expect(showAlert).not.toHaveBeenCalled();
});

it("tells the player when the browser cannot open", async () => {
	jest
		.mocked(openBrowserAsync)
		.mockRejectedValueOnce(new Error("No matching browser"));
	await openInBrowser("https://fairway.appelent.nl/privacy", failure);
	expect(showAlert).toHaveBeenCalledWith("Privacy policy", "Could not open.");
});

it("pauses shake-to-report until the browser closes", async () => {
	jest.useFakeTimers();
	resetShakeToReportForTests();
	startShakeToReport();
	jest.mocked(Sentry.enableFeedbackOnShake).mockClear();
	jest.mocked(Sentry.disableFeedbackOnShake).mockClear();
	let close: (result: WebBrowserResult) => void = () => {};
	jest
		.mocked(openBrowserAsync)
		.mockReturnValueOnce(new Promise((resolve) => (close = resolve)));

	const pending = openInBrowser("https://fairway.appelent.nl/privacy", failure);
	expect(Sentry.disableFeedbackOnShake).toHaveBeenCalledTimes(1);

	close({ type: WebBrowserResultType.CANCEL });
	await pending;
	expect(Sentry.enableFeedbackOnShake).not.toHaveBeenCalled();
	jest.advanceTimersByTime(DISMISS_SETTLE_MS);
	expect(Sentry.enableFeedbackOnShake).toHaveBeenCalledTimes(1);
	jest.useRealTimers();
});
