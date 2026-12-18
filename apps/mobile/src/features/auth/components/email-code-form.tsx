/**
 * The code half of an emailed-code flow, shared by passwordless sign-in,
 * password sign-in that asks for a second code, and sign-up verification. The
 * flow has already sent the code: sending from a mount would re-send on every
 * remount, and Clerk rate-limits that.
 */
import { useState } from "react";
import { fmt, useI18n } from "../../../i18n";
import {
	AuthInput,
	AuthLink,
	AuthMessage,
	AuthScreen,
	AuthSubmit,
} from "./auth-form";

const CODE_LENGTH = 6;

export function EmailCodeForm({
	confirming = false,
	email,
	busy,
	error,
	notice,
	onSubmit,
	onResend,
	resending,
	codeAccepted = false,
	stuck = false,
	onChangeEmail,
}: {
	/** The code confirms a password sign-in, not the address. */
	confirming?: boolean;
	email: string | undefined;
	busy: boolean;
	error: string | null;
	notice: string | null;
	onSubmit: (code: string) => void;
	onResend: () => void;
	resending: boolean;
	/** Only the session is left to start, so there is no code to send. */
	codeAccepted?: boolean;
	/** The attempt cannot go on here: only a different email is left. */
	stuck?: boolean;
	onChangeEmail: () => void;
}) {
	const copy = useI18n().t.verifyEmail;
	const [code, setCode] = useState("");
	const ready = code.length === CODE_LENGTH;
	// Every action works on the same Clerk attempt, so only one may run.
	const locked = busy || resending;
	const canSubmit = ready && !locked && !stuck;

	return (
		<AuthScreen
			title={confirming ? copy.confirmTitle : copy.title}
			subtitle={fmt(confirming ? copy.confirmSubtitle : copy.subtitle, {
				email: email ?? "",
			})}
			footer={
				<>
					<AuthLink
						label={copy.resend}
						onPress={onResend}
						disabled={locked || codeAccepted || stuck}
					/>
					<AuthLink
						label={copy.changeEmail}
						onPress={onChangeEmail}
						disabled={locked}
					/>
				</>
			}
		>
			<AuthInput
				placeholder={copy.code}
				value={code}
				onChangeText={setCode}
				keyboardType="number-pad"
				autoComplete="one-time-code"
				textContentType="oneTimeCode"
				maxLength={CODE_LENGTH}
				autoFocus
				returnKeyType="go"
				onSubmitEditing={() => {
					if (canSubmit) onSubmit(code);
				}}
			/>

			<AuthMessage message={error} />
			<AuthMessage message={notice} tone="muted" />

			<AuthSubmit
				label={copy.submit}
				busy={busy}
				disabled={!ready || resending || stuck}
				onPress={() => onSubmit(code)}
			/>
		</AuthScreen>
	);
}
