import * as Application from "expo-application";
import Constants from "expo-constants";
import * as Updates from "expo-updates";
import { fmt, useI18n } from "../../../i18n";
import { buildLabel, otaLabel } from "../../../monitoring/release";
import { InsetList, InsetRow } from "../../../ui/inset-list";
import { openInBrowser } from "../open-in-browser";

export function AboutSection() {
	const { t } = useI18n();
	return (
		<InsetList
			header={t.profile.about}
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
				leading={{ symbol: "map" }}
				title={t.play.osmCredit}
				external
				accessibilityHint={t.profile.opensInBrowser}
				onPress={() => {
					void openInBrowser("https://www.openstreetmap.org/copyright", {
						title: t.play.osmCredit,
						message: t.profile.browserFailed,
					});
				}}
			/>
		</InsetList>
	);
}
