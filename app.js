"use strict";

/* ساحة الحاويات — تطبيق شغل الساحة: بحث عن حاوية برقمها، مكانها في الساحة
   (بلوك/باي/صف/رصة)، حالتها، وكل حركة عليها (استلام، تنزيل، تحميل، تسليم،
   ترحيل، إفراج، معاينة أضرار) وجرد البلوكات.

   كل البيانات على الموبايل نفسه (localStorage). مفيش سيرفر ومفيش حساب.
   مفيش رقم بيتخمن: اللي مش متسجل بيظهر إنه مش متسجل. */

const APP_VERSION = 1;
const STORAGE_KEY = "yardStateV1";
const STATE_VERSION = 1;
const MOVE_KEEP_DAYS = 400;

const KIND_META = {
  in:    { label: "استلام",  past: "اتسلمت",   effect: "in",   cls: "k-in"   },
  disch: { label: "تنزيل",   past: "اتنزلت",   effect: "in",   cls: "k-in"   },
  load:  { label: "تحميل",   past: "اتحمّلت",  effect: "out",  cls: "k-load" },
  out:   { label: "تسليم",   past: "اتسلّمت",  effect: "out",  cls: "k-out"  },
  move:  { label: "ترحيل",   past: "اترحّلت",  effect: "keep", cls: "k-move" },
  rel:   { label: "إفراج",   past: "اتفرج عنها", effect: "keep", cls: "k-rel" },
  insp:  { label: "معاينة",  past: "اتعاينت",  effect: "keep", cls: "k-insp" },
  new:   { label: "تسجيل",   past: "اتسجلت",   effect: "keep", cls: "k-new"  },
  del:   { label: "حذف",     past: "اتشالت",   effect: "keep", cls: "k-out"  },
  edit:  { label: "تعديل",   past: "اتعدلت",   effect: "keep", cls: "k-new"  }
};

const SIZE_OPTS = [["20", "20 قدم"], ["40", "40 قدم"], ["45", "45 قدم"]];
const TYPE_OPTS = [["GP", "عادي"], ["HC", "هاي كيوب"], ["RF", "مبردة"], ["OT", "مفتوحة"], ["FR", "فلات راك"], ["TK", "تانك"]];
const DIR_OPTS = [["import", "وارد"], ["export", "صادر"], ["transit", "ترانزيت"]];
const SEV_OPTS = [["low", "بسيطة"], ["mid", "متوسطة"], ["high", "كبيرة"]];
const PART_OPTS = ["باب", "سقف", "جانب يمين", "جانب شمال", "أرضية", "زوايا", "علامات/بويا", "تسريب"];

/* ===================== حالة ===================== */

let state = null;
let ui = { tab: "search", query: "", block: null, cell: null, movesDate: dayKey(), moveFilter: "all", stack: [], picker: null };
let toastTimer = null;

function uid(p) {
  return (p || "id") + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
}

function dayKey(d) {
  const x = d ? new Date(d) : new Date();
  return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
}

function fmtTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  let h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, "0");
  const suffix = h >= 12 ? "م" : "ص";
  h = h % 12 || 12;
  return h + ":" + m + " " + suffix;
}

function fmtDay(key) {
  const t = dayKey();
  if (key === t) return "النهاردة";
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (key === dayKey(y)) return "أمس";
  const p = key.split("-").map(Number);
  const d = new Date(p[0], p[1] - 1, p[2]);
  const names = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
  return names[d.getDay()] + " " + p[2] + "/" + p[1];
}

function fmtDayLong(key) {
  const p = key.split("-").map(Number);
  const d = new Date(p[0], p[1] - 1, p[2]);
  const names = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
  const months = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
  return names[d.getDay()] + " " + p[2] + " " + months[p[1] - 1];
}

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
}

function normNo(s) {
  return String(s == null ? "" : s).toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function numOrNull(v) {
  const n = parseInt(String(v == null ? "" : v).trim(), 10);
  return isFinite(n) && n > 0 ? n : null;
}

/* خانة التحقق ISO 6346 — 4 حروف + 6 أرقام + خانة تحقق */
const ISO_LETTER = { A: 10, B: 12, C: 13, D: 14, E: 15, F: 16, G: 17, H: 18, I: 19, J: 20, K: 21, L: 23, M: 24, N: 25, O: 26, P: 27, Q: 28, R: 29, S: 30, T: 31, U: 32, V: 34, W: 35, X: 36, Y: 37, Z: 38 };

function isoCheck(no) {
  const n = normNo(no);
  if (!/^[A-Z]{4}[0-9]{7}$/.test(n)) return null;
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const ch = n[i];
    const v = i < 4 ? ISO_LETTER[ch] : Number(ch);
    sum += v * Math.pow(2, i);
  }
  const expected = (sum % 11) % 10;
  return { expected: expected, actual: Number(n[10]), ok: expected === Number(n[10]) };
}

function emptyState() {
  return {
    v: STATE_VERSION,
    settings: {
      yardName: "الساحة",
      theme: "dark",
      blocks: [
        { name: "A", bays: 15, rows: 6, tiers: 4 },
        { name: "B", bays: 15, rows: 6, tiers: 4 },
        { name: "C", bays: 15, rows: 6, tiers: 4 },
        { name: "D", bays: 15, rows: 6, tiers: 4 }
      ],
      lastBackupAt: null
    },
    containers: [],
    moves: [],
    counts: []
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    const s = JSON.parse(raw);
    if (!s || typeof s !== "object") return emptyState();
    if (!Array.isArray(s.containers)) s.containers = [];
    if (!Array.isArray(s.moves)) s.moves = [];
    if (!Array.isArray(s.counts)) s.counts = [];
    if (!s.settings) s.settings = emptyState().settings;
    if (!Array.isArray(s.settings.blocks) || !s.settings.blocks.length) s.settings.blocks = emptyState().settings.blocks;
    if (!s.settings.theme) s.settings.theme = "dark";
    if (!s.settings.yardName) s.settings.yardName = "الساحة";
    s.v = STATE_VERSION;
    return s;
  } catch (e) {
    return emptyState();
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (e) {
    showToast("الذاكرة اتملّت — اعمل نسخة احتياطية بسرعة", true);
    return false;
  }
}

function prune() {
  const cut = Date.now() - MOVE_KEEP_DAYS * 86400000;
  const before = state.moves.length;
  state.moves = state.moves.filter((m) => new Date(m.at).getTime() >= cut);
  if (state.moves.length !== before) saveState();
}

/* ===================== عمليات على البيانات ===================== */

function allContainers() { return state.containers; }
function getC(id) { return state.containers.find((c) => c.id === id) || null; }
function byNo(no) { const n = normNo(no); return state.containers.filter((c) => normNo(c.no) === n); }
function inYard() { return state.containers.filter((c) => c.inYard); }
function yardCount() { return inYard().length; }

function findBlock(name) {
  return state.settings.blocks.find((b) => String(b.name).toUpperCase() === String(name || "").toUpperCase()) || null;
}

function posOf(c) {
  if (!c || !c.block) return null;
  return { block: c.block, bay: c.bay, row: c.row, tier: c.tier };
}

function posText(c) {
  if (!c || !c.block || !c.bay || !c.row || !c.tier) return "";
  return "بلوك " + c.block + " · باي " + c.bay + " · صف " + c.row + " · رصة " + c.tier;
}

function posShort(c) {
  if (!c || !c.block || !c.bay || !c.row || !c.tier) return "مفيش موقع";
  return c.block + " · " + c.bay + "-" + c.row + "-" + c.tier;
}

function slotTaken(block, bay, row, tier, exceptId) {
  if (!block || !bay || !row || !tier) return null;
  return state.containers.find((c) => c.inYard && c.id !== exceptId && String(c.block) === String(block) && Number(c.bay) === Number(bay) && Number(c.row) === Number(row) && Number(c.tier) === Number(tier)) || null;
}

function logMove(no, kind, opts) {
  const o = opts || {};
  state.moves.push({
    id: uid("mv"),
    no: normNo(no),
    kind: kind,
    at: new Date().toISOString(),
    pos: o.pos || null,
    from: o.from || null,
    note: o.note || "",
    meta: o.meta || null
  });
}

function addContainer(d) {
  const c = {
    id: uid("c"),
    no: normNo(d.no),
    size: d.size || "40",
    type: d.type || "GP",
    status: d.status || "full",
    dir: d.dir || "import",
    line: d.line || "",
    bl: d.bl || "",
    seal: d.seal || "",
    weight: d.weight || "",
    vessel: d.vessel || "",
    voyage: d.voyage || "",
    note: d.note || "",
    block: d.block || "",
    bay: d.bay || null,
    row: d.row || null,
    tier: d.tier || null,
    inYard: true,
    released: false,
    releasedAt: null,
    releaseNote: "",
    damages: [],
    addedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    gateInAt: d.gateIn ? new Date().toISOString() : null,
    gateOutAt: null
  };
  state.containers.push(c);
  logMove(c.no, d.gateIn ? "in" : "new", { pos: posOf(c), note: d.gateNote || (d.gateIn ? "" : "تسجيل حاوية موجودة في الساحة") });
  saveState();
  return c;
}

function updateContainer(id, d) {
  const c = getC(id);
  if (!c) return null;
  const before = posOf(c);
  Object.assign(c, d);
  c.no = normNo(c.no);
  c.updatedAt = new Date().toISOString();
  const after = posOf(c);
  if (d.__logEdit !== false) {
    const moved = before && after && (before.block !== after.block || Number(before.bay) !== Number(after.bay) || Number(before.row) !== Number(after.row) || Number(before.tier) !== Number(after.tier));
    logMove(c.no, moved ? "move" : "edit", { pos: after, from: moved ? before : null, note: moved ? "تعديل الموقع" : "تعديل بيانات" });
  }
  saveState();
  return c;
}

function setPosition(id, pos, kind, note) {
  const c = getC(id);
  if (!c) return null;
  const before = posOf(c);
  c.block = pos.block; c.bay = pos.bay; c.row = pos.row; c.tier = pos.tier;
  c.updatedAt = new Date().toISOString();
  if (KIND_META[kind] && KIND_META[kind].effect === "in") {
    c.inYard = true;
    if (!c.gateInAt) c.gateInAt = new Date().toISOString();
    c.gateOutAt = null;
  }
  logMove(c.no, kind, { pos: posOf(c), from: before, note: note || "" });
  saveState();
  return c;
}

function gateOut(id, kind, note) {
  const c = getC(id);
  if (!c) return null;
  c.inYard = false;
  c.gateOutAt = new Date().toISOString();
  c.updatedAt = new Date().toISOString();
  logMove(c.no, kind, { pos: posOf(c), note: note || "" });
  saveState();
  return c;
}

function gateIn(id, pos, note) {
  const c = getC(id);
  if (!c) return null;
  c.inYard = true;
  c.gateInAt = new Date().toISOString();
  c.gateOutAt = null;
  if (pos) { c.block = pos.block; c.bay = pos.bay; c.row = pos.row; c.tier = pos.tier; }
  c.updatedAt = new Date().toISOString();
  logMove(c.no, "in", { pos: posOf(c), note: note || "" });
  saveState();
  return c;
}

function setRelease(id, note) {
  const c = getC(id);
  if (!c) return null;
  c.released = true;
  c.releasedAt = new Date().toISOString();
  c.releaseNote = note || "";
  c.updatedAt = new Date().toISOString();
  logMove(c.no, "rel", { pos: posOf(c), note: note || "" });
  saveState();
  return c;
}

function addInspection(id, payload) {
  const c = getC(id);
  if (!c) return null;
  const dmg = {
    id: uid("dmg"),
    at: new Date().toISOString(),
    severity: payload.severity || "low",
    parts: payload.parts || [],
    note: payload.note || ""
  };
  c.damages = c.damages || [];
  c.damages.push(dmg);
  c.updatedAt = new Date().toISOString();
  logMove(c.no, "insp", { pos: posOf(c), note: dmg.note, meta: { severity: dmg.severity, parts: dmg.parts } });
  saveState();
  return dmg;
}

function removeContainer(id) {
  const c = getC(id);
  if (!c) return false;
  logMove(c.no, "del", { pos: posOf(c), note: "اتشالت من السجل" });
  state.containers = state.containers.filter((x) => x.id !== id);
  saveState();
  return true;
}

/* ===================== محسوب ===================== */

function stats() {
  const iny = inYard();
  const full = iny.filter((c) => c.status === "full").length;
  const t = dayKey();
  const todays = state.moves.filter((m) => dayKey(new Date(m.at)) === t);
  const inToday = todays.filter((m) => KIND_META[m.kind] && KIND_META[m.kind].effect === "in").length;
  const outToday = todays.filter((m) => KIND_META[m.kind] && KIND_META[m.kind].effect === "out").length;
  const damaged = iny.filter((c) => (c.damages || []).length).length;
  return {
    total: iny.length,
    full: full,
    empty: iny.length - full,
    inToday: inToday,
    outToday: outToday,
    damaged: damaged,
    out: state.containers.length - iny.length
  };
}

function blockCount(name) {
  return state.containers.filter((c) => c.inYard && String(c.block) === String(name)).length;
}

function blockCapacity(b) {
  return Number(b.bays) * Number(b.rows) * Number(b.tiers);
}

function cellStacks(block, bay, row) {
  return state.containers.filter((c) => c.inYard && String(c.block) === String(block) && Number(c.bay) === Number(bay) && Number(c.row) === Number(row));
}

function movesOn(key) {
  return state.moves
    .filter((m) => dayKey(new Date(m.at)) === key)
    .filter((m) => ui.moveFilter === "all" || m.kind === ui.moveFilter || (ui.moveFilter === "in" && (m.kind === "in" || m.kind === "disch")) || (ui.moveFilter === "out" && (m.kind === "out" || m.kind === "load")))
    .sort((a, b) => new Date(b.at) - new Date(a.at));
}

function lastCount(blockName) {
  const list = state.counts.filter((k) => !blockName || k.block === blockName);
  return list.length ? list[list.length - 1] : null;
}

function needsBackup() {
  const at = state.settings.lastBackupAt;
  if (!state.containers.length) return false;
  if (!at) return true;
  return Date.now() - new Date(at).getTime() > 7 * 86400000;
}

/* ===================== رسم الواجهة ===================== */

const ICONS = {
  search: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="11" cy="11" r="6.6"/><path d="M16 16l4 4"/></svg>',
  in: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11"/><path d="M8 11l4 4 4-4"/><path d="M5 20h14"/></svg>',
  out: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20V9"/><path d="M8 13l4-4 4 4"/><path d="M5 4h14"/></svg>',
  move: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8.5h13.5"/><path d="M14 5l3.5 3.5L14 12"/><path d="M20 15.5H6.5"/><path d="M10 12l-3.5 3.5L10 19"/></svg>',
  rel: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 6.5"/></svg>',
  insp: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5l7.5 3.2v5.6c0 4.2-3 7-7.5 8.2-4.5-1.2-7.5-4-7.5-8.2V6.7z"/><path d="M12 8.5v4.2"/><circle cx="12" cy="15.8" r=".9" fill="currentColor" stroke="none"/></svg>',
  count: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6.5h9M4 12h9M4 17.5h6"/><path d="M15 16.5l2.2 2.2L21.5 14"/></svg>',
  edit: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4l10-10-4-4L4 16z"/><path d="M14.5 5.5l4 4"/></svg>',
  box: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><rect x="3.5" y="7.5" width="17" height="11" rx="1.5"/><path d="M7.5 7.5v11M12 7.5v11M16.5 7.5v11"/><path d="M2.5 18.5h19"/></svg>',
  warn: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4.5l8 14H4z"/><path d="M12 10v3.6"/><circle cx="12" cy="16.2" r=".85" fill="currentColor" stroke="none"/></svg>',
  info: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="8.4"/><path d="M12 11.2v5"/><circle cx="12" cy="8" r=".9" fill="currentColor" stroke="none"/></svg>'
};

function emptyBox(title, text) {
  return '<div class="empty">' + ICONS.box + '<b>' + esc(title) + '</b><p>' + esc(text) + '</p></div>';
}

function statBox(v, label, cls) {
  return '<div class="stat ' + (cls || "") + '"><b>' + v + '</b><span>' + esc(label) + '</span></div>';
}

function crow(c) {
  const badges = [];
  badges.push('<span class="badge">' + c.size + " · " + c.type + '</span>');
  badges.push('<span class="badge ' + (c.status === "full" ? "warn" : "dim") + '">' + (c.status === "full" ? "مليانة" : "فاضية") + '</span>');
  if (!c.inYard) badges.push('<span class="badge stop">خارج الساحة</span>');
  else if ((c.damages || []).length) badges.push('<span class="badge stop">عليها ملاحظة</span>');
  else if (c.released) badges.push('<span class="badge ok">مفرج</span>');
  return '<button class="crow" data-action="open-c" data-id="' + c.id + '">' +
    '<span class="main">' +
      '<span class="no">' + esc(c.no) + '</span>' +
      '<span class="sub">' + esc([c.line, c.bl ? "بوليصة " + c.bl : ""].filter(Boolean).join(" · ") || (c.dir === "import" ? "وارد" : c.dir === "export" ? "صادر" : "ترانزيت")) + '</span>' +
      '<span class="pos">' + esc(posShort(c)) + '</span>' +
    '</span>' +
    '<span class="side">' + badges.join("") + '</span>' +
  '</button>';
}

function render() {
  const view = document.getElementById("view");
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("on", t.dataset.tab === ui.tab && !ui.stack.length));
  const top = ui.stack[ui.stack.length - 1];
  if (top && top.type === "container") view.innerHTML = viewContainer(top.id);
  else if (top && top.type === "count") view.innerHTML = viewCount(top.block);
  else if (ui.tab === "yard") view.innerHTML = viewYard();
  else if (ui.tab === "moves") view.innerHTML = viewMoves();
  else if (ui.tab === "settings") view.innerHTML = viewSettings();
  else view.innerHTML = viewSearch();
  const q = document.getElementById("q");
  if (q && ui.query) { q.value = ui.query; }
}

/* ---------- بحث ---------- */
function viewSearch() {
  const s = stats();
  let out = '<div class="stats">' +
    statBox(s.total, "في الساحة") +
    statBox(s.full, "مليانة") +
    statBox(s.inToday, "دخلت النهاردة", "good") +
    statBox(s.outToday, "خرجت النهاردة", "warn") +
  '</div>';

  out += '<div class="search-box">' + ICONS.search +
    '<input id="q" type="search" inputmode="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="رقم الحاوية، بوليصة، سيل، خط…" value="' + esc(ui.query) + '">' +
    '<button class="x' + (ui.query ? "" : " hidden") + '" data-action="clear-q" aria-label="مسح">✕</button>' +
  '</div>';

  if (s.damaged) {
    out += '<div class="notice" style="margin-top:12px">' + ICONS.warn + '<div><b>' + s.damaged + '</b> حاوية عليها ملاحظة أضرار في الساحة.</div></div>';
  }
  if (needsBackup()) {
    out += '<div class="notice info" style="margin-top:12px">' + ICONS.info + '<div>خد نسخة احتياطية من البيانات من الإعدادات عشان تبقى في أمان.</div></div>';
  }

  out += '<div class="sec"><span>عمليات الساحة</span></div>';
  out += '<div class="quick four">' +
    qbtn("in", "استلام", "in") +
    qbtn("disch", "تنزيل", "in") +
    qbtn("load", "تحميل", "amber") +
    qbtn("out", "تسليم", "amber") +
    qbtn("move", "ترحيل", "blue") +
    qbtn("rel", "إفراج", "in") +
    qbtn("insp", "معاينة", "red") +
    qbtn("count", "جرد", "blue") +
  '</div>';

  out += '<div id="res">' + resultsHtml() + '</div>';
  return out;
}

function resultsHtml() {
  const q = normNo(ui.query);
  let list = [];
  if (q.length) {
    const raw = ui.query.trim().toUpperCase();
    list = state.containers.filter((c) => {
      if (normNo(c.no).indexOf(q) !== -1) return true;
      const hay = [c.bl, c.seal, c.line, c.vessel, c.note].join(" ").toUpperCase();
      return raw.length >= 2 && hay.indexOf(raw) !== -1;
    }).sort((a, b) => {
      const an = normNo(a.no).indexOf(q) === 0 ? 0 : 1;
      const bn = normNo(b.no).indexOf(q) === 0 ? 0 : 1;
      if (an !== bn) return an - bn;
      return new Date(b.updatedAt) - new Date(a.updatedAt);
    }).slice(0, 60);
  }
  const recent = state.containers.slice().sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)).slice(0, 5);

  let out = "";
  if (q.length) {
    out += '<div class="sec"><span>' + (list.length ? list.length + " نتيجة" : "مفيش نتيجة") + '</span><span class="tiny">' + esc(ui.query) + '</span></div>';
    if (!list.length) {
      out += emptyBox("مفيش حاوية بالرقم ده", "اتأكد من الرقم، أو ضيفها من زر + فوق. البحث بيشمل رقم الحاوية والبوليصة والسيل والخط والمركب.");
    } else {
      out += list.map(crow).join("");
    }
  } else {
    out += '<div class="sec"><span>آخر حاويات اتفتحت</span></div>';
    out += recent.length ? recent.map(crow).join("") : emptyBox("السجل فاضي", "ابدأ بضيف أول حاوية من زر + فوق، أو اضغط على عملية من فوق.");
  }
  return out;
}

function qbtn(kind, label, tone) {
  const icon = kind === "count" ? ICONS.count : (ICONS[kind] || (kind === "disch" ? ICONS.in : kind === "load" ? ICONS.out : ICONS.box));
  return '<button class="qbtn ' + (tone || "") + '" data-action="start-op" data-kind="' + kind + '">' + icon + '<span>' + esc(label) + '</span></button>';
}

/* ---------- الساحة ---------- */
function viewYard() {
  const blocks = state.settings.blocks;
  if (!blocks.length) return emptyBox("مفيش بلوكات", "ضيف بلوكات الساحة من الإعدادات الأول.");
  const name = ui.block || blocks[0].name;
  const b = findBlock(name) || blocks[0];
  const cap = blockCapacity(b);
  const used = blockCount(b.name);
  const lc = lastCount(b.name);

  let out = '<div class="blockchips">' + blocks.map((x) =>
    '<button class="bchip' + (x.name === b.name ? " on" : "") + '" data-action="pick-block" data-name="' + esc(x.name) + '"><b>' + esc(x.name) + '</b><span>' + blockCount(x.name) + '</span></button>'
  ).join("") + '</div>';

  out += '<div class="card" style="padding:12px">' +
    '<div class="spread"><div><b style="font-size:15px">بلوك ' + esc(b.name) + '</b><div class="tiny">' + b.bays + ' باي × ' + b.rows + ' صف × ' + b.tiers + ' رصة</div></div>' +
    '<div style="text-align:left"><b style="font-size:19px;color:var(--acc)">' + used + '</b><div class="tiny">من ' + cap + ' مكان</div></div></div>' +
    '<div style="height:8px;background:var(--card2);border-radius:5px;margin-top:11px;overflow:hidden"><div style="height:100%;width:' + Math.min(100, Math.round(used / Math.max(1, cap) * 100)) + '%;background:var(--acc)"></div></div>' +
  '</div>';

  let grid = '<div class="yardwrap"><div class="yardgrid" style="grid-template-columns:20px repeat(' + b.bays + ',minmax(26px,1fr))">';
  grid += '<div class="yh"></div>';
  for (let bay = 1; bay <= b.bays; bay++) grid += '<div class="yh">' + bay + '</div>';
  for (let row = 1; row <= b.rows; row++) {
    grid += '<div class="yh rl">' + row + '</div>';
    for (let bay = 1; bay <= b.bays; bay++) {
      const n = cellStacks(b.name, bay, row).length;
      grid += '<button class="cell' + (n ? " n" + Math.min(4, n) : "") + '" data-action="open-cell" data-bay="' + bay + '" data-row="' + row + '">' + (n ? n : "") + '</button>';
    }
  }
  grid += '</div></div>';
  out += grid;

  out += '<div class="tiny" style="margin:9px 2px">الرقم في المربع = عدد الحاويات المرصوصة فوق بعض في الباي/الصف ده. الخريطة دي من الحاويات اللي انت سجلتها، مش من سيستم الشركة.</div>';

  out += '<div class="card" style="margin-top:12px"><div class="spread">' +
    '<div><b style="font-size:14px">جرد بلوك ' + esc(b.name) + '</b><div class="tiny">' + (lc ? "آخر جرد: " + fmtDay(lc.dateKey) + " · لقيت " + lc.found + " من " + lc.total + (lc.missing.length ? " · ناقص " + lc.missing.length : "") : "لسه مفيش جرد متسجل") + '</div></div>' +
    '<button class="btn sm" data-action="start-count" data-name="' + esc(b.name) + '">ابدأ جرد</button>' +
  '</div></div>';

  if (ui.cell) {
    const cs = cellStacks(b.name, ui.cell.bay, ui.cell.row);
    out += '<div class="sec" id="cellList"><span>باي ' + ui.cell.bay + ' · صف ' + ui.cell.row + '</span><span class="tiny">' + cs.length + ' حاوية</span></div>';
    out += cs.length ? cs.sort((x, y) => Number(x.tier) - Number(y.tier)).map(crow).join("") : emptyBox("المكان ده فاضي", "مفيش حاويات مسجلة في الباي/الصف ده.");
  }
  return out;
}

/* ---------- الحركة ---------- */
function viewMoves() {
  const key = ui.movesDate;
  const list = movesOn(key);
  const day = state.moves.filter((m) => dayKey(new Date(m.at)) === key);
  const cnt = (k) => day.filter((m) => m.kind === k || (k === "in" && m.kind === "disch") || (k === "out" && m.kind === "load")).length;

  let out = '<div class="datenav">' +
    '<button class="icon-btn" data-action="day-prev" aria-label="اليوم السابق">›</button>' +
    '<div class="lbl">' + esc(fmtDay(key)) + '<div class="tiny">' + esc(fmtDayLong(key)) + '</div></div>' +
    '<button class="icon-btn" data-action="day-next" aria-label="اليوم التالي"' + (key === dayKey() ? " disabled style=\"opacity:.35\"" : "") + '>‹</button>' +
  '</div>';

  out += '<div class="stats">' +
    statBox(cnt("in"), "دخلت", "good") +
    statBox(cnt("out"), "خرجت", "warn") +
    statBox(day.filter((m) => m.kind === "move").length, "ترحيل") +
    statBox(day.filter((m) => m.kind === "rel").length, "إفراج") +
  '</div>';

  const filters = [["all", "الكل"], ["in", "دخول"], ["out", "خروج"], ["move", "ترحيل"], ["rel", "إفراج"], ["insp", "معاينة"]];
  out += '<div class="chips" style="margin-bottom:12px">' + filters.map((f) =>
    '<button class="chip' + (ui.moveFilter === f[0] ? " on" : "") + '" data-action="move-filter" data-f="' + f[0] + '">' + f[1] + '</button>'
  ).join("") + '</div>';

  if (!list.length) {
    out += emptyBox("مفيش حركة في اليوم ده", "كل عملية بتعملها (استلام، تنزيل، تحميل، تسليم، ترحيل، إفراج، معاينة) بتتسجل هنا بوقتها.");
  } else {
    out += list.map((m) => {
      const meta = KIND_META[m.kind] || { label: m.kind, cls: "" };
      const pos = m.pos && m.pos.block ? posShort(m.pos) : "";
      const from = m.from && m.from.block ? posShort(m.from) + " ← " : "";
      return '<div class="mrow ' + meta.cls + '">' +
        '<span class="ico">' + (m.kind === "insp" ? ICONS.insp : m.kind === "rel" ? ICONS.rel : m.kind === "move" ? ICONS.move : (meta.effect === "in" ? ICONS.in : ICONS.out)) + '</span>' +
        '<div class="b"><span class="no">' + esc(m.no) + '</span>' +
          '<div class="d">' + esc(meta.label) + (from || pos ? " · " + esc(from + pos) : "") + '</div>' +
          (m.note ? '<div class="tiny" style="margin-top:2px">' + esc(m.note) + '</div>' : "") +
        '</div>' +
        '<time>' + esc(fmtTime(m.at)) + '</time>' +
      '</div>';
    }).join("");
  }
  return out;
}

/* ---------- إعدادات ---------- */
function viewSettings() {
  const s = state.settings;
  const bytes = (localStorage.getItem(STORAGE_KEY) || "").length;
  let out = '';

  out += '<div class="card"><h3>الساحة</h3>' +
    '<div class="field"><label>اسم الساحة</label><input id="setName" value="' + esc(s.yardName) + '" maxlength="30"></div>' +
    '<div class="field"><label>الوضع</label><div class="chips">' +
      '<button class="chip' + (s.theme !== "light" ? " on" : "") + '" data-action="theme" data-v="dark">ليلي</button>' +
      '<button class="chip' + (s.theme === "light" ? " on" : "") + '" data-action="theme" data-v="light">نهاري</button>' +
    '</div><div class="hint">النهاري أوضح في الشمس جوه الساحة.</div></div>' +
    '<button class="btn wide sm" data-action="save-name">حفظ الاسم</button>' +
  '</div>';

  out += '<div class="card"><h3>البلوكات</h3>';
  s.blocks.forEach((b, i) => {
    out += '<div class="list-item"><div class="l">بلوك ' + esc(b.name) +
      '<span>' + b.bays + ' باي × ' + b.rows + ' صف × ' + b.tiers + ' رصة · ' + blockCount(b.name) + ' حاوية</span></div>' +
      '<div class="row"><button class="btn ghost sm" data-action="edit-block" data-i="' + i + '">تعديل</button>' +
      '<button class="btn danger sm" data-action="del-block" data-i="' + i + '">حذف</button></div></div>';
  });
  out += '<button class="btn ghost wide sm" style="margin-top:10px" data-action="add-block">+ بلوك جديد</button></div>';

  out += '<div class="card"><h3>النسخة الاحتياطية</h3>' +
    '<div class="tiny" style="margin-bottom:10px">' + (s.lastBackupAt ? "آخر نسخة: " + fmtDay(dayKey(new Date(s.lastBackupAt))) + " " + fmtTime(s.lastBackupAt) : "لسه معملتش نسخة") + '</div>' +
    '<div class="row" style="gap:8px"><button class="btn sm" style="flex:1" data-action="backup-out">نسخ البيانات</button>' +
    '<button class="btn ghost sm" style="flex:1" data-action="backup-in">استرجاع</button></div>' +
    '<div class="tiny" style="margin-top:9px">النسخة بتتنسخ كنص، تقدر تحفظه في واتساب أو الملاحظات. الاسترجاع بيلغي اللي موجود ويرجع اللي في النسخة.</div>' +
  '</div>';

  out += '<div class="card"><h3>البيانات</h3>' +
    '<div class="list-item"><div class="l">حاويات مسجلة<span>' + state.containers.length + ' حاوية · ' + yardCount() + ' في الساحة</span></div></div>' +
    '<div class="list-item"><div class="l">حركات مسجلة<span>' + state.moves.length + ' حركة</span></div></div>' +
    '<div class="list-item"><div class="l">عمليات جرد<span>' + state.counts.length + '</span></div></div>' +
    '<div class="list-item"><div class="l">حجم البيانات<span>' + Math.round(bytes / 1024) + ' كيلوبايت من حوالي 5000</span></div></div>' +
  '</div>';

  out += '<div class="card"><h3>عن التطبيق</h3><div class="tiny">ساحة الحاويات — نسخة ' + APP_VERSION + '. كل البيانات محفوظة على الموبايل نفسه، مفيش سيرفر ومفيش حساب، والتطبيق شغال من غير إنترنت.<br><br>لو مسحت التطبيق أو بياناته، البيانات بتروح معاه — عشان كده خد نسخة احتياطية كل فترة.</div></div>';
  return out;
}

/* ---------- شاشة الحاوية ---------- */
function viewContainer(id) {
  const c = getC(id);
  if (!c) { ui.stack = []; return viewSearch(); }
  const hasPos = !!(c.block && c.bay && c.row && c.tier);
  const dmg = c.damages || [];
  const moves = state.moves.filter((m) => m.no === normNo(c.no)).sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 12);

  let out = '<div class="row" style="margin-bottom:12px"><button class="btn ghost sm" data-action="back">→ رجوع</button>' +
    '<span class="tiny" style="margin-right:auto">' + (c.inYard ? "في الساحة" : "خارج الساحة") + '</span></div>';

  out += '<div class="dhead"><div style="flex:1;min-width:0"><h1>' + esc(c.no) + '</h1>' +
    '<div class="sub">' + esc([c.size + " قدم", typeLabel(c.type), c.line].filter(Boolean).join(" · ")) + '</div></div></div>';

  out += '<div class="badges">' +
    '<span class="badge ' + (c.status === "full" ? "warn" : "dim") + '">' + (c.status === "full" ? "مليانة" : "فاضية") + '</span>' +
    '<span class="badge">' + dirLabel(c.dir) + '</span>' +
    (c.inYard ? '<span class="badge ok">في الساحة</span>' : '<span class="badge stop">خارج الساحة</span>') +
    (c.released ? '<span class="badge ok">مفرج عنها</span>' : '<span class="badge dim">مش مفرج</span>') +
    (dmg.length ? '<span class="badge stop">' + dmg.length + ' ملاحظة أضرار</span>' : "") +
  '</div>';

  out += '<div class="poscard">' +
    (hasPos ? '<div class="big">' + esc(posText(c)) + '</div><div class="posgrid">' +
        '<div class="poscell"><b>' + esc(c.block) + '</b><span>بلوك</span></div>' +
        '<div class="poscell"><b>' + esc(c.bay) + '</b><span>باي</span></div>' +
        '<div class="poscell"><b>' + esc(c.row) + '</b><span>صف</span></div>' +
        '<div class="poscell"><b>' + esc(c.tier) + '</b><span>رصة</span></div>' +
      '</div>'
    : '<div class="big none">مفيش موقع مسجل للحاوية دي</div><div class="tiny" style="margin-top:6px">اضغط «ترحيل» وحدد البلوك والباي والصف والرصة.</div>') +
  '</div>';

  const acts = [];
  if (c.inYard) {
    acts.push(opBtn("move", "ترحيل", "blue"), opBtn("out", "تسليم", "amber"), opBtn("load", "تحميل", "amber"), opBtn("rel", "إفراج", "in"), opBtn("insp", "معاينة", "red"), opBtn("edit", "تعديل", "blue"));
  } else {
    acts.push(opBtn("in", "استلام", "in"), opBtn("disch", "تنزيل", "in"), opBtn("move", "ترحيل", "blue"), opBtn("insp", "معاينة", "red"), opBtn("edit", "تعديل", "blue"), opBtn("rel", "إفراج", "in"));
  }
  out += '<div class="quick" style="margin-bottom:14px">' + acts.join("") + '</div>';

  out += '<div class="card"><h3>البيانات</h3><div class="kv">' +
    kvi("الخط", c.line) + kvi("رقم البوليصة", c.bl) + kvi("السيل", c.seal) + kvi("الوزن", c.weight ? c.weight + " طن" : "") +
    kvi("المركب", c.vessel) + kvi("الرحلة", c.voyage) +
    kvi("دخلت الساحة", c.gateInAt ? fmtDay(dayKey(new Date(c.gateInAt))) + " " + fmtTime(c.gateInAt) : "") +
    kvi("خرجت", c.gateOutAt ? fmtDay(dayKey(new Date(c.gateOutAt))) + " " + fmtTime(c.gateOutAt) : "") +
  '</div>' +
  (c.note ? '<div class="tiny" style="margin-top:10px">ملاحظات: ' + esc(c.note) + '</div>' : "") +
  (c.releaseNote ? '<div class="tiny" style="margin-top:6px">إفراج: ' + esc(c.releaseNote) + '</div>' : "") +
  '</div>';

  if (dmg.length) {
    out += '<div class="card"><h3>معاينات الأضرار</h3>' + dmg.slice().reverse().map((d) =>
      '<div class="list-item"><div class="l">' + esc(sevLabel(d.severity)) + (d.parts.length ? " — " + esc(d.parts.join("، ")) : "") +
      '<span>' + esc(fmtDay(dayKey(new Date(d.at))) + " " + fmtTime(d.at)) + (d.note ? " · " + esc(d.note) : "") + '</span></div></div>'
    ).join("") + '</div>';
  }

  out += '<div class="card"><h3>سجل الحركة على الحاوية</h3>' +
    (moves.length ? '<div class="tl">' + moves.map((m) => {
      const meta = KIND_META[m.kind] || { label: m.kind, cls: "" };
      return '<div class="tli ' + meta.cls + '"><b>' + esc(meta.label) + '</b>' +
        '<div class="t">' + esc(fmtDay(dayKey(new Date(m.at))) + " " + fmtTime(m.at)) + (m.pos && m.pos.block ? " · " + esc(posShort(m.pos)) : "") + (m.from && m.from.block ? " (من " + esc(posShort(m.from)) + ")" : "") + '</div>' +
        (m.note ? '<p>' + esc(m.note) + '</p>' : "") + '</div>';
    }).join("") + '</div>' : '<div class="tiny">مفيش حركات مسجلة.</div>') +
  '</div>';

  out += '<button class="btn danger wide sm" data-action="del-c" data-id="' + c.id + '">حذف الحاوية من السجل</button>';
  return out;
}

function opBtn(kind, label, tone) {
  return '<button class="qbtn ' + (tone || "") + '" data-action="op" data-kind="' + kind + '" data-id="' + (ui.stack[ui.stack.length - 1] || {}).id + '">' +
    (ICONS[kind] || (kind === "load" ? ICONS.out : kind === "disch" ? ICONS.in : ICONS.edit)) + '<span>' + esc(label) + '</span></button>';
}

function kvi(label, val) {
  return '<div class="kvi"><span>' + esc(label) + '</span><b>' + esc(val || "—") + '</b></div>';
}

function typeLabel(t) {
  const m = TYPE_OPTS.find((x) => x[0] === t);
  return m ? m[1] : t || "";
}

function dirLabel(d) {
  const m = DIR_OPTS.find((x) => x[0] === d);
  return m ? m[1] : d || "";
}

function sevLabel(s) {
  const m = SEV_OPTS.find((x) => x[0] === s);
  return m ? m[1] : s || "";
}

/* ---------- الجرد ---------- */
function viewCount(block) {
  const b = findBlock(block);
  const list = state.containers.filter((c) => c.inYard && String(c.block) === String(block)).sort((x, y) => (Number(x.bay) - Number(y.bay)) || (Number(x.row) - Number(y.row)) || (Number(x.tier) - Number(y.tier)));
  const marks = (ui.count && ui.count.block === block) ? ui.count.marks : {};
  const done = Object.keys(marks).length;
  const missing = Object.keys(marks).filter((k) => marks[k] === "n").length;

  let out = '<div class="row" style="margin-bottom:12px"><button class="btn ghost sm" data-action="back">→ رجوع</button>' +
    '<span class="tiny" style="margin-right:auto">' + done + ' من ' + list.length + ' · ناقص ' + missing + '</span></div>';
  out += '<h2 style="font-size:17px;margin:0 0 4px">جرد بلوك ' + esc(block || "") + '</h2>';
  out += '<p class="tiny" style="margin:0 0 14px">علّم كل حاوية: لقيتها في مكانها ولا مش موجودة. الجرد بيسجل النتيجة في السجل ومش بيغيّر حالة أي حاوية لوحده.</p>';

  if (!list.length) return out + emptyBox("مفيش حاويات في البلوك ده", "ضيف حاويات الأول أو اختار بلوك تاني.");

  out += list.map((c) => {
    const m = marks[c.id];
    return '<div class="countrow"><div class="b"><span class="no">' + esc(c.no) + '</span>' +
      '<div class="st">' + esc(posShort(c)) + ' · ' + (c.status === "full" ? "مليانة" : "فاضية") + '</div></div>' +
      '<div class="sw"><button class="' + (m === "y" ? "on" : "") + '" data-action="mark" data-id="' + c.id + '" data-v="y">موجودة</button>' +
      '<button class="' + (m === "n" ? "on no" : "") + '" data-action="mark" data-id="' + c.id + '" data-v="n">مش موجودة</button></div></div>';
  }).join("");

  out += '<button class="btn wide" style="margin-top:14px" data-action="finish-count" data-name="' + esc(block) + '">حفظ نتيجة الجرد</button>';
  return out;
}

/* ===================== شيتات ===================== */

let form = null;

function sheetEl() { return document.getElementById("sheet"); }

function openSheet(html) {
  const s = sheetEl();
  s.innerHTML = '<div class="sheet">' + '<div class="handle"></div>' + html + '</div>';
  s.classList.remove("hidden");
  s.scrollTop = 0;
  const first = s.querySelector("input,textarea,select");
  if (first) setTimeout(() => { try { first.focus(); } catch (e) {} }, 120);
}

function closeSheet() {
  const s = sheetEl();
  s.classList.add("hidden");
  s.innerHTML = "";
  form = null;
}

function showToast(text, isErr) {
  const t = document.getElementById("toast");
  t.textContent = text;
  t.className = "toast" + (isErr ? " err" : "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = "toast hidden"; }, 3200);
}

function chipRow(field, opts, cur) {
  return '<div class="chips" data-field="' + field + '">' + opts.map((o) =>
    '<button class="chip' + (String(cur) === String(o[0]) ? " on" : "") + '" data-chip="' + field + '" data-v="' + esc(o[0]) + '">' + esc(o[1]) + '</button>'
  ).join("") + '</div>';
}

function blockSelect(cur, id, allowNone) {
  return '<select id="' + (id || "fBlock") + '">' +
    (allowNone ? '<option value=""' + (!cur ? " selected" : "") + '>— بدون موقع —</option>' : "") +
    state.settings.blocks.map((b) =>
    '<option value="' + esc(b.name) + '"' + (String(cur) === String(b.name) ? " selected" : "") + '>بلوك ' + esc(b.name) + '</option>'
  ).join("") + '</select>';
}

function posFields(d, prefix, allowNone) {
  const p = prefix == null ? "f" : prefix;
  return '<div class="f4">' +
    '<div class="field" style="margin:0"><label>باي</label><input id="' + p + 'Bay" type="number" inputmode="numeric" min="1" value="' + (d.bay || "") + '"></div>' +
    '<div class="field" style="margin:0"><label>صف</label><input id="' + p + 'Row" type="number" inputmode="numeric" min="1" value="' + (d.row || "") + '"></div>' +
    '<div class="field" style="margin:0"><label>رصة</label><input id="' + p + 'Tier" type="number" inputmode="numeric" min="1" value="' + (d.tier || "") + '"></div>' +
    '<div class="field" style="margin:0"><label>بلوك</label>' + blockSelect(d.block, p + "Block", allowNone) + '</div>' +
  '</div>';
}

/* ---------- فورم الحاوية ---------- */
function openContainerForm(id) {
  const c = id ? getC(id) : null;
  const first = state.settings.blocks[0] || { name: "" };
  const d = c ? JSON.parse(JSON.stringify(c)) : {
    no: "", size: "40", type: "GP", status: "full", dir: "import",
    line: "", bl: "", seal: "", weight: "", vessel: "", voyage: "", note: "",
    block: first.name, bay: "", row: "", tier: "", gateIn: true
  };
  form = { mode: c ? "edit" : "new", id: id || null, d: d };

  let html = '<h2>' + (c ? "تعديل حاوية" : "حاوية جديدة") + '</h2>' +
    '<p class="lead">' + (c ? "عدّل اللي محتاج تعديل. أي تغيير في الموقع بيتسجل كترحيل." : "اكتب رقم الحاوية وحدد مكانها في الساحة.") + '</p>';

  html += '<div class="field mono"><label>رقم الحاوية</label><input id="fNo" value="' + esc(d.no) + '" placeholder="MSCU1234567" maxlength="15" autocomplete="off" spellcheck="false"><div class="hint" id="noHint"></div></div>';

  html += '<div class="field"><label>الحجم</label>' + chipRow("size", SIZE_OPTS, d.size) + '</div>';
  html += '<div class="field"><label>النوع</label>' + chipRow("type", TYPE_OPTS, d.type) + '</div>';
  html += '<div class="field"><label>الحالة</label>' + chipRow("status", [["full", "مليانة"], ["empty", "فاضية"]], d.status) + '</div>';
  html += '<div class="field"><label>الاتجاه</label>' + chipRow("dir", DIR_OPTS, d.dir) + '</div>';

  html += '<div class="field"><label>الموقع في الساحة <span class="muted">(لو معروف)</span></label>' + posFields(d) + '<div class="hint" id="posHint"></div></div>';

  html += '<div class="f2">' +
    '<div class="field"><label>الخط</label><input id="fLine" value="' + esc(d.line) + '" placeholder="MSC / Maersk…"></div>' +
    '<div class="field"><label>رقم البوليصة</label><input id="fBl" value="' + esc(d.bl) + '" inputmode="text"></div>' +
    '<div class="field"><label>السيل</label><input id="fSeal" value="' + esc(d.seal) + '"></div>' +
    '<div class="field"><label>الوزن (طن)</label><input id="fWeight" value="' + esc(d.weight) + '" inputmode="decimal"></div>' +
    '<div class="field"><label>المركب</label><input id="fVessel" value="' + esc(d.vessel) + '"></div>' +
    '<div class="field"><label>الرحلة</label><input id="fVoyage" value="' + esc(d.voyage) + '"></div>' +
  '</div>';

  html += '<div class="field"><label>ملاحظات</label><textarea id="fNote">' + esc(d.note) + '</textarea></div>';

  if (!c) {
    html += '<div class="field"><label>تسجيل الدخول</label><div class="chips">' +
      '<button class="chip on" data-chip="gateIn" data-v="1">دخلت الساحة النهاردة</button>' +
      '<button class="chip" data-chip="gateIn" data-v="0">موجودة من قبل</button>' +
    '</div><div class="hint">لو «موجودة من قبل» هتتسجل كتسجيل بيانات، مش كدخول في حركة اليوم.</div></div>';
  }

  html += '<div class="actions"><button class="btn ghost" data-action="close-sheet">إلغاء</button>' +
    '<button class="btn" data-action="save-c">' + (c ? "حفظ التعديل" : "حفظ الحاوية") + '</button></div>';

  openSheet(html);
  updateFormHints();
}

function readForm() {
  const v = (id) => { const el = document.getElementById(id); return el ? el.value.trim() : ""; };
  const base = (form && form.d) || {};
  return {
    no: normNo(v("fNo")),
    size: base.size,
    type: base.type,
    status: base.status,
    dir: base.dir,
    line: v("fLine"),
    bl: v("fBl"),
    seal: v("fSeal"),
    weight: v("fWeight"),
    vessel: v("fVessel"),
    voyage: v("fVoyage"),
    note: v("fNote"),
    block: v("fBlock"),
    bay: numOrNull(v("fBay")),
    row: numOrNull(v("fRow")),
    tier: numOrNull(v("fTier")),
    gateIn: base.gateIn
  };
}

function updateFormHints() {
  if (!form) return;
  const d = readForm();
  const noHint = document.getElementById("noHint");
  if (noHint) {
    if (!d.no) {
      noHint.className = "hint";
      noHint.textContent = "٤ حروف + ٧ أرقام، زي MSCU1234567";
    } else {
      const chk = isoCheck(d.no);
      if (!/^[A-Z]{4}[0-9]{7}$/.test(d.no)) {
        noHint.className = "hint err";
        noHint.textContent = "الرقم مش على صيغة ISO 6346 (٤ حروف + ٧ أرقام). تقدر تكمل لو رقم الشركة مختلف.";
      } else if (chk && !chk.ok) {
        noHint.className = "hint err";
        noHint.textContent = "خانة التحقق غلط — المفروض تكون " + chk.expected + " بدل " + chk.actual + ". اتأكد من الرقم.";
      } else {
        noHint.className = "hint ok";
        noHint.textContent = "رقم سليم وخانة التحقق مطابقة.";
      }
      const dup = byNo(d.no).filter((x) => x.id !== (form.id || ""));
      if (dup.length) {
        noHint.className = "hint err";
        noHint.textContent = "الرقم ده مسجل بالفعل" + (dup[0].inYard ? " وفي الساحة" : " (خارج الساحة)") + ".";
      }
    }
  }
  const posHint = document.getElementById("posHint");
  if (posHint) {
    const anyPos = d.block || d.bay || d.row || d.tier;
    if (!anyPos) { posHint.className = "hint"; posHint.textContent = "سيبها فاضية لو الحاوية لسه ما نزلتش مكان."; }
    else if (!(d.block && d.bay && d.row && d.tier)) { posHint.className = "hint err"; posHint.textContent = "كمّل البلوك والباي والصف والرصة كلهم."; }
    else {
      const clash = slotTaken(d.block, d.bay, d.row, d.tier, form.id);
      if (clash) { posHint.className = "hint err"; posHint.textContent = "المكان ده فيه حاوية تانية: " + clash.no + " — غيّر الرصة أو رحّل التانية الأول."; }
      else { posHint.className = "hint ok"; posHint.textContent = "المكان فاضي وجاهز."; }
    }
  }
}

function saveContainerForm() {
  if (!form) return;
  const d = readForm();
  if (!d.no || d.no.length < 6) { showToast("اكتب رقم الحاوية", true); return; }
  const dup = byNo(d.no).filter((x) => x.id !== (form.id || ""));
  if (dup.length) { showToast("الرقم ده مسجل بالفعل: " + dup[0].no, true); return; }
  const hasAll = d.block && d.bay && d.row && d.tier;
  const hasSome = d.block || d.bay || d.row || d.tier;
  if (hasSome && !hasAll) { showToast("كمّل البلوك والباي والصف والرصة", true); return; }
  if (hasAll) {
    const clash = slotTaken(d.block, d.bay, d.row, d.tier, form.id);
    if (clash) { showToast("الرصة دي فيها " + clash.no + " — غيّر المكان", true); return; }
  }

  if (form.mode === "new") {
    const c = addContainer(d);
    closeSheet();
    showToast("اتسجلت " + c.no);
    ui.stack = [{ type: "container", id: c.id }];
    ui.query = "";
    render();
  } else {
    const before = getC(form.id);
    updateContainer(form.id, d);
    closeSheet();
    showToast("اتعدلت " + (before ? before.no : d.no));
    render();
  }
}

/* ---------- اختيار حاوية لعملية ---------- */
function openPicker(kind) {
  const meta = KIND_META[kind];
  const recent = state.containers.slice().sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)).slice(0, 40);
  let html = '<h2>' + esc(meta.label) + '</h2><p class="lead">اختار الحاوية الأول.</p>' +
    '<div class="search-box" style="margin-bottom:12px">' + ICONS.search +
    '<input id="pkQ" placeholder="رقم الحاوية…" autocomplete="off" autocapitalize="characters" spellcheck="false"></div>' +
    '<div id="pkList">' + (recent.length ? recent.map((c) =>
      '<button class="crow" data-action="pick-c" data-kind="' + kind + '" data-id="' + c.id + '">' +
        '<span class="main"><span class="no">' + esc(c.no) + '</span><span class="sub">' + esc(posShort(c)) + '</span></span>' +
        '<span class="side"><span class="badge ' + (c.inYard ? "ok" : "dim") + '">' + (c.inYard ? "في الساحة" : "خارج الساحة") + '</span></span>' +
      '</button>').join("") : emptyBox("مفيش حاويات مسجلة", "ضيف حاوية الأول من زر + فوق.")) + '</div>' +
    '<div class="actions"><button class="btn ghost" data-action="close-sheet">إلغاء</button></div>';
  openSheet(html);
  const q = document.getElementById("pkQ");
  if (q) {
    q.addEventListener("input", () => {
      const n = normNo(q.value);
      const list = state.containers.filter((c) => normNo(c.no).indexOf(n) !== -1).slice(0, 40);
      document.getElementById("pkList").innerHTML = list.length ? list.map((c) =>
        '<button class="crow" data-action="pick-c" data-kind="' + kind + '" data-id="' + c.id + '">' +
          '<span class="main"><span class="no">' + esc(c.no) + '</span><span class="sub">' + esc(posShort(c)) + '</span></span>' +
          '<span class="side"><span class="badge ' + (c.inYard ? "ok" : "dim") + '">' + (c.inYard ? "في الساحة" : "خارج الساحة") + '</span></span>' +
        '</button>').join("") : '<div class="tiny" style="padding:14px 2px">مفيش حاوية بالرقم ده.</div>';
    });
  }
}

/* ---------- عمليات ---------- */
function openOp(id, kind) {
  const c = getC(id);
  if (!c) return;
  if (kind === "edit") { openContainerForm(id); return; }
  if (kind === "rel") { openRelease(id); return; }
  if (kind === "insp") { openInspection(id); return; }
  if (kind === "out" || kind === "load") { openExit(id, kind); return; }
  openPositionOp(id, kind);
}

function openPositionOp(id, kind) {
  const c = getC(id);
  const meta = KIND_META[kind];
  const d = { block: c.block || (state.settings.blocks[0] || {}).name, bay: c.bay || "", row: c.row || "", tier: c.tier || "" };
  let lead = "";
  if (kind === "in") lead = "الحاوية هتدخل الساحة، وحدد مكانها لو معروف.";
  else if (kind === "disch") lead = "تنزيل الحاوية في الساحة من المركب أو العربية.";
  else if (kind === "move") lead = "ترحيل جوه الساحة من مكان لمكان. المكان القديم بيتسجل في السجل.";
  else lead = "حدد المكان.";

  const html = '<h2>' + esc(meta.label) + ' — ' + esc(c.no) + '</h2><p class="lead">' + lead + '</p>' +
    '<div class="field"><label>المكان</label>' + posFields(d, null, false) + '<div class="hint" id="posHint"></div></div>' +
    '<div class="field"><label>ملاحظة (اختياري)</label><input id="opNote" placeholder="مثال: نزلت من عربية النقل"></div>' +
    '<div class="actions"><button class="btn ghost" data-action="close-sheet">إلغاء</button>' +
    '<button class="btn" data-action="save-pos-op" data-kind="' + kind + '" data-id="' + id + '">تسجيل ' + esc(meta.label) + '</button></div>';
  openSheet(html);
  form = { mode: "op", id: id, kind: kind };
  updateFormHints();
}

function savePositionOp(id, kind) {
  const v = (x) => { const el = document.getElementById(x); return el ? el.value.trim() : ""; };
  const pos = { block: v("fBlock"), bay: numOrNull(v("fBay")), row: numOrNull(v("fRow")), tier: numOrNull(v("fTier")) };
  const note = v("opNote");
  if (!pos.block || !pos.bay || !pos.row || !pos.tier) { showToast("حدد البلوك والباي والصف والرصة", true); return; }
  const clash = slotTaken(pos.block, pos.bay, pos.row, pos.tier, id);
  if (clash) { showToast("الرصة دي فيها " + clash.no + " — غيّر المكان", true); return; }
  setPosition(id, pos, kind, note);
  closeSheet();
  showToast("اتسجلت " + KIND_META[kind].label);
  render();
}

function openExit(id, kind) {
  const c = getC(id);
  const meta = KIND_META[kind];
  const html = '<h2>' + esc(meta.label) + ' — ' + esc(c.no) + '</h2>' +
    '<p class="lead">' + (kind === "load" ? "الحاوية هتتحمّل وتخرج من الساحة." : "الحاوية هتتسلّم وتخرج من الساحة.") + ' مكانها الحالي: ' + esc(posShort(c)) + '</p>' +
    '<div class="field"><label>ملاحظة (اختياري)</label><input id="opNote" placeholder="' + (kind === "load" ? "رقم العربية أو الشحنة" : "اسم المستلم أو رقم التسليم") + '"></div>' +
    '<div class="actions"><button class="btn ghost" data-action="close-sheet">إلغاء</button>' +
    '<button class="btn" data-action="save-exit" data-kind="' + kind + '" data-id="' + id + '">تأكيد ' + esc(meta.label) + '</button></div>';
  openSheet(html);
}

function openRelease(id) {
  const c = getC(id);
  const html = '<h2>إفراج — ' + esc(c.no) + '</h2>' +
    '<p class="lead">' + (c.released ? "الحاوية دي مفرج عنها بالفعل. تقدر تسجل إفراج تاني لو فيه ملاحظة جديدة." : "تسجيل إن الحاوية اتفرج عنها (جمارك / جهة الإفراج).") + '</p>' +
    '<div class="field"><label>ملاحظة الإفراج</label><input id="opNote" placeholder="رقم الإفراج أو الجهة" value="' + esc(c.releaseNote || "") + '"></div>' +
    '<div class="actions"><button class="btn ghost" data-action="close-sheet">إلغاء</button>' +
    '<button class="btn" data-action="save-rel" data-id="' + id + '">تسجيل الإفراج</button></div>';
  openSheet(html);
}

let inspParts = [];

function openInspection(id) {
  const c = getC(id);
  inspParts = [];
  form = { mode: "insp", id: id, d: { sev: "low" } };
  const html = '<h2>معاينة أضرار — ' + esc(c.no) + '</h2>' +
    '<p class="lead">سجل اللي شفته على الحاوية. الملاحظة بتتحفظ في سجل الحاوية وبتظهر كتنبيه.</p>' +
    '<div class="field"><label>الحالة</label>' + chipRow("sev", SEV_OPTS, "low") + '</div>' +
    '<div class="field"><label>مكان الضرر</label><div class="chips" id="partsWrap">' + PART_OPTS.map((p) =>
      '<button class="chip" data-part="' + esc(p) + '">' + esc(p) + '</button>').join("") + '</div></div>' +
    '<div class="field"><label>وصف</label><textarea id="inspNote" placeholder="مثال: انبعاج في الباب الشمال، البويا مقشّرة"></textarea></div>' +
    '<div class="actions"><button class="btn ghost" data-action="close-sheet">إلغاء</button>' +
    '<button class="btn" data-action="save-insp" data-id="' + id + '">حفظ المعاينة</button></div>';
  openSheet(html);
}

function openBlockForm(index) {
  const b = index == null ? { name: "", bays: 15, rows: 6, tiers: 4 } : state.settings.blocks[index];
  const html = '<h2>' + (index == null ? "بلوك جديد" : "تعديل بلوك " + esc(b.name)) + '</h2>' +
    '<div class="field"><label>اسم/حرف البلوك</label><input id="bName" value="' + esc(b.name) + '" maxlength="6" placeholder="A"></div>' +
    '<div class="f2">' +
      '<div class="field"><label>عدد البايات</label><input id="bBays" type="number" min="1" max="99" value="' + b.bays + '"></div>' +
      '<div class="field"><label>عدد الصفوف</label><input id="bRows" type="number" min="1" max="99" value="' + b.rows + '"></div>' +
    '</div>' +
    '<div class="field"><label>عدد الرصص (الارتفاع)</label><input id="bTiers" type="number" min="1" max="12" value="' + b.tiers + '"></div>' +
    '<div class="actions"><button class="btn ghost" data-action="close-sheet">إلغاء</button>' +
    '<button class="btn" data-action="save-block" data-i="' + (index == null ? "" : index) + '">حفظ</button></div>';
  openSheet(html);
}

function openConfirm(text, cb) {
  const html = '<h2>تأكيد</h2><p class="lead">' + esc(text) + '</p>' +
    '<div class="actions"><button class="btn ghost" data-action="close-sheet">إلغاء</button>' +
    '<button class="btn danger" id="confirmYes">تمام</button></div>';
  openSheet(html);
  const btn = document.getElementById("confirmYes");
  if (btn) btn.addEventListener("click", () => { closeSheet(); cb(); });
}

/* ---------- نسخة احتياطية ---------- */
function backupJson() {
  return JSON.stringify({ app: "container-yard", v: STATE_VERSION, at: new Date().toISOString(), state: state });
}

function openBackupOut() {
  const json = backupJson();
  const html = '<h2>نسخة احتياطية</h2><p class="lead">انسخ النص ده واحفظه في واتساب أو الملاحظات. لو التطبيق اتمسح، ترجعه بالاسترجاع.</p>' +
    '<div class="field"><textarea id="bkText" readonly style="min-height:150px;font-size:11.5px;direction:ltr;text-align:left">' + esc(json) + '</textarea></div>' +
    '<div class="actions"><button class="btn ghost" data-action="close-sheet">إغلاق</button>' +
    '<button class="btn" id="copyBk">نسخ</button></div>';
  openSheet(html);
  const b = document.getElementById("copyBk");
  if (b) b.addEventListener("click", async () => {
    const ok = await copyText(json);
    if (ok) {
      state.settings.lastBackupAt = new Date().toISOString();
      saveState();
      closeSheet();
      showToast("النسخة اتنسخت — احفظها بره التطبيق");
      render();
    } else {
      showToast("مقدرتش أنسخ — علّم على النص وانسخه بإيدك", true);
    }
  });
}

function openBackupIn() {
  const html = '<h2>استرجاع نسخة</h2><p class="lead">الصق نص النسخة، أو اختار ملف. الاسترجاع بيلغي البيانات الحالية كلها.</p>' +
    '<div class="field"><textarea id="bkIn" placeholder="الصق النص هنا" style="min-height:130px;font-size:12px;direction:ltr;text-align:left"></textarea></div>' +
    '<div class="field"><label>أو من ملف</label><input id="bkFile" type="file" accept="application/json,.json,.txt"></div>' +
    '<div class="actions"><button class="btn ghost" data-action="close-sheet">إلغاء</button>' +
    '<button class="btn" data-action="do-restore">استرجاع</button></div>';
  openSheet(html);
  const f = document.getElementById("bkFile");
  if (f) f.addEventListener("change", () => {
    const file = f.files && f.files[0];
    if (!file) return;
    const r = new FileReader();
    r.onload = () => { const t = document.getElementById("bkIn"); if (t) t.value = String(r.result || ""); };
    r.readAsText(file);
  });
}

function restoreFromText(text) {
  let obj;
  try { obj = JSON.parse(text); } catch (e) { showToast("النص مش نسخة صالحة", true); return; }
  const st = obj && obj.state ? obj.state : obj;
  if (!st || !Array.isArray(st.containers)) { showToast("النص مش نسخة صالحة", true); return; }
  openConfirm("هيتم استبدال كل البيانات الحالية (" + state.containers.length + " حاوية) بالنسخة (" + st.containers.length + " حاوية).", () => {
    const keepSettings = state.settings;
    state = st;
    if (!state.settings) state.settings = keepSettings;
    if (!Array.isArray(state.moves)) state.moves = [];
    if (!Array.isArray(state.counts)) state.counts = [];
    if (!Array.isArray(state.settings.blocks) || !state.settings.blocks.length) state.settings.blocks = keepSettings.blocks;
    state.settings.lastBackupAt = state.settings.lastBackupAt || null;
    saveState();
    applyTheme();
    ui.stack = [];
    closeSheet();
    render();
    showToast("اترجعت النسخة: " + state.containers.length + " حاوية");
  });
}

async function copyText(t) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(t);
      return true;
    }
  } catch (e) {}
  try {
    const ta = document.createElement("textarea");
    ta.value = t;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch (e) { return false; }
}

/* ---------- جرد ---------- */
function startCount(block) {
  const list = state.containers.filter((c) => c.inYard && String(c.block) === String(block));
  if (!list.length) { showToast("مفيش حاويات مسجلة في بلوك " + block, true); return; }
  ui.count = { block: block, marks: {} };
  ui.stack = [{ type: "count", block: block }];
  render();
}

function finishCount(block) {
  const marks = (ui.count && ui.count.marks) || {};
  const list = state.containers.filter((c) => c.inYard && String(c.block) === String(block));
  const missing = list.filter((c) => marks[c.id] === "n").map((c) => c.no);
  const found = list.filter((c) => marks[c.id] === "y").length;
  const marked = Object.keys(marks).length;
  if (!marked) { showToast("علّم حاوية واحدة على الأقل", true); return; }
  const rec = { id: uid("cnt"), at: new Date().toISOString(), dateKey: dayKey(), block: block, total: list.length, found: found, missing: missing, marked: marked };
  state.counts.push(rec);
  saveState();
  ui.count = null;
  ui.stack = [];
  render();
  showToast("اتحفظ الجرد: " + found + " موجودة" + (missing.length ? " · " + missing.length + " ناقصة" : " · كله موجود"));
}

/* ===================== أحداث ===================== */

function applyTheme() {
  document.documentElement.dataset.theme = state.settings.theme === "light" ? "light" : "dark";
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", state.settings.theme === "light" ? "#eef3f6" : "#0a1622");
}

document.addEventListener("click", (e) => {
  const tab = e.target.closest(".tab");
  if (tab) {
    ui.tab = tab.dataset.tab;
    ui.stack = [];
    ui.cell = null;
    render();
    window.scrollTo(0, 0);
    return;
  }

  const chip = e.target.closest("[data-chip]");
  if (chip && form) {
    const field = chip.dataset.chip;
    const v = chip.dataset.v;
    form.d[field] = field === "gateIn" ? v === "1" : v;
    chip.parentElement.querySelectorAll("[data-chip]").forEach((x) => x.classList.toggle("on", x === chip));
    if (field === "status" || field === "size" || field === "type" || field === "dir") form.d[field] = v;
    return;
  }

  const part = e.target.closest("[data-part]");
  if (part) {
    const p = part.dataset.part;
    const i = inspParts.indexOf(p);
    if (i === -1) inspParts.push(p); else inspParts.splice(i, 1);
    part.classList.toggle("on");
    return;
  }

  const el = e.target.closest("[data-action]");
  if (!el) {
    if (e.target.id === "sheet") closeSheet();
    return;
  }
  const a = el.dataset.action;

  if (a === "close-sheet") { closeSheet(); return; }
  if (a === "new-container") { openContainerForm(null); return; }
  if (a === "open-c") { ui.stack = [{ type: "container", id: el.dataset.id }]; render(); window.scrollTo(0, 0); return; }
  if (a === "back") {
    if (ui.stack.length) { ui.stack.pop(); if (!ui.stack.length && ui.count) ui.count = null; }
    render();
    return;
  }
  if (a === "clear-q") { ui.query = ""; render(); const q = document.getElementById("q"); if (q) q.focus(); return; }
  if (a === "start-op") {
    if (el.dataset.kind === "count") {
      ui.tab = "yard";
      ui.stack = [];
      render();
      showToast("اختار البلوك واضغط «ابدأ جرد»");
      return;
    }
    openPicker(el.dataset.kind);
    return;
  }
  if (a === "pick-c") { const id = el.dataset.id; const kind = el.dataset.kind; closeSheet(); setTimeout(() => openOp(id, kind), 60); return; }
  if (a === "op") { openOp(el.dataset.id, el.dataset.kind); return; }
  if (a === "save-c") { saveContainerForm(); return; }
  if (a === "save-pos-op") { savePositionOp(el.dataset.id, el.dataset.kind); return; }
  if (a === "save-exit") {
    const id = el.dataset.id, kind = el.dataset.kind;
    const note = (document.getElementById("opNote") || {}).value || "";
    gateOut(id, kind, note.trim());
    closeSheet();
    showToast("اتسجلت " + KIND_META[kind].label);
    render();
    return;
  }
  if (a === "save-rel") {
    const id = el.dataset.id;
    const note = (document.getElementById("opNote") || {}).value || "";
    setRelease(id, note.trim());
    closeSheet();
    showToast("اتسجل الإفراج");
    render();
    return;
  }
  if (a === "save-insp") {
    const id = el.dataset.id;
    const note = (document.getElementById("inspNote") || {}).value || "";
    const sev = (form && form.d && form.d.sev) || "low";
    addInspection(id, { severity: sev, parts: inspParts.slice(), note: note.trim() });
    closeSheet();
    showToast("اتحفظت المعاينة");
    render();
    return;
  }
  if (a === "del-c") {
    const id = el.dataset.id;
    const c = getC(id);
    openConfirm("حذف " + (c ? c.no : "") + " من السجل؟ الحركات القديمة بتفضل في سجل الحركة.", () => {
      removeContainer(id);
      ui.stack = [];
      render();
      showToast("اتشالت من السجل");
    });
    return;
  }
  if (a === "pick-block") { ui.block = el.dataset.name; ui.cell = null; render(); return; }
  if (a === "open-cell") {
    const bay = Number(el.dataset.bay), row = Number(el.dataset.row);
    if (ui.cell && ui.cell.bay === bay && ui.cell.row === row) ui.cell = null;
    else ui.cell = { bay: bay, row: row };
    render();
    const lst = document.getElementById("cellList");
    if (lst && lst.scrollIntoView) setTimeout(() => { try { lst.scrollIntoView({ block: "start", behavior: "smooth" }); } catch (e) {} }, 60);
    return;
  }
  if (a === "day-prev") { const d = new Date(ui.movesDate); d.setDate(d.getDate() - 1); ui.movesDate = dayKey(d); render(); return; }
  if (a === "day-next") { const d = new Date(ui.movesDate); d.setDate(d.getDate() + 1); const k = dayKey(d); if (k <= dayKey()) { ui.movesDate = k; render(); } return; }
  if (a === "move-filter") { ui.moveFilter = el.dataset.f; render(); return; }
  if (a === "theme") { state.settings.theme = el.dataset.v; saveState(); applyTheme(); render(); return; }
  if (a === "save-name") {
    const v = (document.getElementById("setName") || {}).value || "";
    state.settings.yardName = v.trim() || "الساحة";
    saveState();
    showToast("اتحفظ الاسم");
    render();
    return;
  }
  if (a === "add-block") { openBlockForm(null); return; }
  if (a === "edit-block") { openBlockForm(Number(el.dataset.i)); return; }
  if (a === "del-block") {
    const i = Number(el.dataset.i);
    const b = state.settings.blocks[i];
    const used = blockCount(b.name);
    if (used) { showToast("بلوك " + b.name + " فيه " + used + " حاوية — انقلها الأول", true); return; }
    openConfirm("حذف بلوك " + b.name + "؟", () => {
      state.settings.blocks.splice(i, 1);
      if (!state.settings.blocks.length) state.settings.blocks = [{ name: "A", bays: 15, rows: 6, tiers: 4 }];
      if (ui.block === b.name) ui.block = state.settings.blocks[0].name;
      saveState();
      closeSheet();
      render();
    });
    return;
  }
  if (a === "save-block") {
    const name = ((document.getElementById("bName") || {}).value || "").trim().toUpperCase();
    const bays = numOrNull((document.getElementById("bBays") || {}).value);
    const rows = numOrNull((document.getElementById("bRows") || {}).value);
    const tiers = numOrNull((document.getElementById("bTiers") || {}).value);
    if (!name) { showToast("اكتب اسم البلوك", true); return; }
    if (!bays || !rows || !tiers) { showToast("اكتب الأرقام كلها", true); return; }
    const idx = el.dataset.i === "" ? null : Number(el.dataset.i);
    const dup = state.settings.blocks.find((x, i) => x.name === name && i !== idx);
    if (dup) { showToast("فيه بلوك بالاسم ده", true); return; }
    if (idx == null) {
      state.settings.blocks.push({ name: name, bays: bays, rows: rows, tiers: tiers });
      ui.block = name;
    } else {
      const old = state.settings.blocks[idx];
      state.settings.blocks[idx] = { name: name, bays: bays, rows: rows, tiers: tiers };
      if (old.name !== name) {
        state.containers.forEach((c) => { if (String(c.block) === String(old.name)) c.block = name; });
        if (ui.block === old.name) ui.block = name;
      }
    }
    saveState();
    closeSheet();
    render();
    showToast("اتحفظ البلوك");
    return;
  }
  if (a === "backup-out") { openBackupOut(); return; }
  if (a === "backup-in") { openBackupIn(); return; }
  if (a === "do-restore") {
    const t = ((document.getElementById("bkIn") || {}).value || "").trim();
    if (!t) { showToast("الصق نص النسخة الأول", true); return; }
    restoreFromText(t);
    return;
  }
  if (a === "start-count") { startCount(el.dataset.name); return; }
  if (a === "mark") {
    if (!ui.count) return;
    const id = el.dataset.id, v = el.dataset.v;
    if (ui.count.marks[id] === v) delete ui.count.marks[id]; else ui.count.marks[id] = v;
    render();
    return;
  }
  if (a === "finish-count") { finishCount(el.dataset.name); return; }
});

document.addEventListener("input", (e) => {
  const t = e.target;
  if (t.id === "q") {
    ui.query = t.value;
    const res = document.getElementById("res");
    if (res) res.innerHTML = resultsHtml();
    const x = document.querySelector(".search-box .x");
    if (x) x.classList.toggle("hidden", !t.value);
    return;
  }
  if (form && (t.id === "fNo" || t.id === "fBay" || t.id === "fRow" || t.id === "fTier" || t.id === "fBlock")) updateFormHints();
});

document.addEventListener("change", (e) => {
  if (form && ["fBlock", "fBay", "fRow", "fTier"].indexOf(e.target.id) !== -1) updateFormHints();
});

window.__yardBack = function () {
  const s = sheetEl();
  if (s && !s.classList.contains("hidden")) { closeSheet(); return true; }
  if (ui.stack.length) { ui.stack.pop(); if (!ui.stack.length) ui.count = null; render(); return true; }
  if (ui.tab !== "search") { ui.tab = "search"; render(); return true; }
  return false;
};

/* ===================== بداية ===================== */
state = loadState();
ui.block = (state.settings.blocks[0] || {}).name || null;
applyTheme();
prune();
render();
