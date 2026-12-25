import * as Sentry from "@sentry/react-native";
import { act, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { LocaleProvider } from "../../../i18n";
import {
	DISMISS_SETTLE_MS,
	resetShakeToReportForTests,
	startShakeToReport,
} from "../../../monitoring/shake-to-report";
import { useSocialSignIn } from "./use-social-sign-in";

const mockStartSSOFlow = jest.fn();
jest.mock("@clerk/expo/experimental", () => ({
	useSSO: () => ({ startSSOFlow: mockStartSSOFlow }),
}));
jest.mock("@clerk/expo/apple", () => ({
	useSignInWithApple: () => ({ startAppleAuthenticationFlow: jest.fn() }),
}));

const wrapper = ({ children }: { children: ReactNode }) => (
	<LocaleProvider>{children}</LocaleProvider>
);

beforeEach(() => {
	jest.useFakeTimers();
	resetShakeToReportForTests();
	startShakeToReport();
	jest.mocked(Sentry.enableFeedbackOnShake).mockClear();
	jest.mocked(Sentry.disableFeedbackOnShake).mockClear();
	mockStartSSOFlow.mockReset();
});

afterEach(() => {
	jest.useRealTimers();
});

describe("shake-to-report during a social sign-in (APP-455)", () => {
	it("pauses while the auth browser is open and resumes after it closes", async () => {
		let close: (value: unknown) => void = () => {};
		mockStartSSOFlow.mockReturnValue(
			new Promise((resolve) => (close = resolve)),
		);
		const { result } = await renderHook(() => useSocialSignIn(), { wrapper });

		let pending: Promise<void> = Promise.resolve();
		await act(async () => {
			pending = result.current.start("microsoft");
		});
		expect(Sentry.disableFeedbackOnShake).toHaveBeenCalledTimes(1);

		await act(async () => {
			close({ authSessionResult: { type: "cancel" } });
			await pending;
		});
		expect(Sentry.enableFeedbackOnShake).not.toHaveBeenCalled();
		await act(async () => {
			jest.advanceTimersByTime(DISMISS_SETTLE_MS);
		});
		expect(Sentry.enableFeedbackOnShake).toHaveBeenCalledTimes(1);
	});

	it("resumes when the flow throws", async () => {
		mockStartSSOFlow.mockRejectedValue({ code: "network_error" });
		const { result } = await renderHook(() => useSocialSignIn(), { wrapper });
		await act(async () => {
			await result.current.start("microsoft");
		});
		await act(async () => {
			jest.advanceTimersByTime(DISMISS_SETTLE_MS);
		});
		expect(Sentry.enableFeedbackOnShake).toHaveBeenCalledTimes(1);
		expect(result.current.error).not.toBeNull();
	});
});
