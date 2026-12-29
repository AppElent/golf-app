import { useLocalSearchParams } from "expo-router";
import type { Id } from "../../../../../src/convex/api";
import { ScorecardEditorScreen } from "../../../../../src/features/courses/scorecard/scorecard-editor-screen";

export default function ScorecardRoute() {
	const { courseId, resume, simulate } = useLocalSearchParams<{
		courseId: Id<"courses">;
		resume?: string;
		simulate?: string;
	}>();
	return (
		<ScorecardEditorScreen
			courseId={courseId}
			resume={resume === "1"}
			simulate={simulate === "1"}
		/>
	);
}
