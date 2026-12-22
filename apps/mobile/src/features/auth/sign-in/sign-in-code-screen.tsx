import { useLocalSearchParams, useRouter } from "expo-router";
import { EmailCodeForm } from "../components/email-code-form";
import { HoldWhileBusy } from "../components/hold-while-busy";
import { emailFromParam } from "./email-param";
import { useEmailCodeSignIn } from "./use-email-code-sign-in";

export function SignInCodeScreen() {
	const router = useRouter();
	const { email } = useLocalSearchParams<{ email?: string }>();
	const {
		confirming,
		codeAccepted,
		unfinished,
		verify,
		resend,
		resending,
		notice,
		startOver,
		busy,
		error,
	} = useEmailCodeSignIn();

	return (
		<>
			<HoldWhileBusy busy={busy || resending} />
			<EmailCodeForm
				confirming={confirming}
				email={emailFromParam(email)}
				busy={busy}
				error={error}
				notice={notice}
				onSubmit={verify}
				onResend={resend}
				resending={resending}
				codeAccepted={codeAccepted}
				stuck={unfinished}
				onChangeEmail={async () => {
					await startOver();
					router.back();
				}}
			/>
		</>
	);
}
