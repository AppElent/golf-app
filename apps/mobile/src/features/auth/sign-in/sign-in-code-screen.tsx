import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { EmailCodeForm } from "../components/email-code-form";
import { emailFromParam } from "./email-param";
import { useEmailCodeSignIn } from "./use-email-code-sign-in";

export function SignInCodeScreen() {
	const router = useRouter();
	const { email } = useLocalSearchParams<{ email?: string }>();
	const {
		confirming,
		verify,
		resend,
		resending,
		notice,
		startOver,
		busy,
		error,
	} = useEmailCodeSignIn();
	// Fixed at mount: verifying or starting over changes the status while this
	// screen is still showing.
	const [purpose] = useState<"email" | "confirm">(
		confirming ? "confirm" : "email",
	);

	return (
		<EmailCodeForm
			purpose={purpose}
			email={emailFromParam(email)}
			busy={busy}
			error={error}
			notice={notice}
			onSubmit={verify}
			onResend={resend}
			resendDisabled={resending}
			onChangeEmail={async () => {
				await startOver();
				router.back();
			}}
		/>
	);
}
