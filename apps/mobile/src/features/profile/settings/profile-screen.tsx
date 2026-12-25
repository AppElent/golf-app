import { useAuth, useUser } from "@clerk/expo";
import { suggestionPhotoFetcher } from "@fairway/core/data-export";
import type { Units } from "@fairway/core/format";
import { legalPageUrl } from "@fairway/core/legal";
import { NEW_SCORECARD_COURSE_URL } from "@fairway/core/web-app";
import { useConvex, useMutation } from "convex/react";
import * as Application from "expo-application";
import Constants from "expo-constants";
import { useRouter } from "expo-router";
import * as Updates from "expo-updates";
import { useState } from "react";
import { ScrollView, StyleSheet, Switch } from "react-native";
import { api } from "../../../convex/api";
import { convexErrorMessage } from "../../../convex/error-message";
import { CONVEX_SITE_URL, useConvexToken } from "../../../convex/http-actions";
import { clearLastKnown } from "../../../convex/last-known";
import { useQuery } from "../../../convex/query-cache";
import { fmt, type Locale, plural, useI18n } from "../../../i18n";
import { showAlert } from "../../../monitoring/native-presentation";
import { buildLabel, otaLabel } from "../../../monitoring/release";
import { openProblemReport } from "../../../monitoring/report-problem";
import {
	type AppearancePreference,
	metrics,
	spacing,
	useAppearance,
} from "../../../theme";
import { FormSegmentedRow } from "../../../ui/form";
import { InsetList, InsetRow } from "../../../ui/inset-list";
import { InsetSection } from "../../../ui/inset-section";
import { useToast } from "../../../ui/toast";
import { useLockedGps } from "../../location/background/use-locked-gps";
import { forgetTraces } from "../../location/trace/trace-recorder";
import { useConfirmUnsynced } from "../../rounds/outbox/use-confirm-unsynced";
import { forgetRoundReminder } from "../../rounds/reminder/round-reminder";
import { useRoundReminderSwitch } from "../../rounds/reminder/use-round-reminder-switch";
import { clearWatchRound } from "../../watch/round/clear-watch-round";
import { displayName } from "../account/account-model";
import { AccountPortalRow } from "../account/account-portal-row";
import { openInBrowser } from "../open-in-browser";
import { useUnits } from "../use-units";
import { shareDataExport } from "./data-export";

/** Language names are written in their own language. */
const LANGUAGES: { value: Locale; label: string }[] = [
	{ value: "en", label: "English" },
	{ value: "nl", label: "Nederlands" },
];

export function ProfileScreen() {
	const { t, locale, numbers, setLocale } = useI18n();
	const router = useRouter();
	const toast = useToast();
	const { preference, setPreference } = useAppearance();
	const { signOut } = useAuth();
	const confirmUnsynced = useConfirmUnsynced();
	const { user } = useUser();
	const settings = useQuery(api.settings.get);
	const units = useUnits();
	const courses = useQuery(api.courses.list);
	const clubs = useQuery(api.clubs.list, { exact: true });
	const updateSettings = useMutation(api.settings.update);
	const convex = useConvex();
	const getConvexToken = useConvexToken();
	const [exporting, setExporting] = useState(false);
	const lockedGps = useLockedGps();
	const reminders = useRoundReminderSwitch();

	const homeCourse =
		settings?.homeCourseId && courses
			? courses.find((c) => c._id === settings.homeCourseId)?.name
			: undefined;

	async function setUnits(units: Units) {
		try {
			await updateSettings({ units });
		} catch (e) {
			toast.error(convexErrorMessage(e, t.profile.saveError));
		}
	}

	async function onExportData() {
		setExporting(true);
		try {
			await shareDataExport(
				(step) => convex.query(api.account.exportPage, { step }),
				suggestionPhotoFetcher(CONVEX_SITE_URL, getConvexToken, fetch),
			);
		} catch (e) {
			toast.error(convexErrorMessage(e, t.profile.exportError));
		} finally {
			setExporting(false);
		}
	}

	return (
		<ScrollView
			contentInsetAdjustmentBehavior="automatic"
			contentContainerStyle={styles.content}
		>
			<InsetList header={t.profile.golf}>
				<InsetRow
					leading={{ symbol: "figure.golf" }}
					title={t.profile.handicap}
					value={
						settings?.handicapIndex == null
							? t.profile.handicapUnset
							: numbers.handicap(settings.handicapIndex)
					}
					chevron
					onPress={() => router.push("/profile/handicap")}
				/>
				<InsetRow
					leading={{ symbol: "house" }}
					title={t.profile.homeCourse}
					value={homeCourse ?? t.profile.homeCourseNone}
					chevron
					onPress={() => router.push("/profile/home-course")}
				/>
				<InsetRow
					leading={{ symbol: "bag" }}
					title={t.profile.clubs}
					value={
						clubs
							? plural(locale, clubs.length, t.profile.clubsCount)
							: undefined
					}
					chevron
					onPress={() => router.push("/profile/clubs")}
				/>
				<InsetRow
					leading={{ symbol: "trophy" }}
					title={t.competitions.profileRow}
					chevron
					onPress={() => router.push("/competitions")}
				/>
				<InsetRow
					leading={{ symbol: "location.viewfinder" }}
					title={t.simulator.title}
					chevron
					onPress={() => router.push("/profile/simulator")}
				/>
			</InsetList>

			<InsetList footer={t.profile.newCourseHint}>
				<InsetRow
					leading={{ symbol: "plus" }}
					title={t.profile.newCourse}
					external
					accessibilityHint={t.profile.opensInBrowser}
					onPress={() => {
						void openInBrowser(NEW_SCORECARD_COURSE_URL, {
							title: t.profile.newCourse,
							message: t.profile.browserFailed,
						});
					}}
				/>
			</InsetList>

			<InsetSection header={t.profile.app} padded={false}>
				<FormSegmentedRow
					label={t.profile.units}
					options={[
						{ value: "m", label: t.profile.meters },
						{ value: "yd", label: t.profile.yards },
					]}
					value={units}
					onChange={(next) => void setUnits(next)}
				/>
				<FormSegmentedRow<AppearancePreference>
					label={t.profile.appearance}
					options={[
						{ value: "system", label: t.profile.appearanceSystem },
						{ value: "light", label: t.profile.appearanceLight },
						{ value: "dark", label: t.profile.appearanceDark },
					]}
					value={preference}
					onChange={(next) => {
						if (!setPreference(next)) toast.error(t.profile.saveError);
					}}
				/>
				<FormSegmentedRow<Locale>
					label={t.profile.language}
					options={LANGUAGES}
					value={locale}
					onChange={setLocale}
				/>
			</InsetSection>

			<InsetList footer={t.profile.roundReminderHint}>
				<InsetRow
					leading={{ symbol: "bell" }}
					title={t.profile.roundReminder}
					trailing={
						<Switch
							value={reminders.on}
							onValueChange={reminders.setOn}
							accessibilityLabel={t.profile.roundReminder}
						/>
					}
				/>
			</InsetList>

			<InsetList footer={t.profile.locationLockedHint}>
				<InsetRow
					leading={{ symbol: "location" }}
					title={t.profile.locationLocked}
					trailing={
						<Switch
							value={lockedGps.on}
							onValueChange={lockedGps.setOn}
							accessibilityLabel={t.profile.locationLocked}
						/>
					}
				/>
			</InsetList>

			<InsetList
				header={t.profile.account}
				footer={fmt(t.profile.version, {
					v: buildLabel({
						version: Constants.expoConfig?.version,
						build: Application.nativeBuildVersion,
						channel: Updates.channel,
						updateId: Updates.updateId,
						embedded: Updates.isEmbeddedLaunch,
						noUpdate: t.profile.noUpdate,
						label: otaLabel({
							version: Constants.expoConfig?.version,
							createdAt: Updates.createdAt,
							commit: process.env.EXPO_PUBLIC_COMMIT_SHA,
							embedded: Updates.isEmbeddedLaunch,
						}),
					}),
				})}
			>
				<InsetRow
					leading={{ symbol: "person.crop.circle" }}
					title={t.account.name}
					value={
						displayName(user?.firstName, user?.lastName) ?? t.account.nameUnset
					}
					chevron
					onPress={() => router.push("/profile/name")}
				/>
				<InsetRow
					leading={{ symbol: "envelope" }}
					title={t.account.email}
					secondary={user?.primaryEmailAddress?.emailAddress}
					chevron
					onPress={() => router.push("/profile/emails")}
				/>
				<InsetRow
					leading={{ symbol: "key" }}
					title={
						user?.passwordEnabled
							? t.account.changePassword
							: t.account.setPassword
					}
					chevron
					onPress={() => router.push("/profile/password")}
				/>
				<AccountPortalRow />
				<InsetRow
					leading={{ symbol: "sparkles" }}
					title={t.whatsNew.title}
					chevron
					onPress={() => router.push("/profile/whats-new")}
				/>
				<InsetRow
					leading={{ symbol: "exclamationmark.bubble" }}
					title={t.profile.report}
					onPress={() => {
						if (!openProblemReport()) {
							showAlert(t.profile.report, t.profile.reportUnavailable);
						}
					}}
				/>
				<InsetRow
					leading={{ symbol: "hand.raised" }}
					title={t.profile.privacy}
					external
					accessibilityHint={t.profile.opensInBrowser}
					onPress={() => {
						void openInBrowser(legalPageUrl("privacy", locale), {
							title: t.profile.privacy,
							message: t.profile.browserFailed,
						});
					}}
				/>
				<InsetRow
					leading={{ symbol: "square.and.arrow.up" }}
					title={exporting ? `${t.profile.exportData}…` : t.profile.exportData}
					onPress={exporting ? undefined : () => void onExportData()}
				/>
				<InsetRow
					title={t.profile.signOut}
					destructive
					onPress={async () => {
						// Scores still waiting to sync are only on this phone.
						const discard = await confirmUnsynced();
						if (!discard) return;
						// Confirmed sign-out: delete the saved round copy and the
						// account marker (convex-query-caching, offline copy), and
						// the watch forgets the round.
						clearLastKnown();
						clearWatchRound();
						forgetRoundReminder();
						forgetTraces();
						signOut().then(discard, () => toast.error(t.outbox.signOutFailed));
					}}
				/>
				<InsetRow
					title={t.profile.deleteAccount}
					destructive
					chevron
					onPress={() => router.push("/profile/delete-account")}
				/>
			</InsetList>
		</ScrollView>
	);
}

const styles = StyleSheet.create({
	content: {
		paddingHorizontal: metrics.screenGutter,
		paddingBottom: spacing.xxl,
		gap: spacing.lg,
	},
});
