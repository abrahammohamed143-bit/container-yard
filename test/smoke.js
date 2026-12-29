const fs = require("fs");
const vm = require("vm");

function el() {
  return {
    innerHTML: "", value: "", textContent: "", className: "", dataset: {}, style: {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    querySelector() { return null; }, querySelectorAll() { return []; },
    addEventListener() {}, focus() {}, setSelectionRange() {}, setAttribute() {},
    appendChild() {}, remove() {}, files: []
  };
}

const store = {};
const ctx = {
  localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
  document: {
    getElementById: () => el(), querySelector: () => el(), querySelectorAll: () => [],
    addEventListener: () => {}, createElement: () => el(),
    documentElement: { dataset: {} }, body: { appendChild() {}, removeChild() {} }
  },
  window: { scrollTo() {}, scrollY: 0 },
  navigator: {},
  setTimeout, clearTimeout, console, Date, Math, JSON, parseInt, isFinite, String, Number, Object, Array, RegExp, FileReader: function () { this.readAsText = () => {}; }
};
vm.createContext(ctx);

const src = fs.readFileSync(__dirname + "/../app.js", "utf8") + `
;globalThis.__t = { get ui(){return ui}, get state(){return state}, addContainer, setPosition, gateOut, gateIn, addInspection, setRelease, removeContainer, updateContainer, stats, posText, posShort, slotTaken, isoCheck, viewSearch, viewYard, viewMoves, viewSettings, viewContainer, viewCount, render, dayKey, movesOn, startCount, finishCount, byNo, blockCount, backupJson, restoreFromText, openContainerForm, openPositionOp, openInspection, openRelease, openExit, openPicker, resultsHtml, KIND_META, findBlock };`;

vm.runInContext(src, ctx, { filename: "app.js" });
const t = ctx.__t;
let fails = 0;
function ok(cond, label) { if (!cond) { fails++; console.log("FAIL: " + label); } else console.log("ok  " + label); }

// ISO 6346
ok(t.isoCheck("CSQU3054383").ok === true, "ISO check valid CSQU3054383");
ok(t.isoCheck("MSCU1234567").ok === false, "ISO check flags bad check digit");
ok(t.isoCheck("ABC") === null, "ISO check null for short");

// add containers
const a = t.addContainer({ no: "MSCU1234567", size: "40", type: "HC", status: "full", dir: "import", line: "MSC", bl: "BL-001", block: "A", bay: 3, row: 2, tier: 1, gateIn: true });
const b = t.addContainer({ no: "TGHU7654321", size: "20", type: "GP", status: "empty", dir: "export", line: "Hapag", block: "A", bay: 3, row: 2, tier: 2, gateIn: false });
const c3 = t.addContainer({ no: "CSQU3054383", size: "40", type: "RF", status: "full", dir: "import", line: "COSCO", block: "B", bay: 1, row: 1, tier: 1, gateIn: true });
ok(t.state.containers.length === 3, "3 containers added");
ok(t.state.moves.length === 3, "3 moves logged (2 in + 1 new)");
ok(t.posText(a).indexOf("بلوك A") === 0, "posText formats");
ok(t.slotTaken("A", 3, 2, 1, null) === a, "slotTaken finds occupant");
ok(t.slotTaken("A", 3, 2, 1, a.id) === null, "slotTaken excludes self");
ok(t.stats().total === 3 && t.stats().full === 2, "stats counts");

// move + conflict + out/in + inspect + release
t.setPosition(a.id, { block: "A", bay: 4, row: 1, tier: 1 }, "move", "test move");
ok(t.posShort(t.byNo("MSCU1234567")[0]) === "A · 4-1-1", "move updated position");
t.gateOut(a.id, "out", "delivered");
ok(t.state.containers.find(x => x.id === a.id).inYard === false, "gateOut sets inYard false");
t.gateIn(a.id, { block: "A", bay: 5, row: 2, tier: 1 }, "back in");
ok(t.state.containers.find(x => x.id === a.id).inYard === true, "gateIn sets inYard true");
t.addInspection(a.id, { severity: "mid", parts: ["باب"], note: "انبعاج بسيط" });
ok(t.state.containers.find(x => x.id === a.id).damages.length === 1, "inspection stored");
t.setRelease(a.id, "REL-77");
ok(t.state.containers.find(x => x.id === a.id).released === true, "release set");

// update with position change logs move
t.updateContainer(a.id, { ...t.state.containers.find(x => x.id === a.id), block: "A", bay: 6, row: 1, tier: 1 });
ok(t.state.moves[t.state.moves.length - 1].kind === "move", "edit with new position logs move");

// views render without throwing
for (const tab of ["search", "yard", "moves", "settings"]) {
  t.ui.tab = tab;
  t.render();
  const html = tab === "search" ? t.viewSearch() : tab === "yard" ? t.viewYard() : tab === "moves" ? t.viewMoves() : t.viewSettings();
  ok(typeof html === "string" && html.length > 200, "view " + tab + " renders (" + html.length + " chars)");
}
const vc = t.viewContainer(a.id);
ok(vc.indexOf("MSCU1234567") !== -1 && vc.indexOf("مفرج عنها") !== -1, "container view shows number + release");
ok(vc.indexOf("معاينات الأضرار") !== -1, "container view shows damages");
const vy = t.viewYard();
ok(vy.indexOf("yardgrid") !== -1, "yard grid rendered");
t.ui.block = "A";
const vy2 = t.viewYard();
ok(vy2.indexOf("بلوك A") !== -1, "yard block A rendered");

// count flow
t.startCount("A");
ok(t.ui.stack.length === 1 && t.ui.stack[0].type === "count", "startCount pushes view");
const vcount = t.viewCount("A");
ok(vcount.indexOf("جرد بلوك A") !== -1, "count view renders");
t.ui.count.marks[a.id] = "n";
t.ui.count.marks[b.id] = "y";
t.finishCount("A");
const rec = t.state.counts[t.state.counts.length - 1];
ok(rec && rec.total === 2 && rec.found === 1 && rec.missing.length === 1 && rec.missing[0] === "MSCU1234567", "count record saved correctly");

// backup roundtrip
const json = t.backupJson();
const parsed = JSON.parse(json);
ok(parsed.state.containers.length === 3 && parsed.app === "container-yard", "backup json valid");

// search results
t.ui.query = "mscu";
const rs = t.resultsHtml();
ok(rs.indexOf("MSCU1234567") !== -1, "search finds by partial number");
t.ui.query = "BL-001";
ok(t.resultsHtml().indexOf("MSCU1234567") !== -1, "search finds by BL");
t.ui.query = "ZZZZ9999999";
ok(t.resultsHtml().indexOf("مفيش حاوية") !== -1, "search empty state");

// moves filter
t.ui.movesDate = t.dayKey();
t.ui.moveFilter = "all";
ok(t.movesOn(t.dayKey()).length > 0, "movesOn today returns moves");

// delete
t.removeContainer(b.id);
ok(t.state.containers.length === 2, "delete works");

console.log(fails ? "\n" + fails + " FAILURES" : "\nALL PASS");
process.exit(fails ? 1 : 0);
