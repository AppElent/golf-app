// Writes the APP-1287 artboards (.dc.html) from one data set. Run: node designs/stats/trend_round1/gen.mjs
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const out = dirname(fileURLToPath(import.meta.url));

/* ---------- WHS, as in packages/core/src/handicap.ts ---------- */
const SMALL = { 3: [1, -2], 4: [1, -1], 5: [1, 0], 6: [2, -1], 7: [2, 0], 8: [2, 0], 9: [3, 0], 10: [3, 0], 11: [3, 0], 12: [4, 0], 13: [4, 0], 14: [4, 0], 15: [5, 0], 16: [5, 0], 17: [6, 0], 18: [6, 0], 19: [7, 0] };
const rule = (n) => (n >= 20 ? [8, 0] : SMALL[n]);
const index = (ds) => {
	if (ds.length < 3) return null;
	const r = ds.slice(-20);
	const [c, a] = rule(r.length);
	const best = [...r].sort((x, y) => x - y).slice(0, c);
	return Math.round((best.reduce((t, d) => t + d, 0) / c + a) * 10) / 10;
};
const nl = (v, d = 1) => v.toFixed(d).replace(".", ",");
const signed = (v) => (Math.abs(v) < 0.05 ? "0,0" : `${v > 0 ? "+" : "−"}${nl(Math.abs(v))}`);

/* ---------- data: 25 rounds, oldest first ---------- */
const D25 = [21.4, 19.2, 23.6, 18.7, 20.9, 17.4, 22.3, 16.2, 19.8, 15.3, 21.1, 17.9, 14.6, 20.4, 16.8, 13.9, 18.6, 15.1, 22.8, 12.7, 17.3, 14.9, 11.3, 19.5, 15.6];
const COURSES = ["Golfclub De Pan", "Spaarnwoude", "Golfclub De Pan", "De Hoge Kleij", "Golfclub De Pan", "Spaarnwoude", "Golfbaan Kralingen"];
const DATES = ["6 dec", "29 nov", "22 nov", "15 nov", "8 nov", "1 nov", "25 okt", "18 okt", "11 okt", "4 okt"];
const D8 = [24.6, 21.8, 26.1, 20.3, 23.7, 19.4, 22.9, 20.9];
const D3 = [24.6, 21.8, 26.1];

/* ---------- shared css ---------- */
const CSS = `body{margin:0;background:#e4e7e1;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",Roboto,system-ui,sans-serif}
.th-light{--bg:#f3f4ef;--surface:#ffffff;--surface2:#e7ebe3;--accent:#1a7348;--accentFill:#1a7348;--onAccent:#ffffff;--accentDim:rgba(26,115,72,.10);--accentInk:#1c6b45;--text:#16241c;--muted:#506157;--faint:#606b57;--sep:rgba(60,62,50,.12);--borderStrong:rgba(26,32,21,.25);--danger:#b42332;--other:#8b958c;--albatross:#b0308f;--eagle:#c07000;--birdie:#c8372b;--par:#1a7348;--bogey:#2b6cc4;--double:#4b48b8}
.th-dark{--bg:#08130d;--surface:#11201a;--surface2:#1a2c23;--accent:#3fbf7a;--accentFill:#3fbf7a;--onAccent:#06110b;--accentDim:rgba(63,191,122,.14);--accentInk:#7fe0a6;--text:#f1f5f0;--muted:#9aaa9f;--faint:#919789;--sep:rgba(255,255,255,.14);--borderStrong:rgba(255,255,255,.18);--danger:#ff6b6b;--other:#6d7b72;--albatross:#f27bd6;--eagle:#ff9f0a;--birdie:#ff6f5e;--par:#3fbf7a;--bogey:#5aaeff;--double:#8e8cff}
.board{display:flex;flex-direction:column;gap:48px;padding:32px;box-sizing:border-box}
.r{display:flex;gap:48px;align-items:flex-start}
.col{display:flex;flex-direction:column;gap:12px}
.cap{font-size:14px;font-weight:600;color:#36423b;min-height:18px}
.phone{border-radius:48px;overflow:hidden;position:relative;background:var(--bg);color:var(--text);border:1px solid rgba(0,0,0,.18);box-sizing:border-box}
.scr{position:absolute;inset:0;padding:60px 20px 0;display:flex;flex-direction:column;gap:24px;overflow:hidden}
.lt{font-size:34px;font-weight:700;letter-spacing:-.4px;margin:0 0 -10px}
.card{background:var(--surface);border-radius:24px;padding:16px;box-sizing:border-box}
.list{background:var(--surface);border-radius:24px;overflow:hidden}
.row{display:flex;align-items:center;min-height:56px;padding:4px 16px;gap:12px;font-size:17px;font-weight:600;border-top:1px solid var(--sep);box-sizing:border-box}
.row:first-child{border-top:0}
.row .v{margin-left:auto;color:var(--muted);font-weight:400;font-variant-numeric:tabular-nums}
.sec{display:block;font-size:13px;font-weight:400;color:var(--muted)}
.hdr{font-size:15px;color:var(--muted);padding:0 16px 8px;font-weight:600;margin:0}
.lbl{font-size:13px;font-weight:600;color:var(--muted)}
.fn{font-size:13px;color:var(--muted);line-height:1.35}
.big{font-size:52px;font-weight:600;letter-spacing:-1.5px;line-height:1.05}
.hero{display:flex;flex-direction:column;gap:14px;padding-bottom:4px}
.herotop{display:flex;align-items:flex-end;justify-content:space-between;gap:12px}
.legend{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12px;font-weight:500;color:var(--muted)}
.lg{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.pick{display:flex;align-items:center;gap:12px;width:100%;min-height:60px;padding:8px 0;border:0;border-top:1px solid var(--sep);background:none;color:var(--text);font:inherit;text-align:left;cursor:pointer}
.pt{flex:1;min-width:0;font-size:15px;font-weight:600;display:flex;flex-direction:column;gap:2px}
.pv{font-size:17px;font-weight:600;font-variant-numeric:tabular-nums}
.chev{color:var(--faint);flex:none}
.leak{display:flex;flex-direction:column;gap:8px;width:100%;border:0;text-align:left;color:var(--text);font:inherit;cursor:pointer}
.lhead{display:flex;align-items:center;justify-content:space-between}
.cmp{display:grid;grid-template-columns:128px minmax(0,1fr) 34px;align-items:center;gap:10px;font-size:15px}
.trk{height:10px;border-radius:5px;background:var(--surface2);overflow:hidden}
.trk span{display:block;height:10px;border-radius:5px}
.num{text-align:right;font-variant-numeric:tabular-nums;font-weight:600}
.prow{display:grid;grid-template-columns:70px minmax(0,1fr) 48px;align-items:center;gap:12px;min-height:52px}
.pn{font-size:17px;font-weight:600}
.pnum{text-align:right;font-variant-numeric:tabular-nums;font-size:17px;font-weight:600}
.ptrk{position:relative;height:12px;border-radius:6px;background:var(--surface2)}
.pmid{position:absolute;left:50%;top:-5px;bottom:-5px;width:2px;margin-left:-1px;background:var(--muted);border-radius:1px}
.pbar{position:absolute;top:0;bottom:0}
.pscale{display:grid;grid-template-columns:70px minmax(0,1fr) 48px;gap:12px;font-size:12px;font-weight:500;color:var(--muted);font-variant-numeric:tabular-nums}
.pscale div{display:flex;justify-content:space-between}
.drow{display:grid;grid-template-columns:132px minmax(0,1fr) 40px;align-items:center;gap:8px;font-size:15px;min-height:22px}
.sk{background:var(--surface2);border-radius:7px}
.tabbar{position:absolute;left:16px;right:16px;bottom:24px;height:62px;border-radius:31px;background:var(--surface);display:grid;grid-template-columns:repeat(4,minmax(0,1fr));align-items:center;border:1px solid var(--sep)}
.tab{display:flex;flex-direction:column;align-items:center;gap:3px;font-size:10px;font-weight:600;color:var(--muted)}
.tab.on{color:var(--accentInk)}
.note{border:1px dashed rgba(26,32,21,.35);border-radius:16px;padding:12px 14px;font-size:13px;color:#36423b;line-height:1.4;background:rgba(255,255,255,.5);box-sizing:border-box}`;

const CHEV = `<svg class="chev" width="9" height="15" viewBox="0 0 9 15" aria-hidden="true"><path d="M1.5 1.5 7.5 7.5l-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path></svg>`;
const TABS = `<div class="tabbar" role="tablist">
<div class="tab"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V4m0 0h10l-2 4 2 4H6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"></path></svg>Home</div>
<div class="tab"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"></rect><path d="M8 9h8M8 13h8M8 17h5" stroke="currentColor" stroke-width="1.8"></path></svg>Rondes</div>
<div class="tab on"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4v16h16M7 15l4-5 3 3 5-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path></svg>Statistieken</div>
<div class="tab"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"></circle><circle cx="12" cy="10" r="3" fill="none" stroke="currentColor" stroke-width="1.8"></circle><path d="M6.5 18c1.5-2 3.3-3 5.5-3s4 1 5.5 3" fill="none" stroke="currentColor" stroke-width="1.8"></path></svg>Profiel</div>
</div>`;

/* ---------- the chart ---------- */
function series(all) {
	const ds = all.slice(-20);
	const off = all.length - ds.length;
	const line = ds.map((_, i) => index(all.slice(0, off + i + 1)));
	const count = all.length >= 3 ? rule(ds.length)[0] : 0;
	// Ties: the newest of equal differentials counts first.
	const order = ds.map((d, i) => [d, i]).sort((a, b) => a[0] - b[0] || b[1] - a[1]);
	const counts = new Set(order.slice(0, count).map(([, i]) => i));
	return { ds, line, count, counts, idx: index(all), best: Math.min(...ds) };
}
function chart(all, { w, h = 132, sel, fs = 12, invert = false }) {
	const s = series(all);
	const n = s.ds.length;
	const gutter = fs > 14 ? 34 : 26;
	const pw = w - gutter;
	const vals = [...s.ds, ...s.line.filter((v) => v !== null)];
	let lo = Math.floor(Math.min(...vals) / 5) * 5;
	let hi = Math.ceil(Math.max(...vals) / 5) * 5;
	if (hi - lo < 10) hi = lo + 10;
	const pad = 8;
	const y = (v) => { const t = (v - lo) / (hi - lo); return pad + (h - pad * 2) * (invert ? 1 - t : t); };
	const cw = pw / n;
	const x = (i) => cw * (i + 0.5);
	const ticks = [];
	for (let v = lo; v <= hi; v += 5) ticks.push(v);
	const f = (v) => +v.toFixed(1);
	let g = "";
	for (const t of ticks) g += `<line x1="0" x2="${pw}" y1="${f(y(t))}" y2="${f(y(t))}" stroke="var(--sep)" stroke-width="1"></line><text x="${w}" y="${f(y(t) + fs * 0.35)}" text-anchor="end" font-size="${fs}" font-weight="500" fill="var(--muted)">${t}</text>`;
	if (sel !== undefined) g += `<rect x="${f(x(sel) - Math.min(cw, 18) / 2)}" y="0" width="${f(Math.min(cw, 18))}" height="${h}" rx="6" fill="var(--accentDim)"></rect>`;
	const pts = s.line.map((v, i) => (v === null ? null : [x(i), y(v)])).filter(Boolean);
	const path = pts.length === 1 ? `M${f(pts[0][0] - 14)} ${f(pts[0][1])} h28` : pts.map((p, i) => `${i ? "L" : "M"}${f(p[0])} ${f(p[1])}`).join(" ");
	if (pts.length) g += `<path d="${path}" fill="none" stroke="var(--text)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path>`;
	s.ds.forEach((d, i) => {
		const on = s.counts.has(i);
		const r = i === sel ? 6 : 4.5;
		g += on ? `<circle cx="${f(x(i))}" cy="${f(y(d))}" r="${r}" fill="var(--accentFill)" stroke="var(--surface)" stroke-width="1.5"></circle>` : `<circle cx="${f(x(i))}" cy="${f(y(d))}" r="${r - 0.75}" fill="var(--surface)" stroke="var(--${i === sel ? "muted" : "other"})" stroke-width="2"></circle>`;
	});
	const label = `Indicatieve handicap ${nl(s.idx)}. Laatste ${n} rondes, ${s.count} ${s.count === 1 ? "telt" : "tellen"} mee, beste ${nl(s.best)}.`;
	return `<div role="img" aria-label="${label}">
<div style="display:flex;justify-content:space-between;font-size:${fs}px;font-weight:500;color:var(--muted);padding-bottom:4px"><span>Differential per ronde</span><span>${invert ? "↓" : "↑"} beter</span></div>
<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true" style="display:block">${g}</svg>
<div style="display:flex;justify-content:space-between;font-size:${fs}px;font-weight:500;color:var(--muted);padding:4px ${gutter}px 0 0"><span>${n} rondes geleden</span><span>Laatste ronde</span></div>
</div>`;
}
const legend = (all, fs = 12) => {
	const { count } = series(all);
	return `<div class="legend" aria-hidden="true" style="font-size:${fs}px">
<span class="lg"><svg width="10" height="10"><circle cx="5" cy="5" r="4.5" fill="var(--accentFill)"></circle></svg>${count === 1 ? "1 telt mee" : `${count} tellen mee`}</span>
<span class="lg"><svg width="10" height="10"><circle cx="5" cy="5" r="3.75" fill="none" stroke="var(--other)" stroke-width="2"></circle></svg>Telt niet mee</span>
<span class="lg"><svg width="16" height="4"><path d="M1 2h14" stroke="var(--text)" stroke-width="2" stroke-linecap="round"></path></svg>Handicap</span>
</div>`;
};
function pickRow(all, sel, big = false) {
	const s = series(all);
	const back = s.ds.length - 1 - sel;
	const course = big ? "Golfbaan Landgoed Nieuwkerk, lus A en B" : COURSES[back % COURSES.length];
	const date = DATES[back] ?? "27 sep";
	const on = s.counts.has(sel);
	return `<button class="pick" type="button" aria-label="${course}, ${date}, differential ${nl(s.ds[sel])}, telt ${on ? "" : "niet "}mee. Open ronde.">
<span class="pt" style="${big ? "font-size:21px" : ""}"><span>${course}</span><span class="sec" style="${big ? "font-size:17px" : ""}">${date} · telt ${on ? "" : "niet "}mee</span></span>
<span class="pv" style="${big ? "font-size:23px" : ""}">${nl(s.ds[sel])}</span>${CHEV}
</button>`;
}
const ADJ = { 3: "Met 3 rondes telt je beste ronde, met 2 slagen aftrek.", 4: "Met 4 rondes telt je beste ronde, met 1 slag aftrek.", 6: "Met 6 rondes tellen je 2 beste, met 1 slag aftrek." };
function heroA(all, { w, sel, h, invert }) {
	const s = series(all);
	const n = s.ds.length;
	return `<div class="card hero">
<div><div class="lbl">Indicatieve handicap</div><div class="big">${nl(s.idx)}</div><div class="fn">Uit je laatste ${n} rondes. Geen officiële handicap.${ADJ[n] ? ` ${ADJ[n]}` : ""}</div></div>
${chart(all, { w: w - 32, sel, h, invert })}
${legend(all)}
${pickRow(all, sel)}
</div>`;
}
function spark(all) {
	const t = all.map((_, i) => index(all.slice(0, i + 1))).filter((v) => v !== null);
	const lo = Math.min(...t), sp = Math.max(...t) - lo || 1;
	const p = t.map((v, i) => [4 + (i * 112) / (t.length - 1), 4 + (36 * (v - lo)) / sp]);
	const l = p.at(-1);
	return `<svg width="120" height="44" viewBox="0 0 120 44" aria-hidden="true" style="flex:none"><path d="${p.map((q, i) => `${i ? "L" : "M"}${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(" ")}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"></path><circle cx="${l[0]}" cy="${l[1].toFixed(1)}" r="3.5" fill="var(--accent)"></circle></svg>`;
}
const heroB = (all) => `<div class="card"><div class="herotop"><div><div class="lbl">Indicatieve handicap</div><div class="big">${nl(index(all))}</div><div class="fn">Uit je laatste 20 rondes. Geen officiële handicap.</div></div>${spark(all)}</div></div>`;
const sectionB = (all, { w, sel }) => `<div><h2 class="hdr">Handicapverloop</h2><div class="card hero">${chart(all, { w: w - 32, sel })}${legend(all)}${pickRow(all, sel)}</div></div>`;
const leak = (n) => `<button class="card leak" type="button" aria-label="Je grootste lek: drie-putts, in je laatste ${n} rondes 2,4 per ronde, in je 5 beste rondes 0,8. Kost je zo'n 1,6 slag per ronde. Open details.">
<div class="lhead"><span class="lbl">Je grootste lek</span>${CHEV}</div>
<div style="font-size:22px;font-weight:800;letter-spacing:-.3px">Drie-putts</div>
<div class="cmp"><span>Laatste ${n} rondes</span><div class="trk"><span style="width:80%;background:var(--danger)"></span></div><span class="num">2,4</span></div>
<div class="cmp"><span>Je 5 beste rondes</span><div class="trk"><span style="width:27%;background:var(--accentFill)"></span></div><span class="num">0,8</span></div>
<div class="fn">Per ronde van 18 holes.</div>
<div style="font-size:15px;font-weight:600;color:var(--danger)">Kost je zo'n 1,6 slag per ronde</div>
</button>`;
const LEAK = leak(20);
const averages = (rows) => `<div><h2 class="hdr">Gemiddelden · Laatste 20 rondes</h2><div class="list">${rows.map(([t, v, s]) => `<div class="row"><span>${t}${s ? `<span class="sec">${s}</span>` : ""}</span><span class="v">${v}</span></div>`).join("")}</div></div>`;
const AV20 = [["Rondes", "20"], ["Score (18 holes)", "88,4", "20 rondes · 360 holes"], ["T.o.v. par (18 holes)", "+16,4", "20 rondes · 360 holes"], ["Putts per 18", "34,6", "20 rondes · 360 holes"], ["Fairways geraakt", "46%", "129 van 280 · Gemist: 33% links · 67% rechts"], ["Greens in regulation", "24%", "86 van 360"]];

/* ---------- the per-par strip ---------- */
function strip(types, big = false) {
	const diffs = types.filter((t) => t.avg !== null).map((t) => Math.abs(t.avg - t.par));
	const max = Math.max(1, Math.ceil(Math.max(0, ...diffs)));
	const bar = (t) => {
		const d = Math.round((t.avg - t.par) * 10) / 10;
		const mid = `<span class="pmid"></span>`;
		if (d === 0) return `<div class="ptrk">${mid}<span style="position:absolute;left:50%;top:0;width:12px;height:12px;margin-left:-6px;border-radius:6px;background:var(--par)"></span></div>`;
		const pc = (Math.min(1, Math.abs(t.avg - t.par) / max) * 50).toFixed(1);
		return `<div class="ptrk"><span class="pbar" style="${d > 0 ? "left" : "right"}:50%;width:${pc}%;background:var(--${d > 0 ? "bogey" : "birdie"});border-radius:${d > 0 ? "0 6px 6px 0" : "6px 0 0 6px"}"></span>${mid}</div>`;
	};
	const said = types.map((t) => (t.avg === null ? `Par ${t.par} nog geen holes` : `Par ${t.par} gemiddeld ${nl(t.avg, 2)}, ${signed(t.avg - t.par)}`)).join(". ");
	const rows = types.map((t) => {
		const empty = t.avg === null;
		if (big) return `<div style="display:flex;flex-direction:column;gap:10px;padding:10px 0"><div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px"><span style="font-size:23px;font-weight:600">Par ${t.par}</span><span style="font-size:23px;font-weight:600;font-variant-numeric:tabular-nums">${empty ? "–" : signed(t.avg - t.par)}</span></div>${empty ? "" : bar(t)}<span style="font-size:17px;color:var(--muted)">${empty ? "Nog geen holes" : `Gemiddeld ${nl(t.avg, 2)} · ${t.holes} holes`}</span></div>`;
		return `<div class="prow"><span><span class="pn">Par ${t.par}</span><span class="sec">${empty ? "0 holes" : `${t.holes} holes`}</span></span>${empty ? `<span class="fn">Nog geen holes gespeeld</span>` : bar(t)}<span class="pnum" style="${empty ? "color:var(--muted);font-weight:400" : ""}">${empty ? "–" : signed(t.avg - t.par)}<span class="sec">${empty ? "" : nl(t.avg, 2)}</span></span></div>`;
	}).join("");
	const scale = big ? `<div style="display:flex;justify-content:space-between;font-size:17px;color:var(--muted)"><span>−${max}</span><span>Par</span><span>+${max}</span></div>` : `<div class="pscale"><span></span><div><span>−${max}</span><span>Par</span><span>+${max}</span></div><span></span></div>`;
	return `<div><h2 class="hdr" style="${big ? "font-size:19px" : ""}">Per par</h2><div class="card" role="img" aria-label="Gemiddelde score per par. ${said}." style="padding-top:10px;padding-bottom:12px">${rows}${scale}</div></div>`;
}
const P20 = [{ par: 3, avg: 3.72, holes: 80 }, { par: 4, avg: 4.98, holes: 200 }, { par: 5, avg: 5.93, holes: 80 }];
const scores = `<div><h2 class="hdr">Scores</h2><div class="card" style="display:flex;flex-direction:column;gap:8px">${[["Albatros of beter", 0, "albatross"], ["Eagles", 0, "eagle"], ["Birdies", 4, "birdie"], ["Pars", 29, "par"], ["Bogeys", 45, "bogey"], ["Dubbel of slechter", 22, "double"]].map(([t, v, c]) => `<div class="drow"><span>${t}</span><div class="trk" style="background:var(--accentDim)"><span style="width:${v}%;background:var(--${c})"></span></div><span class="fn" style="text-align:right">${v}%</span></div>`).join("")}</div></div>`;

/* ---------- screens ---------- */
const phone = (cap, theme, body, { w = 390, h = 844, shift = 0, title = true, tabs = true, radius = 48, pad = 60 } = {}) => `<div class="col"><div class="cap">${cap}</div><div class="phone th-${theme}" style="width:${w}px;height:${h}px;border-radius:${radius}px"><div class="scr" style="padding-top:${pad}px${shift ? `;top:${-shift}px` : ""}">${title ? `<h1 class="lt">Statistieken</h1>` : ""}${body}</div>${tabs ? TABS : ""}</div></div>`;
const ring = (done) => {
	const arcs = [0, 1, 2].map((k) => { const a = k * 120 + 7, b = (k + 1) * 120 - 7, p = (d) => `${(24 + 21.5 * Math.cos(((d - 90) * Math.PI) / 180)).toFixed(2)} ${(24 + 21.5 * Math.sin(((d - 90) * Math.PI) / 180)).toFixed(2)}`; return `<path d="M${p(a)} A21.5 21.5 0 0 1 ${p(b)}" fill="none" stroke="var(--${k < done ? "accent" : "borderStrong"})" stroke-width="5" stroke-linecap="round"></path>`; }).join("");
	return `<svg width="48" height="48" viewBox="0 0 48 48" role="img" aria-label="${done} van 3 rondes" style="flex:none">${arcs}</svg>`;
};
const s0 = `<div style="display:flex;flex-direction:column;align-items:center;gap:8px;text-align:center;padding:150px 24px 0"><div style="font-size:22px;font-weight:700">Nog geen statistieken</div><div style="font-size:15px;color:var(--muted);line-height:1.35">Rond een ronde af en je gemiddelden verschijnen hier.</div></div>`;
const P2 = [{ par: 3, avg: 4.13, holes: 8 }, { par: 4, avg: 5.4, holes: 20 }, { par: 5, avg: 6.38, holes: 8 }];
const s2 = `<div class="card" style="display:flex;align-items:center;gap:16px">${ring(2)}<div style="display:flex;flex-direction:column;gap:4px"><div class="lbl">Indicatieve handicap</div><div style="font-size:17px;font-weight:600;line-height:1.25">Nog 1 ronde tot je indicatieve handicap</div></div></div>${averages([["Rondes", "2"], ["Score (18 holes)", "98,0", "2 rondes · 36 holes"], ["T.o.v. par (18 holes)", "+26,0", "2 rondes · 36 holes"]])}${strip(P2)}`;
const s3 = heroA(D3, { w: 350, sel: 2 }) + averages([["Rondes", "3"], ["Score (18 holes)", "97,3", "3 rondes · 54 holes"], ["T.o.v. par (18 holes)", "+25,3", "3 rondes · 54 holes"]]);
const s8 = heroA(D8, { w: 350, sel: 7 }) + leak(8) + averages([["Rondes", "8"], ["Score (18 holes)", "94,1", "8 rondes · 144 holes"], ["T.o.v. par (18 holes)", "+22,1", "8 rondes · 144 holes"]]);
const s25 = heroA(D25, { w: 350, sel: 19 }) + LEAK;
const loading = `<div class="card" style="display:flex;flex-direction:column;gap:12px"><div class="sk" style="width:45%;height:14px"></div><div class="sk" style="width:32%;height:44px"></div><div class="sk" style="width:100%;height:150px;border-radius:8px"></div><div class="sk" style="width:60%;height:14px"></div></div><div class="card" style="display:flex;flex-direction:column;gap:12px"><div class="sk" style="width:45%;height:14px"></div><div class="sk" style="width:100%;height:12px"></div><div class="sk" style="width:100%;height:12px"></div></div>`;
const both = (cap, body, o) => ["light", "dark"].map((t) => phone(`${t === "light" ? "Licht" : "Donker"} · ${cap}`, t, body, o)).join("");

const boards = {};
const board = (name, title, w, h, html) => {
	boards[name] = { w, h, title };
	writeFileSync(join(out, `${name}.dc.html`), `<!doctype html>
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
<div class="board" style="width:${w}px;height:${h}px">
${html}
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":${w},"height":${h}}}'>
class Component extends DCLogic {
renderVals() { return {}; }
}
</script>
</body>
</html>
`);
};
const row = (h) => `<div class="r">${h}</div>`;

board("TR-Stats", "APP-1287 A (aanbevolen) · verloop in de handicapkaart", 892, 940, row(phone("Licht · 25 rondes, laatste 20 in beeld", "light", s25) + phone("Donker · punt van 22 nov aangetikt", "dark", heroA(D25, { w: 350, sel: 17 }) + LEAK)));
board("TR-AltB", "APP-1287 B · apart blok onder het lek", 892, 1260, row(both("handicapkaart blijft zoals nu", heroB(D25) + LEAK + sectionB(D25, { w: 350, sel: 19 }) + averages(AV20.slice(0, 3)), { h: 1160 })));
board("TR-Axis", "APP-1287 As omgekeerd · laag onderin (alternatief)", 892, 520, row(["light", "dark"].map((t) => `<div class="col"><div class="cap">${t === "light" ? "Licht" : "Donker"} · lage differential onderin</div><div class="th-${t}" style="background:var(--bg);color:var(--text);padding:20px;border-radius:24px;width:350px">${heroA(D25, { w: 350, sel: 19, invert: true })}</div></div>`).join("")));
board("TR-Par", "APP-1287 Per par · balken rond par, verder gescrold", 892, 940, row(both("verder gescrold, tussen Gemiddelden en Scores", averages(AV20.slice(3)) + strip(P20) + scores, { title: false })));
board("TR-States", "APP-1287 Staten · 0, 2, 3, 8 en 25 rondes", 2206, 1844, ["light", "dark"].map((t) => row([["0 rondes", s0], ["2 rondes: nog geen grafiek", s2], ["3 rondes: 1 telt mee", s3], ["8 rondes: 2 tellen mee", s8], ["25 rondes: 8 van de laatste 20", s25]].map(([c, b]) => phone(`${t === "light" ? "Licht" : "Donker"} · ${c}`, t, b)).join(""))).join(""));
const SE = { w: 375, h: 667, radius: 12, pad: 44 };
const PM = { w: 440, h: 956 };
board("TR-Sizes", "APP-1287 Kleine en grote telefoon", 1886, 1060, row(both("iPhone SE", heroA(D25, { w: 335, sel: 19 }) + LEAK, SE) + both("Pro Max", heroA(D25, { w: 400, sel: 19 }) + LEAK + averages(AV20), PM)));
const cell = (cap, types) => `<div class="col" style="width:350px"><div class="cap">${cap}</div>${["light", "dark"].map((t) => `<div class="th-${t}" style="background:var(--bg);color:var(--text);padding:16px;border-radius:24px">${strip(types)}</div>`).join("")}</div>`;
board("TR-ParStates", "APP-1287 Per par · onder par, precies par, leeg, hoge scores", 1658, 640, row(cell("Onder par op par 5", [{ par: 3, avg: 3.21, holes: 80 }, { par: 4, avg: 4.34, holes: 200 }, { par: 5, avg: 4.78, holes: 80 }]) + cell("Precies par op par 3", [{ par: 3, avg: 3.0, holes: 12 }, { par: 4, avg: 4.63, holes: 30 }, { par: 5, avg: 5.5, holes: 12 }]) + cell("Nog geen par 5 (par-3/4-baan)", [{ par: 3, avg: 3.67, holes: 12 }, { par: 4, avg: 5.0, holes: 6 }, { par: 5, avg: null, holes: 0 }]) + cell("Beginner: schaal groeit mee", [{ par: 3, avg: 4.9, holes: 8 }, { par: 4, avg: 6.45, holes: 20 }, { par: 5, avg: 7.63, holes: 8 }])));
const s = series(D25);
const big = `<div class="card hero" style="gap:16px"><div><div class="lbl" style="font-size:17px">Indicatieve handicap</div><div class="big" style="font-size:60px">${nl(s.idx)}</div><div class="fn" style="font-size:17px">Uit je laatste 20 rondes. Geen officiële handicap.</div></div>${chart(D25, { w: 318, sel: 19, fs: 16 })}${legend(D25, 16)}${pickRow(D25, 19, true)}</div>`;
board("TR-Large", "APP-1287 Grote tekst en laden", 1768, 940, row(phone("Licht · grote tekst (xxxL)", "light", big) + phone("Donker · grote tekst (xxxL), per par", "dark", strip(P20, true), { title: false }) + phone("Licht · laden", "light", loading) + phone("Donker · laden", "dark", loading)));
writeFileSync(join(out, "boards.json"), JSON.stringify(boards, null, 1));
console.log(nl(s.idx), s.count, s.best, [...s.counts], "| 8:", nl(index(D8)), "| 3:", nl(index(D3)), s.line);
