import { Redirect, useLocalSearchParams } from "expo-router";
import { SuggestClubScreen } from "../../../../src/features/courses/suggest/suggest-club-screen";
import { HAS_MAP_IMAGERY } from "../../../../src/features/location/map/map-imagery";

export default function SuggestClubRoute() {
	const { club } = useLocalSearchParams<{ club?: string }>();
	// The pin needs a map; a link here on a build without one goes to the picker.
	if (!HAS_MAP_IMAGERY) return <Redirect href="/courses" />;
	return <SuggestClubScreen initialClub={club ?? ""} />;
}
