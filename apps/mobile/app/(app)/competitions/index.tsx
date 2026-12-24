import { Stack } from "expo-router";
import { CompetitionsListScreen } from "../../../src/features/competitions/list/competitions-list-screen";
import { useI18n } from "../../../src/i18n";

export default function CompetitionsRoute() {
	const { t } = useI18n();
	return (
		<>
			<Stack.Screen options={{ title: t.competitions.title }} />
			<CompetitionsListScreen />
		</>
	);
}
