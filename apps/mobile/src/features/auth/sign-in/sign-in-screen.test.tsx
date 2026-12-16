import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { LocaleProvider } from "../../../i18n";
import { en } from "../../../i18n/messages/en";
import { AppearanceProvider } from "../../../theme";
import { emailToParam } from "./email-param";
import { SignInScreen } from "./sign-in-screen";

const copy = en.signIn;
const ok = { error: null };

const mockSignIn = {
	status: "needs_identifier",
	supportedSecondFactors: [] as object[],
	password: jest.fn(),
	emailCode: { sendCode: jest.fn() },
	mfa: { sendEmailCode: jest.fn() },
};
const mockRouter = { push: jest.fn(), replace: jest.fn() };

jest.mock("@clerk/expo", () => ({
	useSignIn: () => ({
		signIn: mockSignIn,
		errors: { fields: {}, global: null },
	}),
}));
jest.mock("../../../auth/config", () => ({ devLogin: null }));
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));
jest.mock("../components/social-buttons", () => ({
	SocialButtons: () => null,
}));

it("opens the code screen, and nothing else while the password is checked", async () => {
	let answer: (result: typeof ok) => void = () => {};
	mockSignIn.password.mockReturnValue(
		new Promise((resolve) => {
			answer = resolve;
		}),
	);
	mockSignIn.mfa.sendEmailCode.mockResolvedValue(ok);
	await render(
		<SafeAreaProvider
			initialMetrics={{
				frame: { x: 0, y: 0, width: 375, height: 667 },
				insets: { top: 20, right: 0, bottom: 0, left: 0 },
			}}
		>
			<LocaleProvider>
				<AppearanceProvider>
					<SignInScreen />
				</AppearanceProvider>
			</LocaleProvider>
		</SafeAreaProvider>,
	);
	await fireEvent.changeText(
		screen.getByPlaceholderText(copy.email),
		"sam@example.test",
	);
	await fireEvent.changeText(screen.getByPlaceholderText(copy.password), "pw");
	await act(async () => {
		fireEvent.press(screen.getByTestId("sign-in-submit"));
	});
	expect(mockSignIn.password).toHaveBeenCalledTimes(1);

	for (const label of [copy.createAccount, copy.emailCode])
		await act(async () => {
			fireEvent.press(screen.getByText(label));
		});
	expect(mockRouter.replace).not.toHaveBeenCalled();
	expect(mockSignIn.emailCode.sendCode).not.toHaveBeenCalled();

	await act(async () => {
		mockSignIn.status = "needs_client_trust";
		mockSignIn.supportedSecondFactors = [
			{ strategy: "email_code", safeIdentifier: "s**@example.test" },
		];
		answer(ok);
	});
	expect(mockRouter.push).toHaveBeenCalledTimes(1);
	expect(mockRouter.push).toHaveBeenCalledWith({
		pathname: "/sign-in-code",
		params: { email: emailToParam("s**@example.test") },
	});
});
