import { useLocalSearchParams } from "expo-router";
import { LiveLinkScreen } from "../../src/features/competitions/link/live-link-screen";

/**
 * `https://fairway.appelent.nl/live/<code>`, claimed by the app (APP-124).
 * `?resume=1` is the same link reopened after sign-in (`pending-link.ts`).
 */
export default function LiveLinkRoute() {
	const { code, resume } = useLocalSearchParams<{
		code: string;
		resume?: string;
	}>();
	return <LiveLinkScreen code={code} resume={resume === "1"} />;
}
