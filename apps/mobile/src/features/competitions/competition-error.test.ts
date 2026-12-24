import { competitionsEn } from "../../i18n/messages/competitions";
import { competitionErrorText } from "./competition-error";

const refusal = (code: string) => ({ name: "ConvexError", data: { code } });

it("turns a refusal's code into copy, anything else into the fallback", () => {
	const { errors } = competitionsEn;
	expect(competitionErrorText(errors, refusal("full"), "x")).toBe(errors.full);
	expect(competitionErrorText(errors, refusal("other"), "x")).toBe("x");
	expect(competitionErrorText(errors, new Error("net"), "x")).toBe("x");
});
