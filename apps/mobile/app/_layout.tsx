/**
 * Root of the app.
 *
 * The native splash stays up until Clerk has read the cached session out of
 * SecureStore, the window colour is set and the Always permission is read, so the
 * router never mounts a route before it knows which group (auth or app) is
 * right, and "GPS while locked" never jumps on the first screen.
 *
 * Provider order: language (a property of the phone, needed on signed-out
 * screens) → Clerk → Convex (one websocket whose auth follows the session,
 * mounted above the router so it is never torn down by navigation) →
 * appearance-aware navigation theme.
 */
// First, so a crash during the rest of module evaluation is still reported.
import "../src/monitoring/init";
import { ClerkProvider, useAuth } from "@clerk/expo";
import { resourceCache } from "@clerk/expo/resource-cache";
import { tokenCache } from "@clerk/expo/token-cache";
import * as Sentry from "@sentry/react-native";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { publishableKey } from "../src/auth/config";
import { AppConvexProvider } from "../src/convex/provider";
// Defines the background location task at module scope (see the module).
import "../src/features/location/background/background-location";
import { alwaysReadAtLaunch } from "../src/features/location/background/background-location-preference";
import { lockPortrait } from "../src/features/rounds/components/scorecard-rotation";
import { LocaleProvider, useI18n } from "../src/i18n";
import { sentryEnabled, setFeedbackLocale } from "../src/monitoring/init";
import { useNavigationBreadcrumbs } from "../src/monitoring/navigation";
import { AppearanceProvider, useAppearance, useTokens } from "../src/theme";

SplashScreen.preventAutoHideAsync();
// Upright, apart from the scorecard (APP-1319); iOS starts so from Info.plist.
if (Platform.OS === "android") lockPortrait();

function RootLayout() {
	return (
		<AppearanceProvider>
			<ThemedRoot />
		</AppearanceProvider>
	);
}

export default sentryEnabled ? Sentry.wrap(RootLayout) : RootLayout;

function ThemedRoot() {
	const { scheme, colors } = useAppearance();
	const [windowReady, setWindowReady] = useState(false);
	const baseTheme = scheme === "dark" ? DarkTheme : DefaultTheme;
	const styles = { window: { flex: 1, backgroundColor: colors.bg } };
	useEffect(() => {
		let active = true;
		SystemUI.setBackgroundColorAsync(colors.bg)
			.catch(() => {
				// React's root still paints the background if the OS rejects it.
			})
			.then(() => alwaysReadAtLaunch)
			.finally(() => {
				if (active) setWindowReady(true);
			});
		return () => {
			active = false;
		};
	}, [colors.bg]);
	const navigationTheme = {
		...baseTheme,
		colors: {
			...baseTheme.colors,
			primary: colors.accent,
			background: colors.bg,
			card: colors.surface,
			text: colors.text,
			border: colors.border,
			notification: colors.accent,
		},
	};

	return (
		<GestureHandlerRootView style={styles.window}>
			<LocaleProvider>
				<ClerkProvider
					publishableKey={publishableKey}
					tokenCache={tokenCache}
					// Lets Clerk restore the session on a cold start that cannot
					// reach its servers, so the offline round can show (APP-146).
					// Not offline auth: Convex still checks every token it gets.
					__experimental_resourceCache={resourceCache}
				>
					<AppConvexProvider>
						<SafeAreaProvider>
							<ThemeProvider value={navigationTheme}>
								<View style={styles.window}>
									<StatusBar style={scheme === "dark" ? "light" : "dark"} />
									<RootNavigator windowReady={windowReady} />
								</View>
							</ThemeProvider>
						</SafeAreaProvider>
					</AppConvexProvider>
				</ClerkProvider>
			</LocaleProvider>
		</GestureHandlerRootView>
	);
}

function RootNavigator({ windowReady }: { windowReady: boolean }) {
	const colors = useTokens();
	const { isLoaded } = useAuth();
	const { locale } = useI18n();
	useNavigationBreadcrumbs();
	useEffect(() => setFeedbackLocale(locale), [locale]);

	useEffect(() => {
		if (isLoaded && windowReady) SplashScreen.hideAsync();
	}, [isLoaded, windowReady]);

	// Still resolving the cached session; the splash covers this.
	if (!isLoaded || !windowReady) return null;

	return (
		<Stack
			screenOptions={{
				headerShown: false,
				contentStyle: { backgroundColor: colors.bg },
			}}
		>
			<Stack.Screen name="(auth)" />
			<Stack.Screen name="(app)" />
		</Stack>
	);
}
