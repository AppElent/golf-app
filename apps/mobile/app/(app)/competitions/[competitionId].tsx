import { useLocalSearchParams } from "expo-router";
import type { Id } from "../../../src/convex/api";
import { CompetitionManageScreen } from "../../../src/features/competitions/manage/competition-manage-screen";

export default function CompetitionRoute() {
	const { competitionId } = useLocalSearchParams<{
		competitionId: Id<"competitions">;
	}>();
	return <CompetitionManageScreen competitionId={competitionId} />;
}
