import { Stack } from "expo-router";
import { WhatsNewScreen } from "../../../../src/features/profile/whats-new/whats-new-screen";
import { useI18n } from "../../../../src/i18n";

export default function WhatsNewRoute() {
	const { t } = useI18n();
	return (
		<>
			<Stack.Screen options={{ title: t.whatsNew.title }} />
			<WhatsNewScreen />
		</>
	);
}
