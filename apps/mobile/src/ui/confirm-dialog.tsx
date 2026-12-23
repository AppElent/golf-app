/**
 * `useConfirm()`: the only way a destructive action asks. A system alert on iOS,
 * a themed modal elsewhere. A promise, so a caller reads top to bottom:
 *
 *     if (!(await confirm({ title, confirmLabel: t.rounds.delete }))) return;
 */
import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useRef,
	useState,
} from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { haptics } from "../feedback/haptics";
import { modalAnimation, useReduceMotion } from "../feedback/reduce-motion";
import { useI18n } from "../i18n";
import { showAlert } from "../monitoring/native-presentation";
import {
	metrics,
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
	useTokens,
} from "../theme";
import { Modal } from "./modal";
import { AppText } from "./text";

type ConfirmOptions = {
	title: string;
	/** One line of consequence. Say what happens, not "Are you sure?". */
	message?: string;
	/** A verb that says what it does. Never "OK". */
	confirmLabel: string;
	/** Paints the confirm button red. On for anything that destroys data. */
	destructive?: boolean;
	/** A third, non-destructive way out (for example "Resume"). Choosing it
	 *  runs `onPress` and answers "no"; "Keep" then reads "Cancel". */
	alternative?: { label: string; onPress: () => void };
	/** The way out when "Keep" undersells it, such as "Resume" for a round
	 *  (APP-2061). Still answers "no". */
	cancelLabel?: string;
};

function cancelText(
	options: Pick<ConfirmOptions, "alternative" | "cancelLabel">,
	t: { common: { keep: string; cancel: string } },
) {
	return (
		options.cancelLabel ??
		(options.alternative ? t.common.cancel : t.common.keep)
	);
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
	const colors = useTokens();
	const { t } = useI18n();
	const styles = useThemedStyles(createStyles);
	const [options, setOptions] = useState<ConfirmOptions | null>(null);
	const reduceMotion = useReduceMotion();
	const resolveRef = useRef<((answer: boolean) => void) | null>(null);

	const confirm = useCallback<ConfirmFn>(
		(next) => {
			if (resolveRef.current) return Promise.resolve(false);
			if (next.destructive) haptics.destructiveWarning();
			return new Promise<boolean>((resolve) => {
				resolveRef.current = resolve;
				if (Platform.OS === "ios") {
					const finish = (answer: boolean) => {
						if (resolveRef.current !== resolve) return;
						resolveRef.current = null;
						resolve(answer);
					};
					showAlert(
						next.title,
						next.message,
						[
							{
								text: cancelText(next, t),
								style: "cancel",
								onPress: () => finish(false),
							},
							...(next.alternative
								? [
										{
											text: next.alternative.label,
											onPress: () => {
												finish(false);
												next.alternative?.onPress();
											},
										},
									]
								: []),
							{
								text: next.confirmLabel,
								style: next.destructive ? "destructive" : "default",
								onPress: () => finish(true),
							},
						],
						{ cancelable: true, onDismiss: () => finish(false) },
					);
				} else {
					setOptions(next);
				}
			});
		},
		[t],
	);

	useEffect(
		() => () => {
			resolveRef.current?.(false);
			resolveRef.current = null;
		},
		[],
	);

	const settle = useCallback((answer: boolean) => {
		setOptions(null);
		resolveRef.current?.(answer);
		resolveRef.current = null;
	}, []);

	return (
		<ConfirmContext.Provider value={confirm}>
			{children}
			<Modal
				visible={options !== null}
				transparent
				animationType={modalAnimation(reduceMotion)}
				// Android's back button must answer "no", or the promise stays
				// pending behind a dismissed dialog.
				onRequestClose={() => settle(false)}
			>
				<Pressable style={styles.backdrop} onPress={() => settle(false)}>
					{/* Swallows taps so pressing the card itself doesn't dismiss it. */}
					<Pressable style={styles.card} onPress={() => {}}>
						<AppText variant="heading">{options?.title}</AppText>
						{options?.message ? (
							<AppText variant="caption">{options.message}</AppText>
						) : null}

						<View style={styles.actions}>
							<Pressable
								accessibilityRole="button"
								onPress={() => settle(false)}
								style={({ pressed }) => [
									styles.button,
									styles.cancel,
									pressed && { backgroundColor: colors.surface2 },
								]}
							>
								<AppText variant="body">
									{options ? cancelText(options, t) : null}
								</AppText>
							</Pressable>

							{options?.alternative ? (
								<Pressable
									accessibilityRole="button"
									onPress={() => {
										const run = options.alternative?.onPress;
										settle(false);
										run?.();
									}}
									style={({ pressed }) => [
										styles.button,
										styles.cancel,
										pressed && { backgroundColor: colors.surface2 },
									]}
								>
									<AppText variant="body">{options.alternative.label}</AppText>
								</Pressable>
							) : null}

							<Pressable
								accessibilityRole="button"
								onPress={() => settle(true)}
								style={({ pressed }) => [
									styles.button,
									{
										backgroundColor: options?.destructive
											? colors.danger
											: colors.accentFill,
										opacity: pressed ? 0.85 : 1,
									},
								]}
							>
								<AppText
									variant="body"
									style={{
										fontWeight: "800",
										color: options?.destructive
											? colors.onDanger
											: colors.onAccent,
									}}
								>
									{options?.confirmLabel}
								</AppText>
							</Pressable>
						</View>
					</Pressable>
				</Pressable>
			</Modal>
		</ConfirmContext.Provider>
	);
}

export function useConfirm() {
	const confirm = useContext(ConfirmContext);
	if (!confirm) {
		throw new Error("useConfirm must be used inside <ConfirmProvider>");
	}
	return confirm;
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		backdrop: {
			flex: 1,
			backgroundColor: colors.scrim,
			alignItems: "center",
			justifyContent: "center",
			padding: spacing.lg,
		},
		card: {
			width: "100%",
			maxWidth: 380,
			gap: spacing.sm,
			backgroundColor: colors.surface,
			borderColor: colors.border,
			borderWidth: 1,
			borderRadius: radius.sheet,
			padding: spacing.lg,
		},
		actions: {
			flexDirection: "row",
			flexWrap: "wrap",
			gap: spacing.sm,
			marginTop: spacing.sm,
		},
		button: {
			flexGrow: 1,
			flexBasis: 96,
			minHeight: metrics.hitTarget,
			alignItems: "center",
			justifyContent: "center",
			borderRadius: radius.pill,
			paddingHorizontal: spacing.md,
		},
		cancel: {
			backgroundColor: "transparent",
			borderWidth: 1,
			borderColor: colors.borderStrong,
		},
	});
