import { Stack } from "expo-router";
import { CompetitionCreateScreen } from "../../../src/features/competitions/create/competition-create-screen";
import { useI18n } from "../../../src/i18n";

export default function NewCompetitionRoute() {
	const { t } = useI18n();
	return (
		<>
			<Stack.Screen options={{ title: t.competitions.createTitle }} />
			<CompetitionCreateScreen />
		</>
	);
}
