import { redirectSystemPath } from "../../app/+native-intent";
import { pendingLink, rememberPendingLink } from "./pending-link";

const HELD = "/live/K7M4QP?resume=1";
const open = (path: string) => redirectSystemPath({ path, initial: false });

beforeEach(() => rememberPendingLink(HELD));

it.each([
	"https://fairway.appelent.nl/live/K7M4Q0",
	"https://fairway.appelent.nl/courses",
	"https://fairway.appelent.nl/live/ABCDEF",
	"fairway://live/ABCDEF",
])("a newer web link %s drops the link held for sign-in", (path) => {
	open(path);
	expect(pendingLink()).toBeNull();
});

it.each(["fairway://sso-callback?code=1", "/scorecard?roundId=abc"])(
	"%s, passing through, keeps it",
	(path) => {
		expect(open(path)).toBe(path);
		expect(pendingLink()).toBe(HELD);
	},
);

it("holds an invite across sign-in", () => {
	const route = `/join/${"a".repeat(32)}`;
	expect(open(`https://fairway.appelent.nl${route}`)).toBe(route);
	open("fairway://sso-callback?code=1");
	expect(pendingLink()).toBe(route);
});
