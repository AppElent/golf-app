// Adds this round's page to the Design canvas index: node canvas.mjs <work folder> <live canvas.json>
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const [work, live] = process.argv.slice(2);
const { sizes } = JSON.parse(readFileSync(join(work, "boards.json"), "utf8"));
const canvas = JSON.parse(readFileSync(live, "utf8"));
const page = "app1410";

for (const [id, note] of Object.entries(canvas.notes)) if (note.page === page) { delete canvas.notes[id]; canvas.noteOrder = canvas.noteOrder.filter((n) => n !== id); }
for (const [file, board] of Object.entries(canvas.boards)) if (board.page === page) { delete canvas.boards[file]; canvas.order = canvas.order.filter((f) => f !== file); }
if (!canvas.pages.some((p) => p.id === page)) canvas.pages.unshift({ id: page, name: "APP-1410 Hole view" });
canvas.launch = { view: "canvas", page };

const add = (id, note) => { canvas.notes[id] = { page, ...note }; canvas.noteOrder.push(id); };
const title = (id, y, text) => add(id, { kind: "title1", maxW: 1900, text, w: 240, x: 0, y });
const note = (id, x, y, fill, text, w = 600) => add(id, { fill, size: 24, text, w, x, y });

title("hvTitle", -280, "APP-1410 · Ronde 1: de hole vrij van meldingen en kolom");
note("hvWhat", 0, 0, "blue", `Wat verandert
Nu: tot drie balken over de green en de ring half onder de kolom.
Nieuw: hoogstens één melding, in de holetitel. Herstel is een ronde knop rechtsonder. De hele hole staat naast de kolom.

Blijft: één vinger richt, twee vingers schuiven, tikken richt, ‹ › en de holelijst wisselen van hole.
Alle hindernissen staan in de kolom. Nu zijn dat er hoogstens vier.`);
note("hvChoices", 680, 0, "teal", `Te kiezen (advies eerst)
1. Melding: A in de holetitel, of B als losse balk naast de kolom. A bedekt nooit de kaart en heeft één vaste plek.
2. Bij twee meldingen tegelijk wint de GPS- of offlinestatus van de skinsstand. De stand staat ook op het scoreblad en de scorekaart.
3. Past de kolom niet, dan eerst compacte rijen en buren samenvoegen (Bunkers L 412–435). Alternatief: de kolom laten scrollen.`);
note("hvNumbers", 1360, 0, "gray", `Nagerekend op 216 combinaties van hole en tee (4 banen)
Green of ring onder melding of herstelknop: nu 216, nieuw 0.
Green of ring onder de kolom: nu 24, nieuw 0.
Kaart: 4% kleiner in het midden, hoogstens 12% (iPhone SE, grote tekst).
Kolom op 390×844: 172 gewoon, 37 compact, 7 samengevoegd, 0 scrollen.
iPhone SE: 2 scrollen. SE met simulatie: 30 scrollen.`);

const rows = [
	["hv1", "1 · De keuze: waar staat de melding?", ["HV1-Try", "HV1-Now", "HV1-A", "HV1-B", "HV1-Start", "HV1-Plain"]],
	["hv2", "2 · Lange holes: elke hindernis zichtbaar", ["HV2-Now", "HV2-New", "HV2-Most", "HV2-Bend"]],
	["hv3", "3 · De ring komt niet onder de kolom", ["HV3-Edge", "HV3-RowBefore", "HV3-RowAfter"]],
	["hv4", "4 · iPhone SE en grote tekst", ["HV4-SE", "HV4-SE15", "HV4-SELarge", "HV4-Large", "HV4-Large15"]],
	["hv5", "5 · Andere standen", ["HV5-NoGps", "HV5-Weak", "HV5-Offline", "HV5-Preview", "HV5-Sim", "HV5-Green", "HV5-Club", "HV5-NextTee", "HV5-NoMap"]],
];
let y = 1100;
for (const [id, text, names] of rows) {
	title(id, y - 280, text);
	names.forEach((name, i) => {
		const file = `${name}.dc.html`;
		const { w, h, title: label } = sizes[file];
		canvas.boards[file] = { x: i * 470, y, w, h, page, title: label, is_interactive: true };
		canvas.order.push(file);
	});
	y += 844 + 480;
}
note("hvTry", 6 * 470, 1100, "green", `Probeer het eerste bord
Sleep op de kaart, ook naar de kolom toe: de ring stopt ernaast.
Tik op de kaart of op een rij: de ring gaat erheen.
Tik op ↺: terug naar het begin.
Tik op de melding: de volgende melding, of geen. De hole blijft staan.`, 520);
note("hvRow", 3 * 470, 1100 + 2 * 1324, "gray", `Ligt een doel achter de kolom, dan schuift de kaart net genoeg mee. Dat geldt voor 11 van de 1662 rijen.
Na zo'n verschuiving kan de tee onder de herstelknop liggen, zoals hier. Bij de standaarduitsnede gebeurt dat nooit.`, 520);
y -= 200;
note("hvVoice", 0, y, "gray", `VoiceOver leest in deze volgorde
Sluiten, vorige, titel, volgende, menu, melding, alle afstanden, kaart, Herstel richtpunt, greenweergave, score, slag markeren.
De melding wordt voluit gelezen ("Niet op deze hole, afstanden vanaf de tee"). Samengevoegde bunkers worden als groep gelezen. Een verborgen skinsstand wordt nog wel gemeld.`);
note("hvCredit", 680, y, "gray", `Play ziet er in licht en donker hetzelfde uit, dus er is één versie van elk bord.
Laden verandert niet ten opzichte van het goedgekeurde ontwerp.
Luchtfoto's: PDOK / Beeldmateriaal.nl, CC BY 4.0. De app houdt Apple Maps.`);
writeFileSync(join(work, "project", "canvas.json"), JSON.stringify(canvas));
