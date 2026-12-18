/**
 * A complete submit does not navigate: `finalize()` (in `usePasswordSignIn`)
 * flips `isSignedIn`, the `(auth)` layout redirects to `/`, and this screen
 * unmounts. Only a sign-in that still needs an emailed code opens `sign-in-code`.
 */
import { useRouter } from "expo-router";
import { useState } from "react";
import { devLogin } from "../../../auth/config";
import { useI18n } from "../../../i18n";
import { AppText } from "../../../ui/text";
import {
	AuthLink,
	AuthMessage,
	AuthScreen,
	AuthSubmit,
} from "../components/auth-form";
import { CredentialsFields } from "../components/credentials-fields";
import { credentialsReady } from "../components/credentials-model";
import { SocialButtons } from "../components/social-buttons";
import { useCredentialsForm } from "../components/use-credentials-form";
import { emailToParam } from "./email-param";
import { useEmailCodeSignIn } from "./use-email-code-sign-in";
import { usePasswordSignIn } from "./use-password-sign-in";

export function SignInScreen() {
	const router = useRouter();
	const { t } = useI18n();
	const copy = t.signIn;
	const { submit, busy, error } = usePasswordSignIn();
	const emailCode = useEmailCodeSignIn();
	const [codeHint, setCodeHint] = useState<string | null>(null);
	// Both flows report on one Clerk attempt, as does `sign-in-code`: show only
	// what the last submit here led to.
	const [submitted, setSubmitted] = useState<"password" | "code" | null>(null);
	// AutoFill can change a field without `onChangeText`; submit its final text.
	const form = useCredentialsForm(
		{ email: devLogin?.email ?? "", password: devLogin?.password ?? "" },
		(latest) => {
			if (credentialsReady(latest) && !(busy || emailCode.busy))
				void signIn(latest.email, latest.password);
		},
	);
	const { email } = form.values;
	// Leaving or starting another attempt mid-request would let `openCode` push
	// over the wrong screen.
	const working = busy || emailCode.busy;
	const failure = submitted === "code" ? emailCode.error : error;

	function openCode(sentTo: string) {
		setSubmitted(null);
		router.push({
			pathname: "/sign-in-code",
			params: { email: emailToParam(sentTo) },
		});
	}

	async function signIn(address: string, password: string) {
		setCodeHint(null);
		setSubmitted("password");
		const codeSentTo = await submit(address, password);
		if (codeSentTo) openCode(codeSentTo);
	}

	async function sendCode() {
		setCodeHint(null);
		if (!email.trim()) {
			setCodeHint(copy.emailFirst);
			return;
		}
		setSubmitted("code");
		if (await emailCode.send(email)) openCode(email.trim());
	}

	return (
		<AuthScreen
			subtitle={copy.tagline}
			footer={
				<>
					<AuthLink
						label={t.resetPassword.forgot}
						disabled={working}
						onPress={() => {
							// The reset reads the same Clerk attempt: its errors are not
							// this screen's to show when the user comes back.
							setSubmitted(null);
							setCodeHint(null);
							router.push({
								pathname: "/forgot-password",
								params: { email: emailToParam(email.trim()) },
							});
						}}
					/>
					<AuthLink
						label={copy.emailCode}
						disabled={working}
						onPress={sendCode}
					/>
					<AuthLink
						prompt={copy.noAccount}
						label={copy.createAccount}
						disabled={working}
						onPress={() => router.replace("/sign-up")}
					/>
					{devLogin ? (
						<AppText variant="caption" style={{ textAlign: "center" }}>
							{copy.devNote}
						</AppText>
					) : null}
				</>
			}
		>
			<CredentialsFields
				purpose="sign-in"
				emailLabel={copy.email}
				passwordLabel={copy.password}
				form={form}
			/>

			<AuthMessage message={codeHint ?? (submitted && failure)} />

			<AuthSubmit
				label={copy.submit}
				busy={working}
				disabled={!(credentialsReady(form.values) || form.editing)}
				onPress={form.press}
				testID="sign-in-submit"
			/>

			<SocialButtons disabled={working} />
		</AuthScreen>
	);
}
