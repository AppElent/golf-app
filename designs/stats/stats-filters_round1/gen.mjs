// APP-1331 round 1: writes the canvas artboards (SF-*.dc.html) for the
// "APP-1331 Stats filters" page of the Fairway — Rounds & stats canvas.
// Usage: node gen.mjs <out-dir>   (writes <out-dir>/project/SF-*.dc.html)
// Tokens come from apps/mobile/src/theme/tokens.ts; the data is made up.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const out = process.argv[2] ?? ".";
mkdirSync(join(out, "project"), { recursive: true });

const CSS = `
body{margin:0;background:#e4e7e1;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",Roboto,system-ui,sans-serif}
.th-light{--bg:#f3f4ef;--surface:#ffffff;--surface2:#e7ebe3;--accent:#1a7348;--accentFill:#1a7348;--onAccent:#ffffff;--accentDim:rgba(26,115,72,.10);--accentInk:#1c6b45;--text:#16241c;--muted:#506157;--faint:#606b57;--sep:rgba(60,62,50,.10);--borderStrong:rgba(26,32,21,.25);--danger:#b42332;--other:#8b958c;--birdie:#1f8a55;--bogey:#d4503f;--par:#6f7a71;--menu:#f9f9f7;--menuSep:rgba(60,62,50,.16);--dim:rgba(0,0,0,.14);--navbg:#f3f4ef}
.th-dark{--bg:#08130d;--surface:#11201a;--surface2:#1a2c23;--accent:#3fbf7a;--accentFill:#3fbf7a;--onAccent:#06110b;--accentDim:rgba(63,191,122,.14);--accentInk:#7fe0a6;--text:#f1f5f0;--muted:#9aaa9f;--faint:#919789;--sep:rgba(255,255,255,.14);--borderStrong:rgba(255,255,255,.14);--danger:#ff6b6b;--other:#6d7b72;--birdie:#34a56a;--bogey:#cf6a5b;--par:#7f8d84;--menu:#252826;--menuSep:rgba(255,255,255,.12);--dim:rgba(0,0,0,.35);--navbg:#08130d}
.board{display:flex;gap:48px;padding:32px;box-sizing:border-box;align-items:flex-start}
.col{display:flex;flex-direction:column;gap:12px}
.cap{font-size:14px;font-weight:600;color:#36423b;min-height:18px;line-height:1.3}
.phone{border-radius:48px;overflow:hidden;position:relative;background:var(--bg);color:var(--text);border:1px solid rgba(0,0,0,.18);box-sizing:border-box;flex:none}
.scr{position:absolute;inset:0;padding:60px 20px 0;display:flex;flex-direction:column;gap:24px;overflow:hidden}
.lt{font-size:34px;font-weight:700;letter-spacing:-.4px;margin:0 0 -10px}
.navsm{position:absolute;left:0;right:0;top:0;height:96px;padding-top:54px;box-sizing:border-box;text-align:center;font-size:17px;font-weight:600;background:var(--navbg);border-bottom:1px solid var(--sep);z-index:2}
.card{background:var(--surface);border-radius:24px;padding:16px;box-sizing:border-box}
.list{background:var(--surface);border-radius:24px;overflow:hidden}
.row{display:flex;align-items:center;min-height:56px;padding:8px 16px;gap:12px;font-size:17px;border-top:1px solid var(--sep);box-sizing:border-box}
.row:first-child{border-top:0}
.rt{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
.row .v{margin-left:auto;color:var(--muted);font-variant-numeric:tabular-nums;flex:none}
.sec{display:block;font-size:13px;color:var(--muted);line-height:1.3}
.new{display:inline-block;font-size:11px;font-weight:700;color:var(--accentInk);background:var(--accentDim);border-radius:999px;padding:1px 7px;margin-left:6px;vertical-align:2px}
.hdr{font-size:13px;color:var(--muted);padding:0 16px 7px;font-weight:600;margin:0}
.ftr{font-size:13px;color:var(--muted);padding:7px 16px 0;line-height:1.35;margin:0}
.lbl{font-size:13px;font-weight:600;color:var(--muted)}
.fn{font-size:13px;color:var(--muted);line-height:1.35}
.big{font-size:52px;font-weight:600;letter-spacing:-1.5px;line-height:1.05}
.chev{color:var(--faint);flex:none}
.cmp{display:grid;grid-template-columns:128px minmax(0,1fr) 34px;align-items:center;gap:10px;font-size:15px}
.trk{height:10px;border-radius:5px;background:var(--surface2);overflow:hidden}
.trk span{display:block;height:10px;border-radius:5px}
.num{text-align:right;font-variant-numeric:tabular-nums;font-weight:600}
.leak{display:flex;flex-direction:column;gap:8px;width:100%;border:0;text-align:left;color:var(--text);font:inherit}
.filters{display:flex;flex-direction:column;gap:8px}
.pills{display:flex;gap:8px;flex-wrap:wrap}
.pill{display:inline-flex;align-items:center;gap:6px;min-height:36px;max-width:230px;padding:0 12px 0 14px;border-radius:999px;border:0;background:var(--surface);color:var(--text);font:600 15px/1.2 inherit;box-sizing:border-box;cursor:pointer;margin:4px 0}
.pill span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pill.on{background:var(--accentDim);color:var(--accentInk)}
.pill.clear{background:none;color:var(--accent);padding:0 8px}
.pill svg{flex:none}
.gm{display:flex;flex-direction:column;gap:12px}
.gmh{font-size:17px;font-weight:600}
.cross{display:grid;grid-template-columns:minmax(0,1fr) 112px minmax(0,1fr);grid-template-rows:auto 112px auto;align-items:center;justify-items:center;gap:6px 8px}
.cv{display:flex;flex-direction:column;align-items:center;gap:1px;font-variant-numeric:tabular-nums}
.cv b{font-size:22px;font-weight:600;letter-spacing:-.3px}
.cv span{font-size:13px;color:var(--muted)}
.cv.top b{color:var(--accentInk)}
.disc{width:104px;height:104px;border-radius:52px;background:var(--accentDim);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;color:var(--accentInk);font-size:13px;font-weight:600;position:relative}
.prow{display:grid;grid-template-columns:70px minmax(0,1fr) 48px;align-items:center;gap:12px;min-height:52px}
.pn{font-size:17px;font-weight:600}
.pnum{text-align:right;font-variant-numeric:tabular-nums;font-size:17px;font-weight:600}
.ptrk{position:relative;height:12px;border-radius:6px;background:var(--surface2)}
.pmid{position:absolute;left:50%;top:-5px;bottom:-5px;width:2px;margin-left:-1px;background:var(--muted);border-radius:1px}
.pbar{position:absolute;top:0;bottom:0}
.tabbar{position:absolute;left:16px;right:16px;bottom:24px;height:62px;border-radius:31px;background:var(--surface);display:grid;grid-template-columns:repeat(4,minmax(0,1fr));align-items:center;border:1px solid var(--sep);z-index:3}
.tab{display:flex;flex-direction:column;align-items:center;gap:3px;font-size:10px;font-weight:600;color:var(--muted)}
.tab.on{color:var(--accentInk)}
.dim{position:absolute;inset:0;background:var(--dim);z-index:4}
.menu{position:absolute;z-index:5;width:262px;border-radius:14px;background:var(--menu);box-shadow:0 12px 40px rgba(0,0,0,.28);overflow:hidden;font-size:17px}
.mi{display:flex;align-items:center;gap:10px;min-height:44px;padding:8px 16px 8px 12px;border-top:1px solid var(--menuSep);box-sizing:border-box}
.mi:first-child{border-top:0}
.mi .ck{width:18px;flex:none;color:var(--text)}
.mi .mt{display:flex;flex-direction:column;flex:1;min-width:0}
.mi small{font-size:13px;color:var(--muted)}
.mgap{height:8px;background:var(--menuSep)}
.empty{display:flex;flex-direction:column;align-items:center;text-align:center;gap:8px;padding:28px 20px}
.empty b{font-size:20px;font-weight:700}
.btn{min-height:44px;padding:0 20px;border-radius:999px;border:0;background:var(--accentFill);color:var(--onAccent);font:600 16px inherit;margin-top:8px}
.sk{background:var(--surface2);border-radius:7px}
.sheet{position:absolute;left:0;right:0;bottom:0;background:var(--bg);border-radius:22px 22px 0 0;display:flex;flex-direction:column}
.hole{display:flex;align-items:center;min-height:64px;padding:0 8px}
.sh-a{min-width:84px;min-height:44px;border:0;background:none;font:500 17px/1 inherit;color:var(--muted);text-align:left;padding:0 8px}
.sh-s{color:var(--accent);font-weight:700;text-align:right}
.ht{flex:1;text-align:center;display:flex;flex-direction:column;align-items:center}
.ht b{font-size:22px;font-weight:800;letter-spacing:-.3px}
.ht span{font-size:13px;color:var(--muted);font-variant-numeric:tabular-nums}
.body{padding:4px 16px 16px;display:flex;flex-direction:column;gap:12px}
.me{background:var(--surface);border-radius:24px;padding:14px 14px 16px;display:flex;flex-direction:column;gap:14px}
.mehead{display:flex;align-items:center;gap:10px}
.av{width:34px;height:34px;border-radius:17px;background:var(--accentDim);color:var(--accentInk);font-weight:700;display:flex;align-items:center;justify-content:center;font-size:14px;flex:none}
.badge{margin-left:auto;font-size:13px;font-weight:700;color:var(--accentInk);background:var(--accentDim);border-radius:999px;padding:4px 10px}
.hero{display:flex;align-items:center;justify-content:center;gap:28px}
.rb{width:52px;height:52px;border-radius:26px;border:0;background:var(--surface2);color:var(--text);font:500 28px/1 inherit;display:flex;align-items:center;justify-content:center}
.bignum{font-size:72px;font-weight:800;line-height:1;letter-spacing:-2px;font-variant-numeric:tabular-nums;min-width:64px;text-align:center}
.qp{display:flex;justify-content:center;gap:8px}
.qp button{width:52px;height:40px;border-radius:20px;border:0;background:var(--bg);color:var(--muted);font:700 16px inherit;font-variant-numeric:tabular-nums}
.qp button.on{background:var(--accentFill);color:var(--onAccent)}
.lab{font-size:12px;font-weight:700;color:var(--muted);letter-spacing:.2px}
.grp{display:flex;flex-direction:column;gap:6px}
.fw{display:flex;gap:4px;height:52px}
.fw button{border:0;font:600 14px inherit;display:flex;align-items:center;justify-content:center;gap:4px;color:var(--text);background:var(--surface2);flex:1;border-radius:6px;padding:0}
.fw .l{border-radius:16px 6px 6px 16px}
.fw .r{border-radius:6px 16px 16px 6px}
.fw .fm{flex:1.5;background:var(--accentDim)}
.fw button.on{background:var(--accentFill);color:var(--onAccent)}
.fw button.miss.on{background:var(--text);color:var(--bg)}
.tiles3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.st{background:var(--bg);border-radius:16px;padding:8px 6px;display:flex;flex-direction:column;align-items:center;gap:6px;min-height:80px;box-sizing:border-box}
.ctl{display:flex;align-items:center;gap:10px;font-variant-numeric:tabular-nums}
.ctl button{width:36px;height:36px;border-radius:18px;border:0;background:var(--surface2);color:var(--text);font:500 20px/1 inherit}
.ctl b{font-size:20px;min-width:18px;text-align:center}
.tog{min-height:36px;padding:0 14px;border-radius:18px;border:0;background:var(--surface2);color:var(--muted);font:600 15px inherit;display:inline-flex;align-items:center;gap:6px}
.tog.on{background:#c9a35a;color:#1d1608}
.plus{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-template-rows:44px 44px 44px;gap:4px}
.plus button{border:0;border-radius:10px;background:var(--surface2);color:var(--text);font:600 14px inherit;display:flex;align-items:center;justify-content:center;gap:4px}
.plus button.on{background:var(--text);color:var(--bg)}
.plus .g{border-radius:22px;background:var(--accentDim);color:var(--accentInk);font-size:13px;display:flex;align-items:center;justify-content:center}
.flight{background:var(--surface);border-radius:20px;overflow:hidden}
.fr{display:flex;align-items:center;gap:10px;min-height:58px;padding:6px 12px;border-top:1px solid var(--sep);box-sizing:border-box}
.fr:first-child{border-top:0}
.fn2{flex:1;display:flex;flex-direction:column;font-size:16px;font-weight:600;min-width:0}
.fn2 small{font-size:12px;font-weight:500;color:var(--muted)}
.fp{display:flex;gap:5px}
.fp button{width:38px;height:38px;border-radius:19px;border:0;background:var(--bg);color:var(--muted);font:700 15px inherit}
.fp button.on{background:var(--accentFill);color:var(--onAccent)}
.note{border:1px dashed rgba(26,32,21,.35);border-radius:16px;padding:12px 14px;font-size:13px;color:#36423b;line-height:1.4;background:rgba(255,255,255,.55);box-sizing:border-box}
.xl .row{flex-direction:column;align-items:flex-start;gap:4px;font-size:23px}
.xl .row .v{margin-left:0;font-size:23px}
.xl .sec{font-size:18px}
.xl .hdr,.xl .ftr,.xl .fn{font-size:18px}
.xl .pill{font-size:21px;min-height:48px;max-width:none;width:100%;justify-content:space-between}
.xl .pill.clear{width:auto;justify-content:flex-start;gap:8px}
.edge{position:absolute;left:0;right:0;bottom:0;height:130px;background:linear-gradient(to bottom,transparent,var(--bg) 40%);z-index:3;pointer-events:none}
`;

const chevDown = (s = 12) =>
	`<svg width="${s}" height="${s}" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path></svg>`;
const chevRight = `<svg class="chev" width="9" height="15" viewBox="0 0 9 15" aria-hidden="true"><path d="M1.5 1.5 7.5 7.5l-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path></svg>`;
const xIcon = `<svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 2.5l7 7m0-7-7 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"></path></svg>`;
const check = `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5 6.5 12 13 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path></svg>`;
const flag = (c = "currentColor") =>
	`<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 14V2l7 3-7 3" fill="none" stroke="${c}" stroke-width="1.8" stroke-linejoin="round"></path></svg>`;
const arrow = (dir) => {
	const d = {
		left: "M10 3 5 8l5 5",
		right: "M6 3l5 5-5 5",
		up: "M3 10l5-5 5 5",
		down: "M3 6l5 5 5-5",
	}[dir];
	return `<svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path></svg>`;
};

const tabbar = `<div class="edge"></div><div class="tabbar" aria-hidden="true">
<div class="tab"><svg width="22" height="22" viewBox="0 0 24 24"><path d="M6 21V4m0 0h10l-2 4 2 4H6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"></path></svg>Home</div>
<div class="tab"><svg width="22" height="22" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"></rect><path d="M8 9h8M8 13h8M8 17h5" stroke="currentColor" stroke-width="1.8"></path></svg>Rondes</div>
<div class="tab on"><svg width="22" height="22" viewBox="0 0 24 24"><path d="M4 4v16h16M7 15l4-5 3 3 5-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path></svg>Statistieken</div>
<div class="tab"><svg width="22" height="22" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"></circle><circle cx="12" cy="10" r="3" fill="none" stroke="currentColor" stroke-width="1.8"></circle><path d="M6.5 18c1.5-2 3.3-3 5.5-3s4 1 5.5 3" fill="none" stroke="currentColor" stroke-width="1.8"></path></svg>Profiel</div>
</div>`;

const phone = (th, w, h, inner, extra = "") =>
	`<div class="phone th-${th}" style="width:${w}px;height:${h}px">${inner}${extra}</div>`;
const col = (cap, ph) => `<div class="col"><div class="cap">${cap}</div>${ph}</div>`;

// ---- data ----
const LAST20 = {
	window: "Laatste 20 rondes",
	rounds: "20",
	rows: [
		["Score (18 holes)", "19 rondes · 342 holes", "89,4"],
		["T.o.v. par (18 holes)", "19 rondes · 342 holes", "+17,4"],
		["Putts per 18", "17 rondes · 306 holes", "33,1"],
		["Fairways geraakt", "98 van 214 · Gemist: 58% links · 42% rechts", "46%"],
		["Greens in regulation", "92 van 306", "30%"],
	],
	scr: ["47 van 214 gemiste greens", "22%"],
	sand: ["7 van 31 holes met Bunker aan", "23%"],
	gm: { n: 58, none: 156, short: 41, long: 16, left: 22, right: 21, top: "short" },
};
const FILTERED = {
	window: "Dit jaar · Golfclub De Pan",
	rounds: "6",
	rows: [
		["Score (18 holes)", "6 rondes · 108 holes", "88,2"],
		["T.o.v. par (18 holes)", "6 rondes · 108 holes", "+16,2"],
		["Putts per 18", "6 rondes · 108 holes", "32,7"],
		["Fairways geraakt", "41 van 84 · Gemist: 53% links · 47% rechts", "49%"],
		["Greens in regulation", "34 van 108", "31%"],
	],
	scr: ["17 van 74 gemiste greens", "23%"],
	sand: ["2 van 9 holes met Bunker aan", "22%"],
	gm: { n: 31, none: 43, short: 45, long: 13, left: 23, right: 19, top: "short" },
};
const SPARSE = {
	window: "Alle rondes · Hilversumsche",
	rounds: "1",
	rows: [
		["Score (18 holes)", "1 ronde · 18 holes", "94"],
		["T.o.v. par (18 holes)", "1 ronde · 18 holes", "+23"],
		["Putts per 18", "1 ronde · 18 holes", "35"],
		["Fairways geraakt", "4 van 14 · Gemist: 70% links · 30% rechts", "29%"],
		["Greens in regulation", "3 van 18", "17%"],
	],
	scr: ["2 van 15 gemiste greens", "13%"],
	sand: null,
	gm: null,
};

const DIR = { short: "Kort", long: "Lang", left: "Links", right: "Rechts" };

const row = (title, sec, v, isNew = false) =>
	`<div class="row"><div class="rt"><span>${title}${isNew ? '<span class="new">nieuw</span>' : ""}</span>${sec ? `<span class="sec">${sec}</span>` : ""}</div>${v ? `<span class="v">${v}</span>` : ""}</div>`;

const averages = (d, { tag = true, gmRow = false } = {}) => {
	const rows = [row("Rondes", "", d.rounds), ...d.rows.map((r) => row(...r))];
	if (gmRow) {
		rows.push(
			d.gm
				? row(
						"Green gemist",
						`${d.gm.short}% kort · ${d.gm.long}% lang · ${d.gm.left}% links · ${d.gm.right}% rechts · uit ${d.gm.n} met richting`,
						"",
						tag,
					)
				: row("Green gemist", "Kies na een gemiste green een richting op de scorekaart", "", tag),
		);
	}
	rows.push(
		row("Scrambling", d.scr ? `${d.scr[0]} · par of beter` : "Vul je putts in om dit te zien", d.scr?.[1] ?? "", tag),
	);
	rows.push(
		row(
			"Sand saves",
			d.sand ? `${d.sand[0]} · par of beter` : "Zet Bunker aan op de scorekaart om dit te zien",
			d.sand?.[1] ?? "",
			tag,
		),
	);
	return `<section><h2 class="hdr">Gemiddelden · ${d.window}</h2><div class="list">${rows.join("")}</div></section>`;
};

const greenMiss = (d) => {
	if (!d.gm)
		return `<section><h2 class="hdr">Green gemist</h2><div class="card gm"><span class="gmh">Nog geen richting</span><span class="fn">Mis je een green, kies dan op de scorekaart kort, lang, links of rechts. Uit 15 gemiste greens in deze rondes heeft er nog geen een richting.</span></div></section>`;
	const g = d.gm;
	const cv = (k, cls) =>
		`<div class="cv ${g.top === k ? "top" : ""}" style="${cls}"><b>${g[k]}%</b><span>${DIR[k]}</span></div>`;
	return `<section><h2 class="hdr">Green gemist</h2><div class="card gm" role="img" aria-label="Green gemist, uit ${g.n} gemiste greens met richting: kort ${g.short} procent, lang ${g.long} procent, links ${g.left} procent, rechts ${g.right} procent.">
<span class="gmh">Je mist de green het vaakst ${DIR[g.top].toLowerCase()}</span>
<div class="cross" aria-hidden="true">
<div></div>${cv("long", "")}<div></div>
${cv("left", "")}<div class="disc">${flag()}<span>Green</span></div>${cv("right", "")}
<div></div>${cv("short", "")}<div></div>
</div>
<span class="fn">Uit ${g.n} gemiste greens met een richting. ${g.none} zonder richting tellen hier niet mee.</span>
</div></section>`;
};

const perPar = `<section><h2 class="hdr">Per par</h2><div class="card" style="padding:10px 16px 12px">
${[
	["Par 3", "68 holes", 0.72, "+0,7", "3,72"],
	["Par 4", "204 holes", 1.02, "+1,0", "5,02"],
	["Par 5", "70 holes", 0.81, "+0,8", "5,81"],
]
	.map(
		([n, h, d, v, a]) =>
			`<div class="prow"><div><div class="pn">${n}</div><div class="sec">${h}</div></div><div class="ptrk"><div class="pbar" style="left:50%;width:${(d / 2) * 50}%;background:var(--bogey);border-radius:0 6px 6px 0"></div><div class="pmid"></div></div><div><div class="pnum">${v}</div><div class="sec" style="text-align:right">${a}</div></div></div>`,
	)
	.join("")}
</div></section>`;

const leakCard = `<button class="card leak" type="button" aria-label="Je grootste lek: drie-putts. Open details.">
<div style="display:flex;align-items:center;justify-content:space-between"><span class="lbl">Je grootste lek</span>${chevRight}</div>
<div style="font-size:22px;font-weight:800;letter-spacing:-.3px">Drie-putts</div>
<div class="cmp"><span>Laatste 20 rondes</span><div class="trk"><span style="width:80%;background:var(--danger)"></span></div><span class="num">2,4</span></div>
<div class="cmp"><span>Je 5 beste rondes</span><div class="trk"><span style="width:27%;background:var(--accentFill)"></span></div><span class="num">0,8</span></div>
<div class="fn">Per ronde van 18 holes.</div>
<div style="font-size:15px;font-weight:600;color:var(--danger)">Kost je zo'n 1,6 slag per ronde</div>
</button>`;

const handicapMini = `<div class="card" style="display:flex;flex-direction:column;gap:4px"><div class="lbl">Indicatieve handicap</div><div class="big">14,2</div><div class="fn">Uit je laatste 20 rondes. Geen officiële handicap.</div><div class="sk" style="height:132px;margin-top:10px;background:var(--surface2);opacity:.55;display:flex;align-items:center;justify-content:center;font-size:12px;color:var(--muted)">verloop (APP-1287, ongewijzigd)</div></div>`;

const filters = ({ period = "Laatste 20 rondes", course = "Alle banen", changed = false, open = "" } = {}) => {
	const pOn = period !== "Laatste 20 rondes";
	const cOn = course !== "Alle banen";
	return `<div class="filters" role="group" aria-label="Filters voor de statistieken hieronder">
<div class="pills">
<button class="pill ${pOn ? "on" : ""}" type="button" aria-haspopup="menu" aria-expanded="${open === "p"}" aria-label="Periode: ${period}"><span>${period}</span>${chevDown()}</button>
<button class="pill ${cOn ? "on" : ""}" type="button" aria-haspopup="menu" aria-expanded="${open === "c"}" aria-label="Baan: ${course}"><span>${course}</span>${chevDown()}</button>
${changed ? `<button class="pill clear" type="button" aria-label="Filters wissen">${xIcon}<span>Wissen</span></button>` : ""}
</div>
${changed ? `<span class="fn" style="padding:0 4px">Je handicap en grootste lek blijven over je laatste 20 rondes.</span>` : ""}
</div>`;
};

// Stats screen, scrolled so the filters sit near the top.
const statsScrolled = (d, opts = {}) => {
	const f = filters(opts);
	return `<div class="navsm">Statistieken</div><div class="scr" style="padding-top:${opts.top ?? 0}px;gap:20px">${opts.lead ?? ""}${f}${opts.body ?? averages(d) + greenMiss(d)}</div>${tabbar}`;
};

// ---- artboards ----
const boards = {};

const wrap = (title, w, h, body) => `<!doctype html>
<html lang="nl">
<head>
<meta charset="utf-8">
<title>${title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<style>${CSS}</style>
</helmet>
<div class="board" style="width:${w}px;height:${h}px">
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

// 1. Stats, default filters, light + dark.
boards["SF-Stats"] = {
	w: 892,
	h: 940,
	title: "APP-1331 A (aanbevolen) · filters boven Gemiddelden, nieuwe rijen, Green gemist",
	body:
		col(
			"Licht · verder gescrold: de filters staan onder het lek, alles eronder volgt ze",
			phone(
				"light",
				390,
				844,
				statsScrolled(LAST20, {
					top: 110,
					lead: `<div style="margin-top:-150px">${leakCard}</div>`,
					body: averages(LAST20),
				}),
			),
		) +
		col(
			"Donker · nog verder: Green gemist als eigen blok, dan Per par",
			phone(
				"dark",
				390,
				844,
				`<div class="navsm">Statistieken</div><div class="scr" style="padding-top:0;gap:20px"><div style="margin-top:-300px">${averages(LAST20)}</div>${greenMiss(LAST20)}${perPar}</div>${tabbar}`,
			),
		),
};

// 2. Menus.
const menu = (items, top, left) =>
	`<div class="dim"></div><div class="menu" role="menu" style="top:${top}px;left:${left}px">${items
		.map((it) =>
			it === "gap"
				? '<div class="mgap"></div>'
				: `<div class="mi" role="menuitemradio" aria-checked="${!!it.on}"><span class="ck">${it.on ? check : ""}</span><span class="mt"><span>${it.t}</span>${it.s ? `<small>${it.s}</small>` : ""}</span></div>`,
		)
		.join("")}</div>`;
const menuBase = (d, opts) =>
	`<div class="navsm">Statistieken</div><div class="scr" style="padding-top:110px;gap:20px">${filters(opts)}${averages(d)}</div>${tabbar}`;
boards["SF-Menus"] = {
	w: 892,
	h: 940,
	title: "APP-1331 Filtermenu's · periode en baan (iOS pull-down)",
	body:
		col(
			"Licht · Periode open; vinkje bij de huidige keuze",
			phone(
				"light",
				390,
				844,
				menuBase(LAST20, { open: "p" }),
				menu(
					[
						{ t: "Laatste 20 rondes", on: true },
						{ t: "Dit jaar", s: "6 rondes" },
						{ t: "Afgelopen 12 maanden", s: "23 rondes" },
						{ t: "Alle rondes", s: "41 rondes" },
					],
					160,
					20,
				),
			),
		) +
		col(
			"Donker · Baan open; banen waar je speelde, meest gespeeld eerst",
			phone(
				"dark",
				390,
				844,
				menuBase(LAST20, { open: "c" }),
				menu(
					[
						{ t: "Alle banen", on: true },
						"gap",
						{ t: "Golfclub De Pan", s: "14 rondes" },
						{ t: "Golfbaan Spaarnwoude", s: "9 rondes" },
						{ t: "Koninklijke Haagsche Golf & Country Club", s: "6 rondes" },
						{ t: "Golfclub Almeerderhout", s: "5 rondes" },
						{ t: "Hilversumsche Golf Club", s: "1 ronde" },
					],
					160,
					108,
				),
			),
		),
};

// 3. States.
const noRounds = `<section><div class="card empty"><b>Geen rondes in deze selectie</b><span class="fn" style="font-size:15px">Je speelde dit jaar nog niet op Hilversumsche Golf Club. Kies een andere periode of baan.</span><button class="btn" type="button">Filters wissen</button></div></section>`;
boards["SF-States"] = {
	w: 1350,
	h: 940,
	title: "APP-1331 Staten · filters aangepast, geen rondes, weinig gegevens",
	body:
		col(
			"Licht · Dit jaar + Golfclub De Pan: pillen gekleurd, Wissen, uitleg eronder",
			phone(
				"light",
				390,
				844,
				statsScrolled(FILTERED, {
					top: 110,
					period: "Dit jaar",
					course: "Golfclub De Pan",
					changed: true,
					body: averages(FILTERED),
				}),
			),
		) +
		col(
			"Licht · een filter zonder rondes: één kaart, de rest verborgen",
			phone(
				"light",
				390,
				844,
				statsScrolled(null, {
					top: 110,
					period: "Dit jaar",
					course: "Hilversumsche Golf Club",
					changed: true,
					body: noRounds,
				}),
			),
		) +
		col(
			"Donker · 1 ronde op één baan: waarden met aantallen, lege rijen met een hint",
			phone(
				"dark",
				390,
				844,
				statsScrolled(SPARSE, {
					top: 110,
					period: "Alle rondes",
					course: "Hilversumsche Golf Club",
					changed: true,
					body: averages(SPARSE) + greenMiss(SPARSE),
				}),
			),
		),
};

// 4. Score sheet with the green miss row.
const scoreSheet = ({ par, hole, meta, score, quick, tee, putts, bunker, pen, miss, badge, picker = "bands", guests = 3 }) => {
	const fair =
		par > 3
			? `<div class="grp"><span class="lab">AFSLAG</span><div class="fw" role="radiogroup" aria-label="Afslag">
<button type="button" role="radio" aria-checked="${tee === "left"}" class="l miss ${tee === "left" ? "on" : ""}">${arrow("left")} Links</button>
<button type="button" role="radio" aria-checked="${tee === "fw"}" class="fm ${tee === "fw" ? "on" : ""}">${flag()} Fairway</button>
<button type="button" role="radio" aria-checked="${tee === "right"}" class="r miss ${tee === "right" ? "on" : ""}">Rechts ${arrow("right")}</button></div></div>`
			: "";
	const b = (k, a) =>
		`<button type="button" role="radio" aria-checked="${miss === k}" class="${k === "left" ? "l " : k === "right" ? "r " : ""}miss ${miss === k ? "on" : ""}">${k === "right" ? `${DIR[k]} ${arrow(a)}` : `${arrow(a)} ${DIR[k]}`}</button>`;
	let green = "";
	if (miss !== undefined && picker === "bands")
		green = `<div class="grp"><span class="lab">GREEN GEMIST</span><div class="fw" role="radiogroup" aria-label="Green gemist, richting">${b("left", "left")}${b("short", "down")}${b("long", "up")}${b("right", "right")}</div></div>`;
	if (miss !== undefined && picker === "plus")
		green = `<div class="grp"><span class="lab">GREEN GEMIST</span><div class="plus" role="radiogroup" aria-label="Green gemist, richting">
<span></span><button type="button" role="radio" aria-checked="${miss === "long"}" class="${miss === "long" ? "on" : ""}">${arrow("up")} Lang</button><span></span>
<button type="button" role="radio" aria-checked="${miss === "left"}" class="${miss === "left" ? "on" : ""}">${arrow("left")} Links</button><span class="g">${flag()}</span><button type="button" role="radio" aria-checked="${miss === "right"}" class="${miss === "right" ? "on" : ""}">Rechts ${arrow("right")}</button>
<span></span><button type="button" role="radio" aria-checked="${miss === "short"}" class="${miss === "short" ? "on" : ""}">${arrow("down")} Kort</button><span></span></div></div>`;
	const flightRows = [
		["P", "Piet", "+1 slag · netto 4", 1],
		["J", "Jan", "+1 slag · netto 5", 2],
		["A", "Anna", "+1 slag", -1],
	]
		.slice(0, guests)
		.map(
			([i, n, s, on]) =>
				`<div class="fr"><span class="av">${i}</span><span class="fn2">${n}<small>${s}</small></span><div class="fp" role="radiogroup" aria-label="Slagen ${n}">${[par - 1, par, par + 1, par + 2]
					.map((x, k) => `<button type="button" role="radio" aria-checked="${k === on}" class="${k === on ? "on" : ""}">${x}</button>`)
					.join("")}<button type="button" aria-label="Andere score of opgeraapt">⋯</button></div></div>`,
		)
		.join("");
	return `<div class="sheet" style="top:54px">
<div class="hole"><button class="sh-a" type="button">Annuleren</button><span class="ht"><b>Hole ${hole}</b><span>${meta}</span></span><button class="sh-a sh-s" type="button">Opslaan</button></div>
<div class="body">
<section class="me" aria-label="Jouw hole">
<div class="mehead"><span class="av">E</span><span style="font-weight:700;font-size:17px">Eric</span><span class="badge">${badge}</span></div>
<div class="hero"><button class="rb" type="button" aria-label="Eén slag minder">−</button><span class="bignum">${score}</span><button class="rb" type="button" aria-label="Eén slag meer">+</button></div>
<div class="qp" role="radiogroup" aria-label="Snelkeuze slagen">${quick.map((q) => `<button type="button" role="radio" aria-checked="${q === score}" class="${q === score ? "on" : ""}">${q}</button>`).join("")}</div>
${fair}
<div class="tiles3">
<div class="st"><span class="lab">PUTTS</span><div class="ctl"><button type="button" aria-label="Minder putts">−</button><b>${putts}</b><button type="button" aria-label="Meer putts">+</button></div></div>
<div class="st"><span class="lab">BUNKER</span><button type="button" aria-pressed="${bunker}" class="tog ${bunker ? "on" : ""}">${bunker ? "✓ Ja" : "× Nee"}</button></div>
<div class="st"><span class="lab">STRAF</span><div class="ctl"><button type="button" aria-label="Minder strafslagen">−</button><b>${pen}</b><button type="button" aria-label="Meer strafslagen">+</button></div></div>
</div>
${green}
</section>
<span class="lab" style="padding:0 4px">FLIGHT</span>
<div class="flight">${flightRows}</div>
</div></div>`;
};
const sheetPhone = (th, o, w = 390, h = 844) =>
	phone(th, w, h, `<div style="position:absolute;inset:0;background:#2b3a31"></div>${scoreSheet(o)}`);

boards["SF-Score"] = {
	w: 1350,
	h: 940,
	title: "APP-1331 A (aanbevolen) · scorekaart: Green gemist als één rij onder Putts",
	body:
		col(
			"Licht · par 4, 5 slagen, 2 putts → green gemist: de rij verschijnt; Kort gekozen",
			sheetPhone("light", {
				par: 4,
				hole: 7,
				meta: "Par 4 · HCP 3 · 352 m",
				score: 5,
				quick: [3, 4, 5, 6, 7],
				tee: "fw",
				putts: 2,
				bunker: false,
				pen: 0,
				miss: "short",
				badge: "Bogey · +1",
			}),
		) +
		col(
			"Donker · par 3 in de bunker, par gered (telt als sand save); Rechts gekozen",
			sheetPhone("dark", {
				par: 3,
				hole: 12,
				meta: "Par 3 · HCP 14 · 148 m",
				score: 3,
				quick: [2, 3, 4, 5, 6],
				tee: null,
				putts: 1,
				bunker: true,
				pen: 0,
				miss: "right",
				badge: "Par",
			}),
		) +
		col(
			"Licht · green geraakt (4 slagen, 2 putts) of nog geen putts: geen rij",
			sheetPhone("light", {
				par: 4,
				hole: 8,
				meta: "Par 4 · HCP 9 · 331 m",
				score: 4,
				quick: [3, 4, 5, 6, 7],
				tee: "left",
				putts: 2,
				bunker: false,
				pen: 0,
				miss: undefined,
				badge: "Par",
			}),
		),
};

// 5. Alternatives B.
boards["SF-AltB"] = {
	w: 1350,
	h: 940,
	title: "APP-1331 B-varianten · filters bovenaan, plus-kiezer, Green gemist als rij",
	body:
		col(
			"B1 · filters direct onder de titel; handicap en lek negeren ze (uitleg in de kaart)",
			phone(
				"light",
				390,
				844,
				`<div class="scr"><h1 class="lt">Statistieken</h1>${filters({ period: "Dit jaar", changed: false })}${handicapMini.replace("Geen officiële handicap.", "Geen officiële handicap. Volgt de filters niet.")}${leakCard}</div>${tabbar}`,
			),
		) +
		col(
			"B2 · scorekaart: plus-kiezer met de green in het midden (zoals de studie van 17 nov)",
			sheetPhone("light", {
				par: 4,
				hole: 7,
				meta: "Par 4 · HCP 3 · 352 m",
				score: 5,
				quick: [3, 4, 5, 6, 7],
				tee: "fw",
				putts: 2,
				bunker: false,
				pen: 0,
				miss: "short",
				badge: "Bogey · +1",
				picker: "plus",
				guests: 2,
			}),
		) +
		col(
			"B3 · Green gemist als rij in Gemiddelden, zoals Fairways geraakt",
			phone(
				"dark",
				390,
				844,
				`<div class="navsm">Statistieken</div><div class="scr" style="padding-top:110px;gap:20px">${filters()}${averages(LAST20, { gmRow: true })}</div>${tabbar}`,
			),
		),
};

// 6. Sizes: iPhone SE and Pro Max.
boards["SF-Sizes"] = {
	w: 1415,
	h: 1060,
	title: "APP-1331 Kleine en grote telefoon · iPhone SE en Pro Max",
	body:
		col(
			"iPhone SE · Stats: filters en het begin van Gemiddelden",
			phone("light", 375, 667, `<div class="navsm" style="height:76px;padding-top:34px">Statistieken</div><div class="scr" style="padding:90px 16px 0;gap:18px">${filters({ period: "Afgelopen 12 maanden", course: "Koninklijke Haagsche Golf & Country Club", changed: true })}${averages(LAST20)}</div>${tabbar}`),
		) +
		col(
			"iPhone SE · scorekaart: de flight scrolt onder de rij",
			phone("dark", 375, 667, `<div style="position:absolute;inset:0;background:#2b3a31"></div>${scoreSheet({ par: 4, hole: 7, meta: "Par 4 · HCP 3 · 352 m", score: 6, quick: [3, 4, 5, 6, 7], tee: "right", putts: 2, bunker: true, pen: 0, miss: "left", badge: "Dubbel bogey · +2" }).replace('style="top:54px"', 'style="top:20px"')}`),
		) +
		col(
			"Pro Max · Gemiddelden en Green gemist",
			phone("light", 440, 956, `<div class="navsm">Statistieken</div><div class="scr" style="padding-top:110px;gap:20px">${filters()}${averages(LAST20)}${greenMiss(LAST20)}</div>${tabbar}`),
		),
};

// 7. Large text and loading.
const loading = `<div class="navsm">Statistieken</div><div class="scr" style="padding-top:110px;gap:20px">${filters({ period: "Alle rondes", changed: true })}<div><div class="sk" style="width:180px;height:14px;margin:0 16px 10px"></div><div class="card" style="display:flex;flex-direction:column;gap:18px">${[1, 2, 3, 4, 5, 6]
	.map(() => `<div style="display:flex;justify-content:space-between"><div class="sk" style="width:150px;height:16px"></div><div class="sk" style="width:44px;height:16px"></div></div>`)
	.join("")}</div></div></div>${tabbar}`;
boards["SF-Large"] = {
	w: 1350,
	h: 940,
	title: "APP-1331 Grote tekst (xxxL) en laden na een filterwissel",
	body:
		col(
			"Licht · grootste tekst: pillen elk op een eigen regel, waarde onder de titel",
			phone(
				"light",
				390,
				844,
				`<div class="navsm">Statistieken</div><div class="scr xl" style="padding-top:110px;gap:20px">${filters({ period: "Laatste 20 rondes", course: "Koninklijke Haagsche Golf & Country Club", changed: true })}<section><h2 class="hdr">Gemiddelden · Laatste 20 rondes · Koninklijke Haagsche Golf & Country Club</h2><div class="list">${row("Greens in regulation", "92 van 306", "30%")}${row("Scrambling", "47 van 214 gemiste greens · par of beter", "22%")}${row("Sand saves", "7 van 31 holes met Bunker aan · par of beter", "23%")}</div></section></div>${tabbar}`,
			),
		) +
		col(
			"Donker · grootste tekst: Green gemist zet de vier richtingen onder elkaar",
			phone(
				"dark",
				390,
				844,
				`<div class="navsm">Statistieken</div><div class="scr xl" style="padding-top:110px;gap:20px"><section><h2 class="hdr">Green gemist</h2><div class="card gm"><span class="gmh" style="font-size:23px">Je mist de green het vaakst kort</span><div class="list" style="background:none;border-radius:0">${["short", "left", "right", "long"].map((k) => row(DIR[k], "", `${LAST20.gm[k]}%`)).join("")}</div><span class="fn">Uit 58 gemiste greens met een richting. 156 zonder richting tellen hier niet mee.</span></div></section></div>${tabbar}`,
			),
		) +
		col(
			"Licht · laden na een filterwissel: pillen blijven, de rest is een skelet",
			phone("light", 390, 844, loading),
		),
};

for (const [name, b] of Object.entries(boards)) {
	writeFileSync(join(out, "project", `${name}.dc.html`), wrap(b.title, b.w, b.h, b.body));
}
writeFileSync(
	join(out, "boards.json"),
	JSON.stringify(Object.fromEntries(Object.entries(boards).map(([k, b]) => [k, { w: b.w, h: b.h, title: b.title }])), null, 1),
);
console.log(Object.keys(boards).join("\n"));
