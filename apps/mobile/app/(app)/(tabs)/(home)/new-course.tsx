import { useLocalSearchParams } from "expo-router";
import { NewCourseScreen } from "../../../../src/features/courses/scorecard/new-course-screen";

export default function NewCourseRoute() {
	const { club } = useLocalSearchParams<{ club?: string }>();
	return <NewCourseScreen initialClub={club ?? ""} />;
}
