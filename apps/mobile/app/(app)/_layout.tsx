/**
 * The signed-in shell.
 *
 * Navigation follows Clerk (`isSignedIn` redirect), data follows Convex
 * (`ConvexSessionGate` below the redirect) — guarding the redirect on Convex
 * bounces between the groups during the JWT handshake.
 *
 * A plain Stack; the tab bar lives in the nested `(tabs)` group so the full-
 * screen Play route and the sheets can be pushed over it. While any of those
 * presented routes is in the stack, shake-to-report is paused: the feedback
 * form cannot present over them (`src/monitoring/shake-to-report.ts`).
 */
import { useAuth } from "@clerk/expo";
import { Redirect, Stack } from "expo-router";
import { type ReactNode, useMemo } from "react";
import { Platform, View } from "react-native";
import {
	ConvexSessionGate,
	ResumePlayAfterOffline,
} from "../../src/auth/convex-session-gate";
import { AppQueryCacheProvider } from "../../src/convex/query-cache";
import { KeepOfflineRound } from "../../src/features/play/offline/keep-offline-round";
import { NoteRecoveryProvider } from "../../src/features/rounds/history/note-recovery";
import { OutboxProvider } from "../../src/features/rounds/outbox/outbox-provider";
import { SyncBanner } from "../../src/features/rounds/outbox/sync-banner";
import { RoundReminderBridge } from "../../src/features/rounds/reminder/round-reminder-bridge";
import { PlayerEditorProvider } from "../../src/features/rounds/setup/player-editor-provider";
import { SimulationModeProvider } from "../../src/features/simulation/mode/simulation-mode-provider";
import { WatchRoundBridge } from "../../src/features/watch/round/watch-round-bridge";
import {
	isPresentedRoute,
	useShakeToReportBlocker,
} from "../../src/monitoring/shake-to-report";
import { useTokens } from "../../src/theme";
import { ConfirmProvider } from "../../src/ui/confirm-dialog";
import { useBaseStackOptions } from "../../src/ui/stack-options";
import { ToastProvider } from "../../src/ui/toast";

export const unstable_settings = { anchor: "(tabs)" };

/** A shake must not open the feedback form under a presented sheet. */
function ShakeToReportGate({
	blocked,
	children,
}: {
	blocked: boolean;
	children: ReactNode;
}) {
	useShakeToReportBlocker(blocked);
	return children;
}

export default function AppLayout() {
	const colors = useTokens();
	const { isSignedIn, userId } = useAuth();
	const baseOptions = useBaseStackOptions();
	const screenOptions = useMemo(
		() => ({ ...baseOptions, headerShown: true, gestureEnabled: true }),
		[baseOptions],
	);

	if (!isSignedIn || !userId) return <Redirect href="/sign-in" />;

	return (
		<ToastProvider>
			<ConfirmProvider>
				<ConvexSessionGate>
					<AppQueryCacheProvider
						account={userId}
						fallback={<View style={{ flex: 1, backgroundColor: colors.bg }} />}
					>
						<OutboxProvider account={userId}>
							<SimulationModeProvider>
								<PlayerEditorProvider>
									<NoteRecoveryProvider key={userId}>
										<View style={{ flex: 1, backgroundColor: colors.bg }}>
											<SyncBanner />
											<Stack
												layout={({ state, descriptors, children }) => (
													<ShakeToReportGate
														blocked={state.routes.some((route) =>
															isPresentedRoute(
																descriptors[route.key]?.options.presentation,
															),
														)}
													>
														{children}
													</ShakeToReportGate>
												)}
												screenOptions={screenOptions}
											>
												<Stack.Screen
													name="join/[token]"
													options={{ presentation: "card" }}
												/>
												<Stack.Screen
													name="round-invite"
													options={{ presentation: "modal" }}
												/>
												<Stack.Screen
													name="(tabs)"
													options={{ headerShown: false }}
												/>
												<Stack.Screen
													name="play"
													options={{
														headerShown: false,
														presentation: "fullScreenModal",
														gestureEnabled: false,
														// iOS takes the status bar style from the top view
														// controller (UIViewControllerBasedStatusBarAppearance),
														// so `expo-status-bar` cannot reach the modal: light
														// over the dark map in both schemes (APP-1784).
														statusBarStyle:
															Platform.OS === "ios" ? "light" : undefined,
													}}
												/>
												<Stack.Screen
													name="score"
													options={{
														// iOS titles the sheet natively (see score-sheet-screen).
														headerShown: Platform.OS === "ios",
														presentation: "formSheet",
														// One detent: four players fit without scrolling.
														sheetAllowedDetents: [1],
														sheetGrabberVisible: true,
														sheetCornerRadius: 28,
													}}
												/>
												<Stack.Screen
													name="setup-player"
													options={{
														presentation: "formSheet",
														sheetAllowedDetents: [0.62, 1],
														sheetGrabberVisible: true,
														sheetCornerRadius: 28,
													}}
												/>
												<Stack.Screen
													name="scorecard"
													options={{ presentation: "modal" }}
												/>
												<Stack.Screen
													name="handicap-table"
													options={
														// Android draws no header in a form sheet.
														Platform.OS === "ios"
															? {
																	presentation: "formSheet",
																	sheetAllowedDetents: [1],
																	sheetGrabberVisible: true,
																	sheetCornerRadius: 28,
																}
															: { presentation: "modal" }
													}
												/>
												<Stack.Screen
													name="live-share"
													options={
														// Android draws no header in a form sheet.
														Platform.OS === "ios"
															? {
																	presentation: "formSheet",
																	sheetAllowedDetents: [1],
																	sheetGrabberVisible: true,
																	sheetCornerRadius: 28,
																}
															: { presentation: "modal" }
													}
												/>
												<Stack.Screen
													name="suggest/[courseId]"
													options={{ presentation: "modal" }}
												/>
												<Stack.Screen
													name="round-complete/[roundId]"
													options={{
														headerShown: false,
														presentation: "fullScreenModal",
														gestureEnabled: false,
													}}
												/>
												<Stack.Screen
													name="first-run"
													options={{
														headerShown: false,
														presentation: "fullScreenModal",
														gestureEnabled: false,
													}}
												/>
												<Stack.Screen
													name="whats-new-release"
													options={{ presentation: "modal" }}
												/>
											</Stack>
											<ResumePlayAfterOffline />
											<KeepOfflineRound />
											<WatchRoundBridge />
											<RoundReminderBridge />
										</View>
									</NoteRecoveryProvider>
								</PlayerEditorProvider>
							</SimulationModeProvider>
						</OutboxProvider>
					</AppQueryCacheProvider>
				</ConvexSessionGate>
			</ConfirmProvider>
		</ToastProvider>
	);
}
