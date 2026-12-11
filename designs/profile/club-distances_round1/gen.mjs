// Writes the APP-1447 club-distance boards as static Design Component pages.
// Run: node gen.mjs   (writes project/*.dc.html next to this file)
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const out = join(dirname(fileURLToPath(import.meta.url)), "project");

const CSS = `body{margin:0;background:#e4e7e1;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",Roboto,system-ui,sans-serif}
.th-light{--bg:#f3f4ef;--surface:#ffffff;--surface2:#e7ebe3;--accent:#1a7348;--accentDim:rgba(26,115,72,.10);--text:#16241c;--muted:#506157;--faint:#606b57;--sep:rgba(26,32,21,.25);--border:rgba(26,32,21,.25);--danger:#b42332;--scrim:rgba(0,0,0,.28);--alert:#f2f2f2}
.th-dark{--bg:#08130d;--surface:#11201a;--surface2:#1a2c23;--accent:#3fbf7a;--accentDim:rgba(63,191,122,.14);--text:#f1f5f0;--muted:#9aaa9f;--faint:#919789;--sep:rgba(255,255,255,.14);--border:rgba(255,255,255,.18);--danger:#ff6b6b;--scrim:rgba(0,0,0,.5);--alert:#2a2a2c}
.board{display:flex;flex-direction:column;gap:48px;padding:32px}
.row{display:flex;gap:48px;align-items:flex-start}
.col{display:flex;flex-direction:column;gap:12px}
.cap{font-size:14px;font-weight:600;color:#36423b;line-height:1.35;min-height:38px;width:390px}
.phone{width:390px;height:844px;border-radius:48px;overflow:hidden;position:relative;background:var(--bg);color:var(--text);border:1px solid rgba(0,0,0,.18);box-sizing:border-box}
.phone.se{width:375px;height:667px;border-radius:12px}
.scr{position:absolute;left:0;right:0;top:0;bottom:0;padding:58px 20px 34px;display:flex;flex-direction:column;gap:20px;overflow:hidden}
.se .scr{padding-top:28px}
.nav{display:flex;align-items:center;justify-content:space-between;min-height:44px;margin-bottom:-6px;flex:none;gap:8px}
.navbtn{border:0;background:var(--surface);color:var(--text);font-family:inherit;font-size:16px;font-weight:500;line-height:1;min-height:44px;min-width:44px;padding:0 14px;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;box-shadow:0 1px 3px rgba(0,0,0,.08)}
.navbtn.go{color:var(--accent);font-weight:600}
.navbtn.off{color:var(--faint)}
.navt{font-size:17px;font-weight:600;text-align:center;flex:1}
.lt{font-size:34px;font-weight:700;letter-spacing:.2px;line-height:1.15;margin:4px 0 -4px;flex:none}
.sect{display:flex;flex-direction:column;gap:8px;flex:none}
.hdr{font-size:15px;font-weight:600;color:var(--muted);padding:0 16px;display:flex;justify-content:space-between;align-items:baseline;gap:8px}
.hdr .cols{display:flex;font-size:13px;font-weight:600}
.hdr .cols span{width:52px;text-align:right}
.ftr{font-size:13px;color:var(--muted);padding:0 16px;line-height:1.35}
.ftr.err{color:var(--danger)}
.group{background:var(--surface);border-radius:12px;overflow:hidden;display:flex;flex-direction:column}
.sepl{height:1px;background:var(--sep);margin-left:16px;transform:scaleY(.5);transform-origin:top}
.field{padding:16px;display:flex;flex-direction:column;gap:8px}
.flabel{font-size:15px;font-weight:600}
.input{min-height:44px;border-radius:8px;background:var(--surface2);padding:0 16px;display:flex;align-items:center;justify-content:space-between;font-size:15px;box-sizing:border-box;border:1.5px solid transparent;font-variant-numeric:tabular-nums}
.input.focus{border-color:var(--accent)}
.input.bad{border-color:var(--danger)}
.input .ph{color:var(--faint)}
.input .unit{color:var(--muted);font-size:15px}
.caret{display:inline-block;width:2px;height:20px;background:var(--accent);vertical-align:middle;margin-left:1px}
.ferr{font-size:15px;color:var(--danger);line-height:1.3}
.r{display:flex;align-items:center;gap:12px;min-height:44px;padding:10px 16px;box-sizing:border-box;border:0;background:none;color:var(--text);font:inherit;text-align:left;width:100%}
.rt{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0}
.rt b{font-size:17px;font-weight:400}
.rt span{font-size:15px;color:var(--muted);line-height:1.3}
.rv{font-size:17px;color:var(--muted);font-variant-numeric:tabular-nums;white-space:nowrap}
.chev{color:var(--faint);font-size:20px;line-height:1;margin-left:-4px}
.vals{display:flex;font-size:17px;font-variant-numeric:tabular-nums}
.vals span{width:52px;text-align:right}
.vals .nil{color:var(--faint)}
.btnrow{min-height:44px;display:flex;align-items:center;justify-content:center;color:var(--accent);font-size:17px;font-weight:500;border:0;background:none;font-family:inherit;width:100%}
.empty{padding:14px 16px;font-size:15px;color:var(--muted);line-height:1.35}
.hero{background:var(--surface);border-radius:24px;padding:16px;display:flex;flex-direction:column;gap:12px;flex:none}
.hero .lbl{font-size:15px;color:var(--muted)}
.hero .two{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.hero .big{font-size:40px;font-weight:600;letter-spacing:-1px;line-height:1.05;font-variant-numeric:tabular-nums}
.hero .big small{font-size:20px;font-weight:600;color:var(--muted);letter-spacing:0;margin-left:4px}
.hero .fn{font-size:13px;color:var(--muted);line-height:1.35}
.sk{background:var(--surface2);border-radius:8px}
.dim{position:absolute;inset:0;background:var(--scrim);display:flex;align-items:center;justify-content:center}
.alert{width:270px;background:var(--alert);border-radius:14px;overflow:hidden;text-align:center;color:var(--text)}
.alert .ab{padding:19px 16px 16px;display:flex;flex-direction:column;gap:4px}
.alert .ab b{font-size:17px;font-weight:600}
.alert .ab span{font-size:13px;line-height:1.35}
.alert .ac{display:grid;grid-template-columns:1fr 1fr;border-top:1px solid var(--sep)}
.alert .ac button{min-height:44px;border:0;background:none;font:inherit;font-size:17px;color:#0a84ff}
.alert .ac button+button{border-left:1px solid var(--sep);color:var(--danger);font-weight:600}
.ax .lt{font-size:40px}.ax .navt{font-size:23px}.ax .navbtn{font-size:21px}
.ax .hdr{font-size:20px}.ax .ftr{font-size:18px}.ax .flabel{font-size:21px}.ax .input{font-size:21px;min-height:52px}.ax .input .unit{font-size:21px}
.ax .rt b{font-size:23px}.ax .rt span{font-size:20px}.ax .rv{font-size:23px}.ax .btnrow{font-size:23px}.ax .ferr{font-size:20px}
.ax .empty{font-size:20px}.ax .stackv{font-size:20px;color:var(--text);font-variant-numeric:tabular-nums}`;

// ---------- pieces ----------
const nav = ({ title = "", right, rightCls = "go", back = true }) =>
	`<div class="nav">${back ? `<button class="navbtn" aria-label="Terug">‹</button>` : `<span style="width:44px"></span>`}<span class="navt">${title}</span>${right ? `<button class="navbtn ${rightCls}">${right}</button>` : `<span style="width:44px"></span>`}</div>`;

const sepJoin = (items) => items.join(`<div class="sepl"></div>`);

const section = ({ header = "", cols = false, body, footer, footerCls = "" }) =>
	`<div class="sect">${header ? `<div class="hdr"><span>${header}</span>${cols ? `<span class="cols"><span>Carry</span><span>Totaal</span></span>` : ""}</div>` : ""}${body}${footer ? `<div class="ftr ${footerCls}">${footer}</div>` : ""}</div>`;

const group = (items) => `<div class="group">${sepJoin(items)}</div>`;

const field = ({ label, value = "", ph = "", unit = "", focus = false, bad = false, error = "" }) =>
	`<div class="field"><label class="flabel">${label}</label><div class="input${focus ? " focus" : ""}${bad ? " bad" : ""}"><span>${value ? value : ""}${focus ? `<span class="caret"></span>` : ""}${value ? "" : `<span class="ph">${ph}</span>`}</span>${unit ? `<span class="unit">${unit}</span>` : ""}</div>${error ? `<div class="ferr" role="alert">${error}</div>` : ""}</div>`;

const row = ({ title, sec = "", value = "", chevron = false, vals }) =>
	`<button class="r"><span class="rt"><b>${title}</b>${sec ? `<span>${sec}</span>` : ""}</span>${vals ? `<span class="vals">${vals.map((v) => (v === "–" ? `<span class="nil">–</span>` : `<span>${v}</span>`)).join("")}</span>` : ""}${value ? `<span class="rv">${value}</span>` : ""}${chevron ? `<span class="chev" aria-hidden="true">›</span>` : ""}</button>`;

const phone = (theme, inner, { se = false, ax = false, overlay = "" } = {}) =>
	`<div class="phone th-${theme}${se ? " se" : ""}${ax ? " ax" : ""}"><div class="scr">${inner}</div>${overlay}</div>`;

const col = (cap, ph) => `<div class="col"><div class="cap">${cap}</div>${ph}</div>`;

// ---------- data ----------
const BAG = [
	["Driver", 228, 251],
	["3w", 205, 224],
	["5w", 192, null],
	["4i", 176, null],
	["5i", 168, 181],
	["6i", 158, 170],
	["7i", 150, 162],
	["8i", 140, 150],
	["9i", 129, 137],
	["PW", 118, 124],
	["GW", 102, null],
	["SW", 86, 90],
];
const yd = (m) => Math.round(m * 1.09361);

// ---------- screens ----------
function bagScreen({ units = "m" } = {}) {
	const fmt = (m) => (units === "m" ? `${m} m` : `${yd(m)} yd`);
	return (
		nav({ title: "", right: "Club toevoegen", rightCls: "" }) +
		`<div class="lt">Mijn tas</div>` +
		group(
			BAG.map(([name, carry, total]) =>
				row({
					title: name,
					sec: total ? `Totaal ${fmt(total)}` : "",
					value: fmt(carry),
					chevron: true,
				}),
			),
		)
	);
}

const fieldsGroup = ({ name, carry, total, unit = "m", focus, totalError, carryPh = "150", namePh = "Ijzer 7" }) =>
	group([
		field({ label: "Naam", value: name, ph: namePh, focus: focus === "name" }),
		field({ label: "Carry", value: carry, ph: carryPh, unit, focus: focus === "carry" }),
		field({ label: "Totaal", value: total, ph: "Optioneel", unit, focus: focus === "total", bad: !!totalError, error: totalError }),
	]);

const FIELDS_FOOTER = "Carry: tot de bal landt. Totaal: tot hij stilligt.";

const measured = ({ total = 164, shots = 11, low = 157, high = 170, unit = "m", few = false }) =>
	section({
		header: "Gemeten op de baan",
		body: group([
			row({
				title: `${total} ${unit} totaal`,
				sec: few
					? `${shots} slagen · nog ${3 - shots} tot Fairway hem gebruikt`
					: `${shots} slagen · meestal ${low}–${high} ${unit}`,
			}),
			`<button class="btnrow">Gebruik ${total} ${unit} als totaal</button>`,
		]),
		footer: "Op de baan rekent Fairway met je gemeten totaal zodra een club 3 slagen heeft.",
	});

const HISTORY_7I = [
	["14 nov 2026", "Nu · uit 9 slagen", ["150", "162"]],
	["2 okt 2026", "Ingevoerd", ["150", "158"]],
	["21 aug 2026", "Ingevoerd", ["145", "158"]],
];

const historyPreview = () =>
	section({
		header: "Geschiedenis",
		cols: true,
		body: group([
			...HISTORY_7I.map(([d, s, v]) => row({ title: d, sec: s, vals: v })),
			row({ title: "Alle wijzigingen", value: "5", chevron: true }),
		]),
		footer: "Verander je een afstand, dan bewaart Fairway de oude hier met de datum.",
	});

const historyEmpty = () =>
	section({
		header: "Geschiedenis",
		body: `<div class="group"><div class="empty">Nog geen eerdere afstanden. Verander je een afstand, dan bewaart Fairway de oude hier met de datum.</div></div>`,
	});

function editorTop() {
	return (
		nav({ title: "Club bewerken", right: "Bewaar" }) +
		section({ body: fieldsGroup({ name: "7i", carry: "150", total: "162" }), footer: FIELDS_FOOTER }) +
		measured({}) +
		historyPreview()
	);
}

function editorScrolled() {
	return nav({ title: "Club bewerken", right: "Bewaar" }) + measured({}) + historyPreview();
}

function historyScreen(kind = "7i") {
	if (kind === "old") {
		return (
			nav({ title: "Geschiedenis" }) +
			`<div class="hero"><span class="lbl">Driver · nu</span><div class="two"><div><div class="big">228<small>m</small></div><span class="fn">carry</span></div><div><div class="big">251<small>m</small></div><span class="fn">totaal</span></div></div><span class="fn">Sinds 9 dec 2026 · ingevoerd</span></div>` +
			section({
				header: "2026",
				cols: true,
				body: group([row({ title: "9 dec 2026", sec: "Nu · ingevoerd", vals: ["228", "251"] })]),
			}) +
			section({
				header: "Eerder",
				cols: true,
				body: group([row({ title: "Datum onbekend", sec: "Uit je tas van vóór de geschiedenis", vals: ["222", "–"] })]),
				footer: "Wat je invoerde voordat Fairway afstanden bewaarde, staat hier zonder datum.",
			})
		);
	}
	return (
		nav({ title: "Geschiedenis" }) +
		`<div class="hero"><span class="lbl">7i · nu</span><div class="two"><div><div class="big">150<small>m</small></div><span class="fn">carry</span></div><div><div class="big">162<small>m</small></div><span class="fn">totaal</span></div></div><span class="fn">Sinds 14 nov 2026 · totaal uit 9 gemarkeerde slagen</span></div>` +
		section({
			header: "2026",
			cols: true,
			body: group([
				row({ title: "14 nov", sec: "Uit 9 slagen · totaal +4", vals: ["150", "162"] }),
				row({ title: "2 okt", sec: "Ingevoerd · carry +5", vals: ["150", "158"] }),
				row({ title: "21 aug", sec: "Ingevoerd · totaal erbij", vals: ["145", "158"] }),
				row({ title: "3 mei", sec: "Ingevoerd · carry +5", vals: ["145", "–"] }),
			]),
		}) +
		section({
			header: "2025",
			cols: true,
			body: group([row({ title: "12 sep", sec: "Club toegevoegd", vals: ["140", "–"] })]),
			footer: "Gemeten afstanden zijn totaal: carry plus rol.",
		})
	);
}

const skeleton = () =>
	nav({ title: "Club bewerken", right: "Bewaar", rightCls: "off" }) +
	`<div class="group" style="padding:16px;gap:14px">${[0, 1, 2].map(() => `<div class="sk" style="height:16px;width:30%"></div><div class="sk" style="height:44px"></div>`).join("")}</div><div class="group" style="padding:16px;gap:12px"><div class="sk" style="height:16px;width:55%"></div><div class="sk" style="height:16px;width:80%"></div></div>`;

function stateScreens() {
	return [
		[
			"Nieuwe club: alleen naam, carry en een optioneel totaal; nog geen meting of geschiedenis",
			nav({ title: "Club toevoegen", right: "Bewaar" }) +
				section({ body: fieldsGroup({ name: "", carry: "", total: "", focus: "name" }), footer: FIELDS_FOOTER }),
		],
		[
			"Club zonder totaal en zonder geschiedenis (5w); 2 gemeten slagen, nog niet gebruikt op de baan",
			nav({ title: "Club bewerken", right: "Bewaar" }) +
				section({ body: fieldsGroup({ name: "5w", carry: "192", total: "" }), footer: FIELDS_FOOTER }) +
				measured({ total: 195, shots: 2, few: true }) +
				historyEmpty(),
		],
		[
			"Bewaar met een totaal korter dan de carry: het veld zegt waarom, er wordt niets bewaard",
			nav({ title: "Club bewerken", right: "Bewaar" }) +
				section({
					body: fieldsGroup({ name: "7i", carry: "150", total: "145", focus: "total", totalError: "Totaal kan niet korter zijn dan de carry (150 m)." }),
					footer: FIELDS_FOOTER,
				}),
		],
		[
			"Offline: bewaren mislukt, de invoer blijft staan; de geschiedenis komt terug zodra je online bent",
			nav({ title: "Club bewerken", right: "Bewaar" }) +
				section({
					body: fieldsGroup({ name: "7i", carry: "152", total: "162" }),
					footer: "Club niet opgeslagen. Controleer je verbinding en probeer opnieuw.",
					footerCls: "err",
				}) +
				section({
					header: "Geschiedenis",
					body: `<div class="group"><div class="empty">De geschiedenis laadt zodra je weer online bent.</div></div>`,
				}),
		],
		["Laden van een bestaande club", skeleton()],
		[
			"Verwijderen vanuit Mijn tas: de bevestiging noemt de geschiedenis",
			bagScreen(),
			`<div class="dim"><div class="alert" role="alertdialog"><div class="ab"><b>7i verwijderen?</b><span>De afstanden en de geschiedenis van deze club gaan ook weg.</span></div><div class="ac"><button>Annuleer</button><button>Verwijderen</button></div></div></div>`,
		],
	];
}

const STATS = [
	["Driver", "Gemeten totaal · meestal 238–255 · 14 slagen", "247 m"],
	["3w", "Ingevoerd totaal", "224 m"],
	["5w", "Ingevoerd carry · nog geen totaal", "192 m"],
	["5i", "Gemeten totaal · meestal 176–189 · 6 slagen", "183 m"],
	["7i", "Gemeten totaal · meestal 157–170 · 11 slagen", "164 m"],
	["9i", "Ingevoerd totaal", "137 m"],
	["PW", "Gemeten totaal · 2 slagen", "126 m"],
];
const statsScreen = () =>
	nav({ title: "", back: false }) +
	`<div class="lt">Statistieken</div>` +
	section({
		header: "Clubafstanden",
		body: group(STATS.map(([t, s, v]) => row({ title: t, sec: s, value: v }))),
		footer: "Gemeten is totaal: carry plus rol, uit slagen die je op de baan markeert. Zonder slagen zie je wat je invoerde.",
	});

function largeEditor() {
	return (
		nav({ title: "Club bewerken", right: "Bewaar" }) +
		section({ body: fieldsGroup({ name: "7i", carry: "150", total: "162" }), footer: FIELDS_FOOTER }) +
		measured({})
	);
}
function largeHistory() {
	const r = (d, s, c, t) =>
		`<button class="r"><span class="rt"><b>${d}</b><span>${s}</span><span class="stackv">Carry ${c} m · totaal ${t}</span></span></button>`;
	return (
		nav({ title: "Geschiedenis" }) +
		section({
			header: "2026",
			body: group([
				r("14 nov", "Uit 9 slagen · totaal +4", 150, "162 m"),
				r("2 okt", "Ingevoerd · carry +5", 150, "158 m"),
				r("21 aug", "Ingevoerd · totaal erbij", 145, "158 m"),
				r("3 mei", "Ingevoerd · carry +5", 145, "–"),
			]),
		})
	);
}

// ---------- boards ----------
function page(title, w, h, body) {
	return `<!doctype html>
<html lang="nl">
<head>
<meta charset="utf-8">
<title>${title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<style>
${CSS}
</style>
</helmet>
<div class="board" style="width: ${w}px; box-sizing: border-box">
${body}
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":${w},"height":${h}}}'>
class Component extends DCLogic {
renderVals() { return {}; }
}
</script>
</body>
</html>
`;
}

const rowW = (n) => 64 + n * 390 + (n - 1) * 48;
const ROW_H = 38 + 12 + 844;
const boardH = (rows, phoneH = 844) => 64 + rows * (50 + phoneH) + (rows - 1) * 48;

const boards = {};

boards["Main.dc.html"] = {
	title: "BG-Bag: Mijn tas met carry en totaal",
	cols: 3,
	rows: 1,
	body: `<div class="row">${col("Mijn tas, licht: carry als waarde, totaal eronder; 5w, 4i en GW hebben geen totaal", phone("light", bagScreen()))}${col("Mijn tas, donker", phone("dark", bagScreen()))}${col("Een golfer die yards gebruikt: dezelfde lijst in yd", phone("light", bagScreen({ units: "yd" })))}</div>`,
};

boards["BG-Editor.dc.html"] = {
	title: "BG-Editor: club bewerken met carry, totaal, meting en geschiedenis",
	cols: 4,
	rows: 1,
	body: `<div class="row">${col("Club bewerken, licht: drie velden met de eenheid in het veld; de meting vult het totaal", phone("light", editorTop()))}${col("Licht, doorgescrold: de laatste 3 afstanden en Alle wijzigingen", phone("light", editorScrolled()))}${col("Club bewerken, donker", phone("dark", editorTop()))}${col("Donker, doorgescrold", phone("dark", editorScrolled()))}</div>`,
};

boards["BG-History.dc.html"] = {
	title: "BG-History: alle wijzigingen van een club",
	cols: 3,
	rows: 1,
	body: `<div class="row">${col("Geschiedenis, licht: nieuwste eerst, per jaar; elke rij is de afstand vanaf die datum", phone("light", historyScreen()))}${col("Geschiedenis, donker", phone("dark", historyScreen()))}${col("Een club van vóór deze versie: zijn oude carry staat er zonder datum", phone("light", historyScreen("old")))}</div>`,
};

const states = stateScreens();
boards["BG-States.dc.html"] = {
	title: "BG-States: nieuw, zonder totaal, ongeldig, offline, laden, verwijderen",
	cols: states.length,
	rows: 2,
	body: ["light", "dark"]
		.map(
			(th) =>
				`<div class="row">${states.map(([cap, inner, overlay]) => col(`${th === "light" ? "" : "Donker · "}${cap}`, phone(th, inner, { overlay: overlay ?? "" }))).join("")}</div>`,
		)
		.join(""),
};

boards["BG-Stats.dc.html"] = {
	title: "BG-Stats: Clubafstanden op Statistieken",
	cols: 2,
	rows: 1,
	body: `<div class="row">${col("Statistieken, licht: gemeten totaal waar slagen zijn, anders wat je invoerde, met het soort erbij", phone("light", statsScreen()))}${col("Statistieken, donker", phone("dark", statsScreen()))}</div>`,
};

boards["BG-Large.dc.html"] = {
	title: "BG-Large: grote tekst en iPhone SE",
	cols: 3,
	rows: 1,
	body: `<div class="row">${col("Grootste tekst (xxxL): de velden blijven onder hun label, de eenheid in het veld", phone("light", largeEditor(), { ax: true }))}${col("Grootste tekst, donker: in de geschiedenis gaan de afstanden onder de datum", phone("dark", largeHistory(), { ax: true }))}${col("iPhone SE (375 × 667): de meting begint onder de vouw", phone("light", editorTop(), { se: true }))}</div>`,
};

for (const [file, b] of Object.entries(boards)) {
	const w = rowW(b.cols);
	const h = boardH(b.rows);
	b.w = w;
	b.h = h;
	writeFileSync(join(out, file), page(b.title, w, h, b.body));
}
writeFileSync(join(out, "..", "boards.json"), JSON.stringify(Object.fromEntries(Object.entries(boards).map(([f, b]) => [f, { title: b.title, w: b.w, h: b.h }])), null, 1));
console.log(Object.entries(boards).map(([f, b]) => `${f} ${b.w}x${b.h}`).join("\n"));
