import { useLocalSearchParams } from "expo-router";
import { LiveLinkScreen } from "../../src/features/competitions/link/live-link-screen";

/** `https://fairway.appelent.nl/live/<code>`, claimed by the app (APP-124). */
export default function LiveLinkRoute() {
	const { code } = useLocalSearchParams<{ code: string }>();
	return <LiveLinkScreen code={code} />;
}
