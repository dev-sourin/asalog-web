// あさログ v2（Web版）
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm";
import * as CFG from "../config.js";
const { SUPABASE_URL, SUPABASE_ANON_KEY } = CFG;
const GOOGLE_CLIENT_ID = String(CFG.GOOGLE_CLIENT_ID || "").trim();

// ---------- helpers ----------
const $ = (s) => document.querySelector(s);
const setText = (s, v) => { const e = $(s); if (e) e.textContent = v; };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const svgUse = (id, cls) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); if (cls) s.setAttribute("class", cls); const u = document.createElementNS("http://www.w3.org/2000/svg", "use"); u.setAttribute("href", "#" + id); s.appendChild(u); return s; };
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toMin = (t) => { if (!/^\d{1,2}:\d{2}$/.test(t || "")) return null; const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const fromMin = (m) => { m = ((Math.round(m) % 1440) + 1440) % 1440; return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; };
const fmtDur = (min) => min == null ? "–" : `${Math.floor(min / 60)}時間${pad(min % 60)}分`;
const fmtClock = (min) => { if (min == null) return "–"; min = ((Math.round(min) % 1440) + 1440) % 1440; return `${Math.floor(min / 60)}:${pad(min % 60)}`; };
const sleepMinutes = (bed, wake) => { const b = toMin(bed), w = toMin(wake); if (b == null || w == null) return null; let d = w - b; if (d <= 0) d += 1440; return d; };
const WIN_START = 21 * 60, WIN_LEN = 14 * 60;
const pos = (t) => { const m = toMin(t); if (m == null) return null; return (((m - WIN_START) % 1440) + 1440) % 1440; };
const pct = (p) => Math.max(0, Math.min(100, (p / WIN_LEN) * 100));
const WEEK = ["日", "月", "火", "水", "木", "金", "土"];
const dayLabel = (s) => { const [y, m, d] = s.split("-").map(Number); const dt = new Date(y, m - 1, d); return `${m}月${d}日（${WEEK[dt.getDay()]}）`; };
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const normTime = (t) => /^\d{1,2}:\d{2}$/.test(t || "") ? t.padStart(5, "0") : "";
const errText = (e) => (e && (e.message || e.error_description)) || "通信に失敗しました";
const vibrate = (ms) => { try { navigator.vibrate && navigator.vibrate(ms); } catch {} };
const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let toastTimer = null;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("on");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("on"), 2600);
}

// ---------- option sets ----------
const MAKERS = [["self", "自分"], ["family", "家族"], ["partner", "パートナー"], ["mate", "友人・同居人"], ["shop", "お店・外食"], ["bought", "買ったもの"], ["other", "その他"]];
const MAKER_LABEL = { self: "自分で作った", family: "家族がつくった", partner: "パートナーがつくった", mate: "友人・同居人がつくった", shop: "お店・外食", bought: "買ったもの", other: "その他" };
const MAKER_COLOR = { self: "var(--yolk)", family: "#E07B5A", partner: "#C46BA5", mate: "#5AA6A0", shop: "var(--night)", bought: "#8A93A6", other: "#C9CED8" };
const TAG_GROUPS = [
  ["主食", ["ごはん", "パン", "おにぎり", "麺", "シリアル", "グラノーラ", "オートミール"]],
  ["おかず", ["卵", "納豆", "魚", "肉", "豆腐", "サラダ", "野菜", "味噌汁", "スープ", "漬物"]],
  ["そのほか", ["ヨーグルト", "フルーツ", "チーズ", "甘いもの"]],
  ["飲みもの", ["コーヒー", "紅茶", "緑茶", "牛乳", "豆乳", "ジュース", "スムージー", "プロテイン"]],
  ["スタイル", ["和食", "洋食", "中華", "作り置き", "時短", "残りもの"]],
];
const BALANCE = [["staple", "主食"], ["main", "主菜"], ["side", "副菜・野菜"], ["soup", "汁物"], ["fruit", "果物"], ["dairy", "乳製品"]];
const BAL_LABEL = Object.fromEntries(BALANCE);
const FEELS = [["5", "とてもすっきり"], ["4", "すっきり"], ["3", "ふつう"], ["2", "ねむい"], ["1", "とてもねむい"]];
const PLACES = [["home", "自宅"], ["work", "職場・学校"], ["cafe", "カフェ・お店"], ["move", "移動中"], ["other", "その他"]];
const WITHS = [["alone", "ひとり"], ["family", "家族"], ["partner", "パートナー"], ["friend", "友人"], ["colleague", "同僚・仲間"]];
const DURS = [["lt5", "5分未満"], ["5-15", "5〜15分"], ["15-30", "15〜30分"], ["gt30", "30分以上"]];
const SATS = [["1", "★1"], ["2", "★2"], ["3", "★3"], ["4", "★4"], ["5", "★5"]];
const MOODS = [["genki", "元気"], ["calm", "おだやか"], ["normal", "ふつう"], ["tired", "疲れぎみ"], ["rush", "バタバタ"]];
const LBL = (list) => Object.fromEntries(list);
const FEEL_LABEL = LBL(FEELS), PLACE_LABEL = LBL(PLACES), WITH_LABEL = LBL(WITHS), DUR_LABEL = LBL(DURS), MOOD_LABEL = LBL(MOODS);
const COLORS = ["#E07B5A", "#F2AE1C", "#6BAF5B", "#3FA3A0", "#4E7BD1", "#8467C9", "#C46BA5", "#6A7386"];
const STATUS_LABEL = { active: "参加中", pending: "承認待ち", blocked: "停止中", owner: "管理者" };

// ---------- あさタイプ ----------
const TYPES = {
  EFS: { emoji: "👨‍🍳", name: "朝の司令塔", catch: "一日の成功は、朝食から。", desc: "早起きも、充実した朝食も、規則正しい生活もお手のもの。自分なりの朝のルーティンを持ち、一日のスタートを大切にするタイプです。", say: "朝のうちにやっておこう", strong: "計画性", weak: "予定外の出来事", foods: "🍚 🐟 🥚 🥗 🍵", grad: ["#FFB020", "#FF5A3D"] },
  EFW: { emoji: "🧑‍🌾", name: "朝市の冒険家", catch: "今日の朝は、今日決める。", desc: "朝からしっかり食べたいけれど、毎日同じ時間に縛られるのは少し苦手。早い時間から活動しながら、その日の気分も大切にするタイプです。", say: "今日は何を食べようかな", strong: "好奇心", weak: "気分に左右されがち", foods: "🥖 🍳 🥓 🍎 🥛", grad: ["#FF8A3D", "#FF3D7F"] },
  ELS: { emoji: "🏃", name: "早朝の合理主義者", catch: "最小限の朝食で、最大限の一日を。", desc: "決まった時間に起きて、さっと朝食を済ませる。朝の時間を有効活用したい、効率重視のスマートなタイプです。", say: "朝の5分は大きい", strong: "効率性", weak: "余白を忘れがち", foods: "🍞 ☕", grad: ["#2EA8FF", "#6C63FF"] },
  ELW: { emoji: "🐦", name: "気ままな早起き鳥", catch: "朝の自由時間は、誰にも譲れない。", desc: "早起きだけれど、決まったルーティンにはこだわらない。軽めの朝食とともに、その日ならではの朝の時間を楽しむタイプです。", say: "せっかく早く起きたし", strong: "身軽さ", weak: "時間を忘れがち", foods: "🍌 🥛", grad: ["#18C29C", "#2EA8FF"] },
  NFS: { emoji: "🥞", name: "ブランチの職人", catch: "朝はゆっくり、食事は丁寧に。", desc: "朝のスタートは少し遅め。それでも自分の生活リズムを守りながら、充実した朝食を楽しむタイプです。", say: "ちゃんと食べてから出よう", strong: "自分のペースを守れる", weak: "早朝の集合", foods: "🍞 🍳 🥗 🥓 ☕", grad: ["#8B5CF6", "#FF3D7F"] },
  NFW: { emoji: "🥐", name: "休日の美食家", catch: "毎朝が、ちょっとしたバカンス。", desc: "起きる時間は日によってさまざま。それでも朝食にはしっかり満足感を求める、朝の楽しみを大切にするタイプです。", say: "せっかくだから、おいしいものを", strong: "楽しみを見つける力", weak: "朝と昼の境界線", foods: "🥐 🍳 🍓 🥗 🧃", grad: ["#A855F7", "#FF8A3D"] },
  NLS: { emoji: "☕", name: "静かなミニマリスト", catch: "いつもの時間、いつもの一杯。", desc: "少し遅めの決まった時間に、シンプルな朝食で一日を始める。自分にとって心地よい朝のかたちを知っているタイプです。", say: "いつものでいい", strong: "継続力", weak: "急な予定変更", foods: "☕ 🥐", grad: ["#4F46E5", "#8B5CF6"] },
  NLW: { emoji: "🦥", name: "まどろみの自由人", catch: "世界が動き出しても、私は私。", desc: "起きる時間も朝食も、その日の自分に合わせたい。必要なものだけを取り入れながら、マイペースに一日を始めるタイプです。", say: "あと5分だけ", strong: "柔軟性", weak: "スヌーズボタン", foods: "🥛 🍌", grad: ["#6366F1", "#C084FC"] },
};
// each axis: the first label is the side its percentage measures
const AXES = [
  { key: "E", icon: "🌅", title: "朝の始まり", pos: "早起き型", neg: "ゆっくり型", posCode: "E", negCode: "N", th: 50 },
  { key: "F", icon: "🍳", title: "朝食スタイル", pos: "充実型", neg: "シンプル型", posCode: "F", negCode: "L", th: 50 },
  { key: "S", icon: "🕰️", title: "生活リズム", pos: "安定型", neg: "自由型", posCode: "S", negCode: "W", th: 70 },
];
const BONUS_AXIS = { key: "R", icon: "🔁", title: "朝食の変化", pos: "定番型", neg: "変化型", th: 50 };
const TYPE_MIN = 7;
const EARLY_LINE = 7 * 60 + 30;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const median = (arr) => { const a = arr.slice().sort((x, y) => x - y); const m = Math.floor(a.length / 2); return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
// wake-up time if recorded; otherwise breakfast time, then the time of posting (morning only) as a stand-in
function morningInfo(p) {
  const w = toMin(p.wake); if (w != null) return { m: w, proxy: false };
  const b = toMin(p.bft); if (b != null) return { m: b, proxy: true };
  if (p.created_at && p.date) { const d = new Date(p.created_at); if (ymd(d) === p.date) { const m = d.getHours() * 60 + d.getMinutes(); if (m >= 4 * 60 && m < 12 * 60) return { m, proxy: true }; } }
  return null;
}
function morningMin(p) { const i = morningInfo(p); return i ? i.m : null; }
const categoriesOf = (p) => p.skipped ? 0 : (p.balance || []).filter(Boolean).length;
function computeType(list) {
  const since = new Date(); since.setDate(since.getDate() - 29); const key = ymd(since);
  const recent = list.filter(p => p.date >= key);
  const timed = recent.map(morningInfo).filter(Boolean);
  if (recent.length < TYPE_MIN || timed.length < TYPE_MIN) return { ready: false, have: Math.min(recent.length, timed.length), need: TYPE_MIN };
  const ms = timed.map(t => t.m);
  // ① share of days started before 7:30
  const E = Math.round(ms.filter(m => m < EARLY_LINE).length / ms.length * 100);
  // ② share of days with 3+ food groups (drinks don't count, no breakfast = 0)
  const F = Math.round(recent.filter(p => categoriesOf(p) >= 3).length / recent.length * 100);
  // ③ share of days within ±45 min of the usual (median) time
  const med = median(ms);
  const S = Math.round(ms.filter(m => Math.abs(m - med) <= 45).length / ms.length * 100);
  // bonus: how often breakfast looks like the usual one (Jaccard ≥ 0.6 with the most common set)
  const sets = recent.filter(p => !p.skipped && (p.tags || []).length).map(p => [...new Set(p.tags)].sort());
  let R = null;
  if (sets.length >= 3) {
    const counts = {}; sets.forEach(x => { const k = x.join("|"); counts[k] = (counts[k] || 0) + 1; });
    const mode = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0].split("|");
    const jac = (a, b) => { const A = new Set(a), Bs = new Set(b); const inter = [...A].filter(x => Bs.has(x)).length; return inter / new Set([...a, ...b]).size; };
    R = Math.round(sets.filter(x => jac(x, mode) >= 0.6).length / sets.length * 100);
  }
  const code = (E >= 50 ? "E" : "N") + (F >= 50 ? "F" : "L") + (S >= 70 ? "S" : "W");
  const foodCount = {}; recent.forEach(p => (p.tags || []).forEach(t => { foodCount[t] = (foodCount[t] || 0) + 1; }));
  const topFood = Object.entries(foodCount).sort((a, b) => b[1] - a[1])[0];
  const wakes = recent.map(p => toMin(p.wake)).filter(v => v != null);
  return {
    ready: true, code, n: recent.length, pct: { E, F, S, R },
    stats: { wakeMedian: wakes.length ? median(wakes) : null, morningMedian: med, avgCats: recent.reduce((a, p) => a + categoriesOf(p), 0) / recent.length, topFood: topFood ? topFood[0] : "", proxyDays: timed.filter(t => t.proxy).length },
  };
}
// survey answers → predicted type (same scales as above, 0–100)
const SURVEY = [
  { id: "wake", q: "平日は、だいたい何時に起きる？", opts: [["〜6時前", 100], ["6時台", 80], ["7時〜7時半", 60], ["7時半〜8時台", 25], ["9時以降", 5]] },
  { id: "alarm", q: "朝の目覚めは？", opts: [["目覚ましなしで起きられる", 15], ["目覚まし1回で起きる", 0], ["二度寝・スヌーズしがち", -15]] },
  { id: "steady", q: "起きる時間は、毎日そろっている？", opts: [["ほぼ毎日同じ", 90], ["30分くらいずれる", 75], ["1時間くらいずれる", 40], ["日によってバラバラ", 10]] },
  { id: "amount", q: "朝ごはんは、どのくらい食べる？", opts: [["ほぼ毎日しっかり", 85], ["毎日、軽めに", 30], ["食べたり食べなかったり", 25], ["ほとんど食べない", 5]] },
  { id: "style", q: "いつもの朝ごはんに近いのは？", opts: [["🍚 ごはん・おかず・汁物", 95], ["🍞 パン・卵・サラダ", 85], ["🍙 パンかおにぎりだけ", 25], ["🍌 果物やヨーグルトだけ", 20], ["☕ 飲みものだけ", 0]] },
  { id: "menu", q: "朝ごはんのメニューは？", opts: [["だいたい毎日同じ", 90], ["いくつかを順番に", 50], ["毎日ちがうものを", 10]] },
  { id: "maker", q: "朝ごはんは、だれが用意することが多い？", opts: [["🧑‍🍳 自分", "self"], ["🏠 家族・同居人", "family"], ["🍽️ お店・外食", "shop"], ["🛒 買ったもの", "bought"]] },
];
function surveyType(ans) {
  const v = (id) => { const q = SURVEY.find(x => x.id === id); const o = q && q.opts[ans[id]]; return o ? o[1] : null; };
  if (v("wake") == null || v("steady") == null || v("amount") == null || v("style") == null) return null;
  const E = clamp(Math.round(v("wake") + (v("alarm") || 0)), 0, 100);
  const F = Math.round((v("amount") + v("style")) / 2);
  const S = v("steady");
  const R = v("menu");
  return { code: (E >= 50 ? "E" : "N") + (F >= 50 ? "F" : "L") + (S >= 70 ? "S" : "W"), pct: { E, F, S, R } };
}
const typeGrad = (code) => { const t = TYPES[code]; return t ? `linear-gradient(140deg, ${t.grad[0]}, ${t.grad[1]})` : "var(--brand)"; };

// ---------- simple choice groups (record details) ----------
const MAKER_CHOICES = [["self", "自分", "🧑‍🍳"], ["family", "家族・同居人", "🏠"], ["shop", "お店・外食", "🍽️"], ["bought", "買ったもの", "🛒"]];
const BAL_CHOICES = [["staple", "ごはん・パン", "🍚"], ["main", "おかず", "🐟"], ["side", "野菜", "🥗"], ["soup", "汁物", "🥣"], ["fruit", "果物", "🍎"], ["dairy", "乳製品", "🥛"]];
const FEEL_CHOICES = [["4", "すっきり", "😊"], ["3", "ふつう", "🙂"], ["2", "ねむい", "😪"]];
function choiceGroup(box, options, multi, onChange) {
  const sel = new Set();
  options.forEach(([v, l, emo]) => {
    const b = el("button", "choice"); b.type = "button"; b.dataset.v = v; b.setAttribute("aria-pressed", "false");
    b.append(el("span", "emo", emo), el("span", null, l));
    b.addEventListener("click", () => { if (multi) { sel.has(v) ? sel.delete(v) : sel.add(v); } else { const had = sel.has(v); sel.clear(); if (!had) sel.add(v); } sync(); vibrate(8); onChange && onChange(v, sel.has(v)); });
    box.appendChild(b);
  });
  function sync() { box.querySelectorAll(".choice").forEach(b => b.setAttribute("aria-pressed", String(sel.has(b.dataset.v)))); }
  return { get: () => multi ? [...sel] : ([...sel][0] || ""), set(v) { sel.clear(); (Array.isArray(v) ? v : (v ? [v] : [])).forEach(x => { if (options.some(o => o[0] === x)) sel.add(x); }); sync(); } };
}
const G = {
  maker: choiceGroup($("#g-maker"), MAKER_CHOICES, false, () => updateDetailSummary()),
  food: choiceGroup($("#g-food"), [], true),
  feel: choiceGroup($("#g-feel"), FEEL_CHOICES, false, () => updateDetailSummary()),
};
BAL_CHOICES.forEach(([k, l]) => { BAL_LABEL[k] = l; });
// "what did you eat": everyday breakfast items; each one also tells which food group it counts for
const FOODS = [
  ["ごはん", "🍚", "staple"], ["パン", "🍞", "staple"], ["おにぎり", "🍙", "staple"], ["シリアル", "🥣", "staple"],
  ["卵", "🍳", "main"], ["納豆", "🫘", "main"], ["魚", "🐟", "main"], ["ハム", "🥓", "main"],
  ["サラダ", "🥗", "side"], ["みそ汁", "🍲", "soup"], ["ヨーグルト", "🍨", "dairy"], ["フルーツ", "🍎", "fruit"],
  ["牛乳", "🥛", "dairy"], ["コーヒー", "☕", ""], ["なし", "🚫", ""], ["その他", "✏️", ""],
];
const NONE = "なし";
const FOOD_NAMES = FOODS.map(f => f[0]).filter(n => n !== "その他" && n !== NONE);
// "なし" (didn't eat) can't be combined with anything else
G.food = choiceGroup($("#g-food"), FOODS.map(([n, e]) => [n, n, e]), true, (v, on) => {
  if (v === NONE && on) G.food.set([NONE]);
  else if (on && G.food.get().includes(NONE)) G.food.set(G.food.get().filter(x => x !== NONE));
  skipped = G.food.get().includes(NONE);
  $("#menu-other").hidden = !G.food.get().includes("その他"); if (v === "その他" && on) $("#menu-other").focus();
  syncForm();
});
const balanceOf = (items) => [...new Set(items.map(n => (FOODS.find(f => f[0] === n) || [])[2]).filter(Boolean))];
MAKER_LABEL.family = "家族・同居人がつくった";

// ---------- state ----------
let sb = null, session = null, uid = null, me = null;
let config = { approval: "auto", group_name: "", welcome: "" };
let profiles = {}, posts = [], likes = {}, photoUrls = {}, myPosts = [];
let feedLimit = 60, feedHasMore = false;
let photoBlob = null, photoPreview = null, photoRemoved = false, editing = null;
let joinColor = COLORS[0], joinMode = "join";
let myType = null;
let favorites = [], favAvailable = true;
const isAdmin = () => !!(me && me.role === "admin" && me.status === "active");
const todayKey = () => ymd(new Date());

// ---------- views ----------
const APP_VIEWS = ["home", "me", "admin", "types", "notices"];
let currentView = "gate";
function show(view) {
  if (APP_VIEWS.includes(view) && !(me && me.status === "active")) view = "gate";
  if (view === "admin" && !isAdmin()) view = "home";
  currentView = view;
  $("#nav").hidden = !APP_VIEWS.includes(view);
  document.querySelectorAll("#nav [data-view]").forEach(b => { if (b.dataset.view === view) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
  document.querySelectorAll("section.view").forEach(s => s.classList.toggle("on", s.id === "view-" + view));
  if (view === "me") renderMe();
  if (view === "admin") loadAdmin();
  if (view === "types") renderTypesList();
  if (view === "notices") renderNotices();
  window.scrollTo(0, 0);
}
document.querySelectorAll("#nav [data-view]").forEach(b => b.addEventListener("click", () => { vibrate(6); show(b.dataset.view); }));
$("#nav-plus").addEventListener("click", () => { vibrate(10); openSheet(); });
function setGate(title, text, extra) {
  show("gate");
  document.querySelectorAll("#view-gate .skel").forEach(s => s.hidden = !!title);
  $("#gate-msg").hidden = !title;
  setText("#gate-title", title || ""); setText("#gate-text", text || "");
  $("#gate-extra").replaceChildren(...(extra ? [extra] : []));
}

$("#today").textContent = dayLabel(todayKey());

// ---------- boot ----------
async function boot() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    setGate("初期設定が必要です", "config.js に Supabase の URL と anon key を書き込んでください。", el("div", "setup-code", 'export const SUPABASE_URL = "https://xxxx.supabase.co";\nexport const SUPABASE_ANON_KEY = "sb_publishable_...";'));
    return;
  }
  let baseUrl = SUPABASE_URL.trim(); try { baseUrl = new URL(baseUrl).origin; } catch {}
  sb = createClient(baseUrl, SUPABASE_ANON_KEY.trim(), { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  sb.auth.onAuthStateChange((event, s) => {
    if (event === "PASSWORD_RECOVERY") { session = s; show("newpass"); return; }
    if (event === "SIGNED_OUT") { session = null; uid = null; me = null; try { sessionStorage.removeItem(A2HS_SHOWN); } catch {} show("auth"); return; }
    if (event === "SIGNED_IN" && s && (!session || session.user.id !== s.user.id)) { session = s; uid = s.user.id; setTimeout(enter, 0); }
  });
  const { data } = await sb.auth.getSession();
  if (uid) return;
  session = data.session;
  if (location.hash.includes("type=recovery")) return;
  if (!session) { show("auth"); return; }
  uid = session.user.id;
  enter();
}

let myPrivate = { affiliation: "", university: "" };
const AFF_LABEL = { student: "大学生", worker: "社会人", other: "その他" };
function syncAff() { $("#j-uni-box").hidden = !$("#jaff-student").checked; if (!$("#j-uni-box").hidden && joinMode !== "edit" && !$("#j-uni").value) setTimeout(() => $("#j-uni").focus(), 50); }
document.querySelectorAll('input[name=jaff]').forEach(r => r.addEventListener("change", syncAff));
let entering = null;
function enter() {
  if (entering) return entering;
  entering = enterOnce().finally(() => { entering = null; });
  return entering;
}
async function enterOnce() {
  if (currentView !== "join") setGate(null);
  try {
    const [{ data: cfg }, { data: prof, error: pe }] = await Promise.all([
      sb.from("app_config").select("*").eq("id", 1).maybeSingle(),
      sb.from("profiles").select("*").eq("id", uid).maybeSingle(),
    ]);
    { const { data: pv } = await sb.from("profile_private").select("affiliation,university").eq("user_id", uid).maybeSingle(); myPrivate = pv || { affiliation: "", university: "" }; }
    if (pe) throw pe;
    if (cfg) config = cfg;
    me = prof || null;
    setText("#group-name", config.group_name || "");
    $("#nav-admin").hidden = !isAdmin();
    document.body.classList.toggle("guest", isGuest());
    if (!me && isGuest()) {
      const { data: gp, error: ge } = await sb.from("profiles").insert({ id: uid, nickname: "ゲスト", color: COLORS[Math.floor(Math.random() * COLORS.length)], bio: "" }).select("*").single();
      if (ge) throw ge; me = gp;
    }
    if (!me) { if (!(currentView === "join" && joinMode === "join")) openJoin("join"); showOnly("join"); return; }
    if (!isGuest() && (store.get(UPGRADING) || me.nickname === "ゲスト")) { if (!(currentView === "join" && joinMode === "upgrade")) openJoin("upgrade"); showOnly("join"); return; }
    if (!isGuest()) {
      await loadSurvey();
      if (await runSetup()) return;
      if (me.status !== "active") { renderWait(); show("wait"); return; }
    }
    show("home");
    renderFeedSkeleton();
    await loadFeed();
    const wantNotice = new URLSearchParams(location.search).get("notice");
    await Promise.all([loadNotices().catch(() => {}), loadProjects().catch(() => {})]);
    const wantRecord = new URLSearchParams(location.search).get("record");
    if (wantNotice) { history.replaceState(null, "", location.pathname); show("notices"); }
    else if (wantRecord) { history.replaceState(null, "", location.pathname); if (!myPosts.some(p => p.date === ymd(new Date()))) openSheet(); }
    else if (sessionFlag("asalog.onboarded", false) && !myPosts.some(p => p.date === ymd(new Date()))) { toast("準備ができました。今朝の朝ごはんを記録してみましょう"); openSheet(); }
    renderSetupBanner();
  } catch (e) {
    setGate("読み込めませんでした", "通信状況を確認して、ページを開き直してください。（" + errText(e) + "）");
  }
}
function showOnly(view) { document.querySelectorAll("section.view").forEach(s => s.classList.toggle("on", s.id === "view-" + view)); $("#nav").hidden = true; currentView = view; window.scrollTo(0, 0); }

// ---------- auth ----------
const authMode = () => $("#amode-in").checked ? "in" : "up";
function syncAuthMode() {
  const up = authMode() === "up";
  $("#a-submit").textContent = up ? "無料ではじめる" : "ログイン";
  $("#a-pass").autocomplete = up ? "new-password" : "current-password";
  $("#a-forgot").hidden = up;
  setText("#a-status", "");
}
document.querySelectorAll('input[name="amode"]').forEach(r => r.addEventListener("change", syncAuthMode));
syncAuthMode();
const redirectUrl = () => location.origin + location.pathname;
$("#auth-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const st = $("#a-status"); st.classList.remove("err");
  const email = $("#a-email").value.trim(), pass = $("#a-pass").value;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { st.textContent = "メールアドレスを確認してください。"; st.classList.add("err"); return; }
  if (pass.length < 8) { st.textContent = "パスワードは8文字以上にしてください。"; st.classList.add("err"); return; }
  const btn = $("#a-submit"); btn.disabled = true; st.textContent = "送信しています…";
  try {
    if (authMode() === "up") {
      const { data, error } = await sb.auth.signUp({ email, password: pass, options: { emailRedirectTo: redirectUrl() } });
      if (error) throw error;
      st.textContent = data.session ? "" : "確認メールを送りました。メールのリンクを開くと登録が完了します。";
    } else {
      const { error } = await sb.auth.signInWithPassword({ email, password: pass });
      if (error) throw error;
      st.textContent = "";
    }
  } catch (err) {
    const m = errText(err);
    st.textContent = /Invalid login/i.test(m) ? "メールアドレスかパスワードが違います。" : /not confirmed/i.test(m) ? "メールの確認がまだです。届いたメールのリンクを開いてください。" : /already registered/i.test(m) ? "このメールアドレスは登録済みです。「ログイン」から入ってください。" : /rate limit/i.test(m) ? "いま登録が混み合っています。少し時間をおいて試してください。" : "うまくいきませんでした：" + m;
    st.classList.add("err");
  } finally { btn.disabled = false; }
});
// ---------- Googleでログイン ----------
let googleEnabled = false;
async function checkGoogle() {
  try {
    let base = SUPABASE_URL.trim(); try { base = new URL(base).origin; } catch {}
    const r = await fetch(base + "/auth/v1/settings", { headers: { apikey: SUPABASE_ANON_KEY.trim() } });
    const j = await r.json();
    googleEnabled = !!(j.external && j.external.google);
    anonEnabled = !!(j.external && j.external.anonymous_users);
  } catch { googleEnabled = false; }
  $("#google-box").hidden = !googleEnabled;
  $("#guest-box").hidden = !anonEnabled;
  if (googleEnabled && GOOGLE_CLIENT_ID && !inAppBrowser() && !(detectOS() === "ios" && isStandalone())) setupGsi();
  if (googleEnabled && inAppBrowser()) {
    $("#a-google").disabled = true;
    setText("#google-note", `Googleでのログインは ${inAppName()} の中では使えません（Googleの決まりです）。上の案内のとおり Safari（Chrome）で開くか、メールアドレスで登録してください。`);
  }
}
// Google公式のボタン（ポップアップでログインし、supabase.co のアドレスを経由しない）
async function sha256hex(t) { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join(""); }
let gsiNonce = "";
async function setupGsi() {
  try {
    await new Promise((ok, ng) => { const sc = document.createElement("script"); sc.src = "https://accounts.google.com/gsi/client"; sc.async = true; sc.onload = ok; sc.onerror = ng; document.head.appendChild(sc); });
    gsiNonce = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, "0")).join("");
    window.google.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID, nonce: await sha256hex(gsiNonce), ux_mode: "popup", itp_support: true, use_fedcm_for_button: true,
      callback: async (resp) => {
        const st = $("#a-status"); st.classList.remove("err"); st.textContent = "ログインしています…";
        const { error } = await sb.auth.signInWithIdToken({ provider: "google", token: resp.credential, nonce: gsiNonce });
        if (error) { st.textContent = "Googleでログインできませんでした：" + errText(error); st.classList.add("err"); } else st.textContent = "";
      },
    });
    const box = $("#gsi-btn");
    window.google.accounts.id.renderButton(box, { type: "standard", theme: "outline", size: "large", shape: "pill", text: "continue_with", logo_alignment: "center", locale: "ja", width: Math.min(400, Math.max(240, box.clientWidth || $("#auth-form").clientWidth - 40)) });
    box.hidden = false; $("#a-google").hidden = true;
  } catch { /* 読み込めなければ通常のボタンのまま */ }
}
$("#a-google").addEventListener("click", async () => {
  const st = $("#a-status"); st.classList.remove("err"); st.textContent = "Googleに移動しています…";
  const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirectUrl(), queryParams: { prompt: "select_account" } } });
  if (error) { st.textContent = "うまくいきませんでした：" + errText(error); st.classList.add("err"); }
});
// Googleから戻ってきたときのエラー（キャンセルなど）
(() => {
  const p = new URLSearchParams(location.hash.slice(1) + "&" + location.search.slice(1));
  const err = p.get("error_description") || p.get("error");
  if (!err) return;
  history.replaceState(null, "", location.pathname);
  setTimeout(() => { const st = $("#a-status"); if (!st) return; st.textContent = /cancel|denied/i.test(err) ? "Googleでのログインを中止しました。" : "Googleでログインできませんでした：" + err; st.classList.add("err"); }, 300);
})();
async function renderLoginMethods() {
  const row = $("#acct-google-row"); if (!row) return;
  row.hidden = !googleEnabled; if (!googleEnabled) return;
  let ids = [];
  try { const { data } = await sb.auth.getUserIdentities(); ids = (data && data.identities) || []; } catch {}
  const g = ids.find(i => i.provider === "google");
  const st = $("#acct-google-state"); st.replaceChildren();
  if (g) st.append("連携済み" + (g.identity_data && g.identity_data.email ? `（${g.identity_data.email}）` : ""));
  else {
    const b = el("button", "btn ghost sm", "連携する"); b.type = "button";
    b.addEventListener("click", async () => {
      const { error } = await sb.auth.linkIdentity({ provider: "google", options: { redirectTo: redirectUrl() } });
      if (error) toast("連携できませんでした：" + (/manual linking/i.test(errText(error)) ? "運営側の設定がまだです" : errText(error)));
    });
    st.appendChild(b);
  }
  setText("#acct-pass-sum", ids.some(i => i.provider === "email") ? "パスワードを変更" : "パスワードを設定（メールでもログインできるようにする）");
}
$("#a-forgot").addEventListener("click", async () => {
  const st = $("#a-status"); const email = $("#a-email").value.trim();
  if (!email) { st.textContent = "メールアドレスを入れてから押してください。"; st.classList.add("err"); return; }
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: redirectUrl() });
  st.classList.toggle("err", !!error);
  st.textContent = error ? "送れませんでした：" + errText(error) : "パスワード再設定のメールを送りました。";
});
$("#np-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const st = $("#np-status"); const p = $("#np-pass").value;
  if (p.length < 8) { st.textContent = "8文字以上にしてください。"; st.classList.add("err"); return; }
  const { error } = await sb.auth.updateUser({ password: p });
  if (error) { st.textContent = "設定できませんでした：" + errText(error); st.classList.add("err"); return; }
  history.replaceState(null, "", location.pathname);
  const { data } = await sb.auth.getSession(); session = data.session; uid = session && session.user.id;
  toast("パスワードを設定しました");
  if (uid) enter(); else show("auth");
});
const logout = () => sb.auth.signOut();
let guestLogoutArmed = 0;
function acctLogout() {
  if (isGuest() && Date.now() - guestLogoutArmed > 4000) { guestLogoutArmed = Date.now(); toast("ゲストのままログアウトすると、記録は元に戻せません。もう一度押すとログアウトします"); return; }
  logout();
}
$("#wait-logout").addEventListener("click", logout);
$("#acct-logout").addEventListener("click", acctLogout);

// ---------- join / profile ----------
COLORS.forEach(c => {
  const b = el("button", "swatch"); b.type = "button"; b.style.background = c; b.dataset.c = c; b.setAttribute("aria-label", "アイコンの色 " + c);
  b.addEventListener("click", () => { joinColor = c; syncSwatch(); });
  $("#j-colors").appendChild(b);
});
function syncSwatch() {
  document.querySelectorAll(".swatch").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.c === joinColor)));
  const p = $("#j-preview"); p.style.background = joinColor; p.textContent = ($("#j-nick").value.trim() || "?").slice(0, 1);
}
$("#j-nick").addEventListener("input", syncSwatch);
function openJoin(mode) {
  joinMode = mode;
  const m = mode === "upgrade" ? { ...(me || {}), nickname: (me && me.nickname !== "ゲスト") ? me.nickname : "" } : (me || {});
  setText("#join-title", mode === "edit" ? "プロフィールを編集" : mode === "upgrade" ? "登録できました。プロフィールを仕上げましょう" : (config.group_name ? `${config.group_name}へようこそ` : "プロフィールをつくる"));
  setText("#join-welcome", mode === "edit" ? "名前と色は、みんなのタイムラインに表示されます。" : (config.welcome || "仲間に表示される名前と色を決めましょう。"));
  $("#j-nick").value = m.nickname || ""; $("#j-bio").value = m.bio || "";
  joinColor = COLORS.includes(m.color) ? m.color : COLORS[Math.floor(Math.random() * COLORS.length)]; syncSwatch();
  (m.default_vis === "private" ? $("#jvis-private") : $("#jvis-public")).checked = true;
  $("#j-hide").checked = !!m.default_hide_photo;
  document.querySelectorAll("input[name=jaff]").forEach(r => { r.checked = false; });
  if (mode === "edit" || myPrivate.affiliation) ($("#jaff-" + (myPrivate.affiliation || "none")) || $("#jaff-none")).checked = true;
  $("#join-steps").hidden = mode === "edit" || mode === "upgrade";
  if (mode !== "edit" && !$("#j-nick").value && session && session.user && session.user.user_metadata) {
    const md = session.user.user_metadata; const nm = (md.given_name || md.name || md.full_name || "").trim();
    if (nm) $("#j-nick").value = nm.slice(0, 20);
  }
  setText("#aff-title", mode === "edit" ? "いまの立場" : "あなたは？");
  $("#j-uni").value = myPrivate.university || ""; syncAff();
  $("#j-rules-block").hidden = mode === "edit"; $("#j-agree").checked = mode === "edit";
  setText("#j-submit", mode === "edit" ? "保存する" : "はじめる");
  $("#j-cancel").hidden = mode !== "edit";
  setText("#j-status", "");
}
$("#j-cancel").addEventListener("click", () => { if (me && me.status === "active") show("me"); else { renderWait(); show("wait"); } });
$("#wait-edit").addEventListener("click", () => { openJoin("edit"); showOnly("join"); });
$("#wait-reload").addEventListener("click", enter);
$("#acct-edit").addEventListener("click", () => { openJoin("edit"); showOnly("join"); });
$("#join-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const st = $("#j-status"); st.classList.remove("err");
  const nick = $("#j-nick").value.trim();
  if (!nick) { st.textContent = "ニックネームを入れてください。"; st.classList.add("err"); return; }
  if (!document.querySelector("input[name=jaff]:checked")) { st.textContent = "いまの立場を選んでください（答えたくない場合は「答えない」）。"; st.classList.add("err"); $("#j-aff-box").scrollIntoView({ behavior: "smooth", block: "start" }); return; }
  if (!$("#j-agree").checked) { st.textContent = "参加のルールに同意してください。"; st.classList.add("err"); return; }
  const row = { nickname: nick, bio: $("#j-bio").value.trim(), color: joinColor, default_vis: $("#jvis-private").checked ? "private" : "public", default_hide_photo: $("#j-hide").checked };
  const btn = $("#j-submit"); btn.disabled = true; st.textContent = "保存しています…";
  try {
    const { error } = me ? await sb.from("profiles").update(row).eq("id", uid) : await sb.from("profiles").insert({ id: uid, ...row });
    if (error) throw error;
    const aff = (document.querySelector("input[name=jaff]:checked") || {}).value || "";
    const priv = { affiliation: aff, university: aff === "student" ? $("#j-uni").value.trim() : "" };
    if (priv.affiliation !== (myPrivate.affiliation || "") || priv.university !== (myPrivate.university || "")) {
      const { error: pe2 } = await sb.from("profile_private").upsert({ user_id: uid, ...priv }, { onConflict: "user_id" });
      if (pe2) throw pe2;
      myPrivate = priv;
    }
    store.set("asalog.last", { ...(store.get("asalog.last") || {}), vis: row.default_vis, hidePhoto: row.default_hide_photo });
    const wasEdit = joinMode === "edit";
    if (joinMode === "upgrade") { store.set(UPGRADING, 0); toast("登録が完了しました。これまでの記録もそのまま残っています"); }
    if (!wasEdit && !me) sessionFlag("asalog.onboarded", true);
    await enter();
    if (wasEdit && me && me.status === "active") { store.set(META_TAB, "set"); show("me"); toast("保存しました"); }
  } catch (err) { st.textContent = "保存できませんでした：" + errText(err); st.classList.add("err"); }
  finally { btn.disabled = false; }
});
function renderWait() {
  const blocked = me && me.status === "blocked";
  setText("#wait-title", blocked ? "参加が停止されています" : "参加の承認を待っています");
  setText("#wait-text", blocked ? "管理者によって参加が停止されています。心当たりがない場合は、管理者に連絡してください。" : "管理者が承認すると、記録とタイムラインが使えるようになります。承認されたら「状態を確認する」を押してください。");
  $("#wait-edit").hidden = blocked;
}

// ---------- data ----------
async function loadFeed() {
  const [{ data: ps, error: e1 }, { data: profs, error: e2 }, { data: mine, error: e3 }] = await Promise.all([
    sb.from("posts").select("*").or(`visibility.eq.public,author.eq.${uid}`).order("date", { ascending: false }).order("created_at", { ascending: false }).limit(feedLimit + 1),
    sb.from("profiles").select("*"),
    sb.from("posts").select("*").eq("author", uid).order("date", { ascending: false }).limit(1000),
  ]);
  if (e1 || e2 || e3) throw (e1 || e2 || e3);
  feedHasMore = ps.length > feedLimit;
  posts = ps.slice(0, feedLimit);
  myPosts = mine || [];
  profiles = {}; (profs || []).forEach(p => { profiles[p.id] = p; });
  if (me) profiles[uid] = { ...profiles[uid], ...me };
  const ids = posts.filter(p => p.visibility === "public").map(p => p.id);
  likes = {};
  if (ids.length) {
    const { data: lk } = await sb.from("likes").select("post_id,user_id").in("post_id", ids);
    (lk || []).forEach(l => { (likes[l.post_id] ||= new Set()).add(l.user_id); });
  }
  await signPhotos([...posts, ...myPosts]);
  await loadFavorites();
  updateMyType();
  renderHome();
}
async function signPhotos(list) {
  const need = [...new Set(list.map(p => p.photo_path).filter(p => p && !photoUrls[p]))];
  for (let i = 0; i < need.length; i += 100) {
    const { data } = await sb.storage.from("photos").createSignedUrls(need.slice(i, i + 100), 60 * 60);
    (data || []).forEach(d => { if (d.signedUrl && !d.error) photoUrls[d.path] = d.signedUrl; });
  }
}
function updateMyType() {
  myType = computeType(myPosts);
  const code = myType.ready ? myType.code : (mySurvey && mySurvey.code) || "";
  if (me && (me.type_code || "") !== code && "type_code" in me) {
    sb.from("profiles").update({ type_code: code }).eq("id", uid).then(({ error }) => { if (!error) { me.type_code = code; profiles[uid] = { ...profiles[uid], type_code: code }; } });
  }
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && me && me.status === "active" && currentView === "home" && $("#sheet").hidden && $("#story").hidden) loadFeed().catch(() => {}); });

// ---------- sleep bar ----------
function sleepBar(p, withScale) {
  const box = el("div", "sleep");
  const bp = pos(p.bed), wp = pos(p.wake), fp = pos(p.bft);
  const track = el("div", "track");
  [3, 6, 9, 12].forEach(h => { const t = el("div", "tick"); t.style.left = pct(h * 60) + "%"; track.appendChild(t); });
  if (bp != null && wp != null) { const s = el("div", "seg-bar"); let a = bp, b = wp; if (b < a) b = WIN_LEN; s.style.left = pct(a) + "%"; s.style.width = Math.max(1, pct(b) - pct(a)) + "%"; track.appendChild(s); }
  if (!p.skipped && fp != null && fp <= WIN_LEN) { const d = el("div", "bf"); d.style.left = pct(fp) + "%"; track.appendChild(d); }
  box.appendChild(track);
  if (withScale) {
    const sc = el("div", "scale");
    [["21時", 0], ["0時", 3], ["3時", 6], ["6時", 9], ["9時", 12]].forEach(([l, h]) => { const s = el("span", null, l); s.style.left = pct(h * 60) + "%"; sc.appendChild(s); });
    box.appendChild(sc);
  }
  return box;
}

// ---------- posts ----------
const photoSrc = (p) => (p.photo_path && photoUrls[p.photo_path]) || null;
const nameOf = (id) => (profiles[id] && profiles[id].nickname) || (id === uid ? "あなた" : "メンバー");
const colorOf = (id) => { const c = profiles[id] && profiles[id].color; return COLORS.includes(c) ? c : "#8A93A6"; };
const typeOf = (id) => { if (id === uid && myType && myType.ready) return myType.code; if (id === uid && mySurvey && mySurvey.code) return mySurvey.code; const c = profiles[id] && profiles[id].type_code; return TYPES[c] ? c : ""; };
function avatarEl(id, cls) { const a = el("div", "avatar" + (cls ? " " + cls : ""), nameOf(id).slice(0, 1)); a.style.background = colorOf(id); return a; }
function armed(b, fn, label = "もう一度押すと実行") {
  if (b.dataset.armed !== "1") { const orig = b.textContent; b.dataset.armed = "1"; b.textContent = label; setTimeout(() => { if (b.isConnected && b.dataset.armed === "1") { b.dataset.armed = ""; b.textContent = orig; } }, 3000); return; }
  b.dataset.armed = ""; b.disabled = true; b.textContent = "実行中…";
  Promise.resolve().then(fn).catch(() => { b.textContent = "できませんでした"; b.disabled = false; });
}
// text-only posts get a sky gradient keyed to wake-up time: early = sunrise orange, late = dusk violet
const hex = (h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => "rgb(" + hex(a).map((v, i) => Math.round(v + (hex(b)[i] - v) * t)).join(",") + ")";
function textBg(p) {
  // bright pastel-vivid skies: early = peach→pink, late = sky→violet
  const w = morningMin(p || {}); const t = w == null ? 0.5 : clamp((w - 5 * 60) / 240, 0, 1);
  return `linear-gradient(150deg, ${mix("#FFD27A", "#8FD3FF", t)} 0%, ${mix("#FF8FA3", "#A78BFA", t)} 100%)`;
}

function reactButton(p, small) {
  const set = likes[p.id] || new Set(); const mine = set.has(uid);
  const b = el("button", "react"); b.type = "button"; b.setAttribute("aria-pressed", String(mine));
  b.append(svgUse("i-sun", "sunicon"), el("span", null, set.size ? `おはよう ${set.size}` : "おはよう"));
  b.addEventListener("click", (e) => { e.stopPropagation(); toggleLike(p, !(likes[p.id] || new Set()).has(uid)); });
  return b;
}

function card(p, opts = {}) {
  const c = el("article", "post"); c.dataset.id = p.id;
  const src = opts.noPhoto || p.skipped ? null : photoSrc(p);
  const media = el("div", "media" + (src ? "" : " text"));
  if (src) {
    const img = el("img"); img.alt = p.menu ? `朝ごはん：${p.menu}` : "朝ごはんの写真"; img.loading = "lazy"; img.decoding = "async"; img.src = src;
    img.onerror = () => { media.classList.add("text"); img.remove(); media.style.background = textBg(p); };
    media.appendChild(img);
  } else {
    media.style.background = textBg(p);
    media.appendChild(el("div", "big", `${mealEmoji(p)} ${p.skipped ? "今朝は朝ごはんなし" : (p.menu || "朝ごはん")}`));
  }
  media.appendChild(el("div", "shade"));
  const top = el("div", "over-top");
  top.appendChild(avatarEl(p.author));
  const who = el("div", "who");
  const nm = el("div", "nm", nameOf(p.author));
  who.appendChild(nm);
  const t = typeOf(p.author);
  who.appendChild(el("div", "sub", [t ? TYPES[t].name : "", `睡眠 ${fmtDur(sleepMinutes(p.bed, p.wake))}`].filter(Boolean).join("・")));
  top.appendChild(who);
  const wake = el("div", "wake"); wake.appendChild(el("small", null, "起床")); wake.appendChild(document.createTextNode(p.wake || "–")); top.appendChild(wake);
  media.appendChild(top);
  if (src && p.menu) { const ob = el("div", "over-bottom"); ob.appendChild(el("div", "menu", p.menu)); media.appendChild(ob); }
  if (p.visibility === "public" && !opts.readOnly) {
    const burst = svgUse("i-sun", "burst"); burst.style.color = "#FFD36B"; media.appendChild(burst);
    let lastTap = 0;
    media.addEventListener("click", () => {
      const now = Date.now();
      if (now - lastTap < 320) { lastTap = 0; if (!(likes[p.id] || new Set()).has(uid)) toggleLike(p, true); burst.classList.remove("go"); void burst.getBoundingClientRect(); burst.classList.add("go"); vibrate(15); }
      else lastTap = now;
    });
  }
  c.appendChild(media);

  const body = el("div", "body");
  const chips = el("div", "chips-ro");
  if (opts.showDate) chips.appendChild(el("span", "pill", dayLabel(p.date)));
  if (p.visibility === "private") chips.appendChild(el("span", "pill cool", "自分だけ"));
  if (p.photo_path && !p.skipped && (opts.noPhoto || (p.photo_hidden && p.visibility !== "private"))) chips.appendChild(el("span", "pill cool", p.author === uid ? "写真は自分だけに表示" : "写真は非公開"));
  if (!p.skipped && MAKER_LABEL[p.maker]) chips.appendChild(el("span", "pill warm", MAKER_LABEL[p.maker]));
  if (p.feel) chips.appendChild(el("span", "pill", FEEL_LABEL[p.feel] || ""));
  if (PLACE_LABEL[p.place]) chips.appendChild(el("span", "pill", PLACE_LABEL[p.place]));
  if (WITH_LABEL[p.with_whom]) chips.appendChild(el("span", "pill", WITH_LABEL[p.with_whom] + (p.with_whom === "alone" ? "で" : "と")));
  if (p.sat) chips.appendChild(el("span", "pill", "満足度 ★" + p.sat));
  if (!p.skipped) [...(p.balance || []).map(b => BAL_LABEL[b]).filter(Boolean), ...(p.tags || [])].slice(0, 10).forEach(x => chips.appendChild(el("span", "pill", "#" + x)));
  if (chips.childNodes.length) body.appendChild(chips);
  const sl = sleepBar(p, false);
  const lab = el("div", "label");
  const l1 = el("span"); l1.append("就寝 ", el("b", null, p.bed || "–"), " → 起床 ", el("b", null, p.wake || "–")); lab.appendChild(l1);
  if (p.bft && !p.skipped) { const l2 = el("span"); l2.append("朝ごはん ", el("b", null, p.bft)); lab.appendChild(l2); }
  sl.insertBefore(lab, sl.firstChild); body.appendChild(sl);
  if (p.note) body.appendChild(el("div", "note", p.note));
  c.appendChild(body);
  if (opts.readOnly) return c;

  const foot = el("div", "foot");
  if (p.visibility === "public") foot.appendChild(reactButton(p));
  foot.appendChild(el("span", "spacer"));
  if (p.author === uid) {
    const eb = el("button", "icon-btn", "編集"); eb.type = "button"; eb.addEventListener("click", () => openSheet({ date: p.date }));
    const xb = el("button", "icon-btn danger", "削除"); xb.type = "button"; xb.addEventListener("click", () => armed(xb, () => deletePost(p), "削除する？"));
    foot.append(eb, xb);
  } else if (isAdmin() && p.visibility === "public") {
    const xb = el("button", "icon-btn danger", "管理者として削除"); xb.type = "button"; xb.addEventListener("click", () => armed(xb, () => deletePost(p), "本当に削除する？"));
    foot.appendChild(xb);
  }
  c.appendChild(foot);
  return c;
}

const visiblePosts = () => posts.filter(p => p.author === uid || (profiles[p.author] && profiles[p.author].status === "active"));
function renderFeedSkeleton() { $("#days").replaceChildren(el("div", "skel")); }


// ---------- emoji for posts without a photo ----------
// Checked top to bottom: specific dishes first, then plain rice/bread, drinks last. Only food, drink and a few faces are ever shown.
const MEAL_EMOJI = [
  [/パンケーキ|ホットケーキ/, "🥞"], [/ワッフル/, "🧇"], [/クロワッサン/, "🥐"], [/ベーグル/, "🥯"], [/サンド/, "🥪"],
  [/バーガー/, "🍔"], [/ピザ/, "🍕"], [/ドーナツ/, "🍩"], [/ケーキ/, "🍰"], [/クッキー|ビスケット/, "🍪"], [/チョコ/, "🍫"], [/プリン/, "🍮"],
  [/カレー/, "🍛"], [/ラーメン|うどん|そば|蕎麦|麺|にゅうめん/, "🍜"], [/パスタ|スパゲ/, "🍝"], [/寿司|すし|鮨/, "🍣"],
  [/おにぎり|おむすび/, "🍙"], [/餅|もち|団子|だんご|和菓子/, "🍡"],
  [/目玉焼き|卵|たまご|玉子|タマゴ|オムレツ|スクランブル|TKG/, "🍳"],
  [/鮭|さけ|しゃけ|サーモン|魚|さば|サバ|鯖|あじ|干物|ししゃも/, "🐟"], [/唐揚げ|からあげ|チキン|鶏|とり肉/, "🍗"],
  [/ベーコン|ハム/, "🥓"], [/ソーセージ|ウインナー|ウィンナー/, "🌭"], [/肉|ステーキ|ハンバーグ|しょうが焼き/, "🍖"],
  [/納豆|豆腐|豆/, "🫘"], [/味噌汁|みそ汁|みそしる|豚汁/, "🍲"], [/スープ|ポタージュ/, "🥣"],
  [/シリアル|グラノーラ|オートミール|コーンフレーク/, "🥣"], [/ヨーグルト/, "🍨"],
  [/バナナ/, "🍌"], [/りんご|リンゴ|林檎/, "🍎"], [/みかん|オレンジ|柑橘/, "🍊"], [/いちご|イチゴ|苺/, "🍓"], [/ぶどう|ブドウ|葡萄/, "🍇"],
  [/キウイ/, "🥝"], [/もも|桃/, "🍑"], [/メロン/, "🍈"], [/パイナップル|パイン/, "🍍"], [/フルーツ|果物/, "🍎"],
  [/アボカド/, "🥑"], [/トマト/, "🍅"], [/ブロッコリー/, "🥦"], [/にんじん|人参/, "🥕"], [/サラダ|野菜|レタス|キャベツ/, "🥗"],
  [/さつまいも|焼き芋|焼きいも/, "🍠"], [/じゃがいも|ポテト/, "🥔"], [/コーン|とうもろこし/, "🌽"], [/チーズ/, "🧀"], [/ナッツ|アーモンド/, "🥜"],
  [/弁当|定食/, "🍱"], [/おかゆ|お粥|粥|雑炊|丼/, "🍚"], [/パン|トースト/, "🍞"], [/ごはん|ご飯|白米|米|ライス/, "🍚"],
  // drinks only when nothing to eat matched
  [/牛乳|ミルク|豆乳/, "🥛"], [/コーヒー|珈琲|カフェ|ラテ/, "☕"], [/紅茶|お茶|緑茶|ほうじ茶|麦茶/, "🍵"], [/ジュース/, "🧃"], [/スムージー|プロテイン/, "🥤"],
];
function mealEmoji(p) {
  if (p.skipped) return "🚫";
  const text = [p.menu || "", ...(p.tags || [])].join(" ");
  for (const [re, e] of MEAL_EMOJI) if (re.test(text)) return e;
  return "🍽️";
}

// ---------- home: one page per day, newest on the right ----------
let dayKeys = [], dayIndex = 0, pendingDay = null, positioning = false, positionTimer = null, lastWidth = 0;
const SEEN_KEY = "asalog.seen";
const seenSet = () => new Set(store.get(SEEN_KEY) || []);
function markSeen(id) { const s = store.get(SEEN_KEY) || []; if (!s.includes(id)) { s.push(id); store.set(SEEN_KEY, s.slice(-500)); } }
const dayPosts = (key) => visiblePosts().filter(p => p.date === key).sort((a, b) => (a.author === uid ? -1 : b.author === uid ? 1 : (a.created_at || "").localeCompare(b.created_at || "")));
function shortDay(key) {
  const t = todayKey(); const y = new Date(); y.setDate(y.getDate() - 1);
  if (key === t) return "今日"; if (key === ymd(y)) return "きのう"; return dayLabel(key);
}
function renderHome() {
  lastWidth = document.documentElement.clientWidth;
  const keep = pendingDay || dayKeys[dayIndex] || todayKey(); pendingDay = null;
  const set = new Set(visiblePosts().map(p => p.date)); set.add(todayKey());
  dayKeys = [...set].sort();
  const box = $("#days"); box.replaceChildren();
  dayKeys.forEach(k => { const d = el("div", "day"); d.dataset.key = k; box.appendChild(d); });
  const target = dayKeys.indexOf(keep) >= 0 ? dayKeys.indexOf(keep) : dayKeys.length - 1;
  dayIndex = target; positioning = true;
  renderDayPage(target); renderDayPage(target - 1); renderDayPage(target + 1); syncDayHead();
  // scrolling the page element itself into place makes it the browser's snap target,
  // so a later re-snap (after images load or the layout changes) keeps this day
  const place = () => { const pg = box.children[target]; if (pg) pg.scrollIntoView({ inline: "center", block: "nearest", behavior: "instant" }); dayIndex = target; };
  place(); requestAnimationFrame(place);
  clearTimeout(positionTimer); positionTimer = setTimeout(() => { place(); positioning = false; syncDayHead(); }, 150);
}
function fieldSize() {
  const w = Math.min(520, document.documentElement.clientWidth) - 32;
  const h = Math.max(340, Math.min(640, window.innerHeight - 290));
  return { w, h };
}
// deterministic pseudo-random from a string
function seeded(str) { let h = 2166136261; for (const c of str) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 10000) / 10000; }; }
function layoutBubbles(items, W, H, seedKey) {
  const n = items.length; if (!n) return [];
  const rnd = seeded(seedKey + ":" + n);
  let base = n <= 1 ? 92 : n <= 3 ? 76 : n <= 6 ? 62 : n <= 10 ? 52 : n <= 16 ? 44 : 38;
  const rs = items.map((it, i) => base * (it.big ? 1.12 : 0.9 + rnd() * 0.2));
  const area = rs.reduce((a, r) => a + Math.PI * (r + 14) ** 2, 0);
  const k = Math.min(1, Math.sqrt((W * H * 0.55) / area)); for (let i = 0; i < n; i++) rs[i] *= k;
  const pad = 10, labelH = 20;
  const pts = rs.map((r, i) => {
    if (n === 1) return { x: W / 2, y: H / 2, r };
    const ang = (i / n) * Math.PI * 2 + rnd() * 0.8, rad = Math.min(W, H) * (0.18 + rnd() * 0.22);
    return { x: W / 2 + Math.cos(ang) * rad, y: H / 2 + Math.sin(ang) * rad * 0.9, r };
  });
  for (let it = 0; it < 260; it++) {
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = pts[i], b = pts[j]; let dx = b.x - a.x, dy = b.y - a.y; let d = Math.hypot(dx, dy) || 0.01;
      const min = a.r + b.r + 18; if (d < min) { const push = (min - d) / 2; dx /= d; dy /= d; a.x -= dx * push; a.y -= dy * push; b.x += dx * push; b.y += dy * push; }
    }
    pts.forEach(p => { p.x += (W / 2 - p.x) * 0.004; p.y += (H / 2 - p.y) * 0.004; p.x = clamp(p.x, p.r + pad, W - p.r - pad); p.y = clamp(p.y, p.r + pad, H - p.r - pad - labelH); });
  }
  return pts;
}
function renderDayPage(i) {
  if (i < 0 || i >= dayKeys.length) return;
  const page = $("#days").children[i]; if (!page || page.dataset.rendered === "1") return;
  page.dataset.rendered = "1";
  const key = dayKeys[i]; const list = dayPosts(key);
  const { w, h } = fieldSize();
  const area = el("div", "field-area"); area.style.height = h + "px";
  const items = list.map(p => ({ p, big: p.author === uid }));
  const isToday = key === todayKey(); const posted = myPosts.some(p => p.date === key);
  if (isToday && !posted) items.unshift({ add: true, big: true });
  if (!items.length) {
    const e = el("div", "day-empty"); e.append(el("b", null, "この日の投稿はありません"), document.createTextNode("左右にスワイプして、ほかの日を見てみましょう。")); area.appendChild(e);
  }
  const pts = layoutBubbles(items, w, h, key);
  const seen = seenSet();
  items.forEach((it, k) => {
    const pt = pts[k]; const size = Math.round(pt.r * 2);
    const b = el("button", "bubble"); b.type = "button";
    b.style.left = pt.x + "px"; b.style.top = (pt.y + 10) + "px";
    const rnd = seeded(key + k); b.style.setProperty("--dur", (4.5 + rnd() * 3).toFixed(2) + "s"); b.style.setProperty("--delay", (-rnd() * 4).toFixed(2) + "s");
    const bub = el("div", "bub"); bub.style.width = bub.style.height = size + "px";
    if (it.add) {
      b.classList.add("add"); bub.appendChild(svgUse("i-plus")); b.append(bub, el("span", "bub-name", "今朝を記録"));
      b.setAttribute("aria-label", "今朝の朝ごはんを記録する"); b.addEventListener("click", () => openSheet());
      area.appendChild(b); return;
    }
    const p = it.p;
    const src = p.skipped ? null : photoSrc(p);
    if (src) { const img = el("img"); img.alt = ""; img.loading = "lazy"; img.decoding = "async"; img.src = src; bub.appendChild(img); }
    else { const t = el("div", "txt emoji", mealEmoji(p)); t.style.background = textBg(p); t.style.fontSize = Math.round(size * 0.46) + "px"; t.setAttribute("aria-hidden", "true"); bub.appendChild(t); }
    const n = (likes[p.id] || new Set()).size; if (n) { const r = el("span", "bub-react", String(n)); bub.appendChild(r); }
    if (p.author === uid) b.classList.add("mine"); else if (!seen.has(p.id)) b.classList.add("unseen");
    const te = typeOf(p.author) ? TYPES[typeOf(p.author)].emoji + " " : "";
    b.append(bub, el("span", "bub-name", te + (p.author === uid ? "あなた" : nameOf(p.author))));
    b.setAttribute("aria-label", `${nameOf(p.author)}の朝ごはん${p.menu ? "：" + p.menu : ""}`);
    const idx = list.indexOf(p);
    b.addEventListener("click", () => openStory(list, idx));
    area.appendChild(b);
  });
  page.replaceChildren(area);
}
function syncDayHead() {
  $("#home-hint").hidden = !!store.get("asalog.hint");
  const key = dayKeys[dayIndex] || todayKey(); const list = dayPosts(key);
  setText("#day-label", shortDay(key));
  setText("#day-count", list.length ? `${list.length}人の朝` : (key === todayKey() ? "まだ誰も投稿していません" : "投稿なし"));
  $("#day-prev").disabled = dayIndex <= 0 && !feedHasMore;
  $("#day-next").disabled = dayIndex >= dayKeys.length - 1;
}
let scrollTimer = null;
$("#days").addEventListener("scroll", () => {
  if (positioning) return;
  const box = $("#days"); const i = Math.round(box.scrollLeft / Math.max(1, box.clientWidth));
  if (i !== dayIndex) { store.set("asalog.hint", 1); $("#home-hint").hidden = true; dayIndex = clamp(i, 0, dayKeys.length - 1); syncDayHead(); renderDayPage(dayIndex - 1); renderDayPage(dayIndex); renderDayPage(dayIndex + 1); vibrate(5); }
  clearTimeout(scrollTimer);
  scrollTimer = setTimeout(async () => { if (dayIndex === 0 && feedHasMore) { pendingDay = dayKeys[0]; feedLimit += 60; try { await loadFeed(); } catch {} } }, 250);
}, { passive: true });
function goDay(delta) { const pg = $("#days").children[clamp(dayIndex + delta, 0, dayKeys.length - 1)]; if (pg) pg.scrollIntoView({ inline: "center", block: "nearest", behavior: reduceMotion() ? "instant" : "smooth" }); }
$("#day-prev").addEventListener("click", () => goDay(-1));
$("#day-next").addEventListener("click", () => goDay(1));
let resizeTimer = null;
window.addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { const w = document.documentElement.clientWidth; if (w === lastWidth) { const pg = $("#days").children[dayIndex]; if (currentView === "home" && pg) pg.scrollIntoView({ inline: "center", block: "nearest", behavior: "instant" }); return; } lastWidth = w; if (currentView === "home" && dayKeys.length) { document.querySelectorAll("#days .day").forEach(d => d.dataset.rendered = ""); pendingDay = dayKeys[dayIndex]; renderHome(); } }, 200); });

async function toggleLike(p, on) {
  if (isGuest()) { toast("いいねは登録すると使えます"); openRegister(); return; }
  const set = (likes[p.id] ||= new Set());
  on ? set.add(uid) : set.delete(uid);
  refreshReacts(p);
  vibrate(on ? 12 : 6);
  const { error } = on ? await sb.from("likes").insert({ post_id: p.id, user_id: uid }) : await sb.from("likes").delete().eq("post_id", p.id).eq("user_id", uid);
  if (error && !/duplicate/i.test(error.message || "")) { on ? set.delete(uid) : set.add(uid); refreshReacts(p); toast("おはようを送れませんでした"); }
}
function refreshReacts(p) {
  if (storyState && storyState.list[storyState.i] && storyState.list[storyState.i].id === p.id) syncStoryReact();
  storyDirty = true;
}
async function deletePost(p) {
  const { error } = await sb.from("posts").delete().eq("id", p.id);
  if (error) throw error;
  if (p.photo_path) await sb.storage.from("photos").remove([p.photo_path]);
  pendingDay = p.date;
  await loadFeed();
  if (currentView === "me") renderMe();
  toast("削除しました");
}

// ---------- detail viewer (tap a bubble) ----------
let storyState = null, storyDirty = false;
function openStory(list, i) {
  if (!list.length) return;
  storyState = { list, i };
  $("#story").hidden = false; document.body.style.overflow = "hidden";
  $("#story-bars").replaceChildren(...list.map(() => { const s = el("span"); s.appendChild(el("i")); return s; }));
  $("#story-bars").hidden = list.length < 2;
  showStory(i);
}
function showStory(i) {
  const st = storyState; if (!st) return;
  if (i < 0) i = 0;
  if (i >= st.list.length) { closeStory(); return; }
  st.i = i;
  const p = st.list[i]; markSeen(p.id);
  const media = $("#story-media"); media.replaceChildren(); media.className = "story-media"; media.style.background = "#000";
  const src = p.skipped ? null : photoSrc(p);
  if (src) { const img = el("img"); img.alt = p.menu || "朝ごはんの写真"; img.src = src; media.appendChild(img); }
  else {
    media.classList.add("text"); media.style.background = textBg(p);
    const wrap = el("div", "big-wrap"); wrap.append(el("div", "big-emoji", mealEmoji(p)), el("div", "big", p.skipped ? "今朝は朝ごはんなし" : (p.menu || "朝ごはん")));
    media.appendChild(wrap);
  }
  const av = $("#story-av"); av.textContent = nameOf(p.author).slice(0, 1); av.style.background = colorOf(p.author);
  setText("#story-name", p.author === uid ? `${nameOf(p.author)}（あなた）` : nameOf(p.author));
  const t = typeOf(p.author);
  setText("#story-sub", [shortDay(p.date), t ? `${TYPES[t].emoji} ${TYPES[t].name}` : ""].filter(Boolean).join("・"));
  setText("#story-menu", src ? (p.menu || "") : "");
  const times = $("#story-times"); times.replaceChildren();
  [["寝た", p.bed], ["起きた", p.wake], ["食べた", p.skipped ? "" : p.bft]].forEach(([k, v]) => { if (!v) return; const s = el("span"); s.append(k + " ", el("b", null, v)); times.appendChild(s); });
  const chips = $("#story-chips"); chips.replaceChildren();
  const add = (x) => x && chips.appendChild(el("span", null, x));
  if (p.visibility === "private") add("自分だけ");
  if (p.photo_hidden && p.photo_path && p.visibility !== "private") add(p.author === uid ? "写真は自分だけに表示" : "写真は非公開");
  if (!p.skipped) add(MAKER_LABEL[p.maker]);
  if (!p.skipped) (p.balance || []).forEach(b => add(BAL_LABEL[b]));
  add(FEEL_LABEL[p.feel]);
  const sm = sleepMinutes(p.bed, p.wake); if (sm != null) add("睡眠 " + fmtDur(sm));
  setText("#story-note", p.note || "");
  $("#story-react").hidden = p.visibility !== "public";
  $("#story-edit").hidden = p.author !== uid;
  $("#story-del").hidden = !(p.author === uid || (isAdmin() && p.visibility === "public"));
  $("#story-del").textContent = p.author === uid ? "削除" : "管理者として削除"; $("#story-del").dataset.armed = ""; $("#story-del").disabled = false;
  syncStoryReact();
  $("#story-bars").querySelectorAll("i").forEach((b, k) => { b.style.width = k <= i ? "100%" : "0%"; });
}
function syncStoryReact() {
  const p = storyState.list[storyState.i]; const set = likes[p.id] || new Set();
  const b = $("#story-react"); b.setAttribute("aria-pressed", String(set.has(uid)));
  b.querySelector("span").textContent = set.size ? `おはよう ${set.size}` : "おはよう";
}
function closeStory() {
  if (!storyState) return; storyState = null; $("#story").hidden = true; document.body.style.overflow = "";
  // refresh the current page so seen rings and reaction counts update
  const page = $("#days").children[dayIndex]; if (page) { page.dataset.rendered = ""; renderDayPage(dayIndex); }
  storyDirty = false;
}
$("#story-close").addEventListener("click", closeStory);
$("#story-next").addEventListener("click", () => storyState && showStory(storyState.i + 1));
$("#story-prev").addEventListener("click", () => storyState && showStory(storyState.i - 1));
$("#story-react").addEventListener("click", () => { if (!storyState) return; const p = storyState.list[storyState.i]; toggleLike(p, !(likes[p.id] || new Set()).has(uid)); const b = $("#story-react"); b.classList.remove("pop"); void b.offsetWidth; b.classList.add("pop"); });
$("#story-edit").addEventListener("click", () => { if (!storyState) return; const p = storyState.list[storyState.i]; closeStory(); openSheet({ date: p.date }); });
$("#story-del").addEventListener("click", () => { if (!storyState) return; const p = storyState.list[storyState.i]; armed($("#story-del"), async () => { await deletePost(p); closeStory(); }, "本当に削除？"); });
$("#story-frame").addEventListener("dblclick", () => { if (!storyState) return; const p = storyState.list[storyState.i]; if (p.visibility === "public" && !(likes[p.id] || new Set()).has(uid)) { toggleLike(p, true); vibrate(15); } });
let swipeY = null, swipeX = null;
$("#story-frame").addEventListener("touchstart", (e) => { swipeY = e.touches[0].clientY; swipeX = e.touches[0].clientX; }, { passive: true });
$("#story-frame").addEventListener("touchend", (e) => {
  if (swipeY == null) return;
  const dy = e.changedTouches[0].clientY - swipeY, dx = e.changedTouches[0].clientX - swipeX;
  if (dy > 90 && Math.abs(dx) < 60) closeStory();
  else if (Math.abs(dx) > 60 && Math.abs(dy) < 60 && storyState) showStory(storyState.i + (dx < 0 ? 1 : -1));
  swipeY = swipeX = null;
});
document.addEventListener("keydown", (e) => {
  if (storyState) { if (e.key === "Escape") closeStory(); if (e.key === "ArrowRight") showStory(storyState.i + 1); if (e.key === "ArrowLeft") showStory(storyState.i - 1); }
  else if (!$("#fav-sheet").hidden && e.key === "Escape") closeFavEditor();
  else if (!$("#sheet").hidden && e.key === "Escape") closeSheet();
  else if (currentView === "home" && $("#sheet").hidden) { if (e.key === "ArrowRight") goDay(1); if (e.key === "ArrowLeft") goDay(-1); }
});

// ---------- record sheet ----------
function nowRounded() { const d = new Date(); return d.getHours() * 60 + Math.floor(d.getMinutes() / 5) * 5; }
function openSheet(opts = {}) {
  $("#date").value = opts.date || todayKey();
  loadOwnForDate();
  $("#date").hidden = true;
  $("#sheet").hidden = false; document.body.style.overflow = "hidden";
  if (opts.file) handlePhoto(opts.file);
}
function closeSheet() { $("#sheet").hidden = true; document.body.style.overflow = ""; }
$("#sheet-close").addEventListener("click", closeSheet);
$("#sheet").addEventListener("click", (e) => { if (e.target.id === "sheet") closeSheet(); });

let skipped = false;
function updateCalc() {
  const b = $("#bed").value, w = $("#wake").value, m = sleepMinutes(b, w);
  $("#calc").replaceChildren(...(m == null ? [] : ["睡眠 ", el("b", null, fmtDur(m))]));
  const sm = $("#sleep-summary");
  sm.textContent = (b || w) ? `寝た ${b || "–"} → 起きた ${w || "–"}` : "寝た時間・起きた時間（任意）"; sm.classList.toggle("filled", !!(b || w));
}
$("#sleep-box").addEventListener("toggle", () => {
  if (!$("#sleep-box").open) return;
  const l = store.get("asalog.last") || {};
  if (!$("#bed").value) $("#bed").value = l.bed || "23:30";
  if (!$("#wake").value) { const n = nowRounded(); $("#wake").value = l.wake || (n >= 4 * 60 && n < 11 * 60 ? fromMin(n - 20) : "06:45"); }
  updateCalc();
});
$("#sleep-clear").addEventListener("click", () => { $("#bed").value = ""; $("#wake").value = ""; $("#sleep-box").open = false; updateCalc(); });
["#bed", "#wake"].forEach(s => $(s).addEventListener("input", updateCalc));
const hasPhotoNow = () => !!(photoBlob || (editing && editing.photo_path && !photoRemoved));
function syncForm() {
  const priv = $("#vis-private").checked;
  $("#shot").hidden = skipped;
  $("#photo-vis-row").hidden = skipped || priv || !hasPhotoNow();
  $("#private-hint").hidden = !priv;
  $("#g-maker").closest(".qcard").hidden = skipped;
  updateCalc(); updateDetailSummary();
}
document.querySelectorAll('input[name="vis"]').forEach(r => r.addEventListener("change", syncForm));
function updateDetailSummary() {
  const parts = [];
  if (!skipped && G.maker.get()) parts.push(MAKER_CHOICES.find(c => c[0] === G.maker.get())[1]);
  if (G.feel.get()) parts.push(FEEL_LABEL[G.feel.get()]);
  if ($("#note").value.trim()) parts.push("ひとことあり");
  const s = $("#detail-summary"); s.textContent = parts.length ? parts.join(" / ") : "作った人・中身・目覚め（任意）"; s.classList.toggle("filled", !!parts.length);
}
$("#note").addEventListener("input", updateDetailSummary);
function showPage(detail) {
  $("#page-basic").hidden = detail; $("#page-detail").hidden = !detail;
  const body = detail ? $("#page-detail") : $("#page-basic"); body.scrollTop = 0;
}
$("#to-detail").addEventListener("click", () => showPage(true));
$("#to-basic").addEventListener("click", () => showPage(false));
function renderRecMe() {
  const box = $("#rec-me"); box.replaceChildren(); if (!me) return;
  box.appendChild(avatarEl(uid));
  const t = typeOf(uid);
  const txt = el("div"); txt.append(el("b", null, me.nickname), el("span", null, t ? `${TYPES[t].emoji} ${TYPES[t].name}（${t}）` : "あさタイプはまだ診断中"));
  box.appendChild(txt);
}
function syncDateLabel() {
  const d = $("#date").value; setText("#date-label", d === todayKey() ? "今日" : (d ? `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}` : "今日"));
}
$("#date-btn").addEventListener("click", () => { const i = $("#date"); i.hidden = !i.hidden; if (!i.hidden) { try { i.showPicker && i.showPicker(); } catch {} i.focus(); } });

function setPreview(src) {
  const shot = $("#shot"); shot.querySelectorAll(":scope > img").forEach(i => i.remove());
  shot.classList.toggle("has", !!src);
  $("#shot-pick").hidden = !!src; $("#shot-tools").hidden = !src;
  if (src) { const img = el("img"); img.alt = "選んだ写真"; img.src = src; shot.insertBefore(img, shot.firstChild); }
  syncForm();
}
async function handlePhoto(f) {
  try {
    const { blob, url } = await compress(f, 1440, 0.84);
    photoBlob = blob; photoRemoved = false; if (photoPreview) URL.revokeObjectURL(photoPreview); photoPreview = url; setPreview(url);
    vibrate(10);
  } catch { setStatus("この写真は読み込めませんでした。JPEGかPNGで試してください。", true); }
}
["#photo-cam", "#photo-lib", "#photo-re"].forEach(s => $(s).addEventListener("change", (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ""; if (f) handlePhoto(f); }));
$("#photo-remove").addEventListener("click", () => { photoBlob = null; photoRemoved = true; setPreview(null); });

function loadImage(src) { return new Promise((res, rej) => { const u = URL.createObjectURL(src); const i = new Image(); i.onload = () => res({ i, u }); i.onerror = () => { URL.revokeObjectURL(u); rej(); }; i.src = u; }); }
async function compress(file, max, q) {
  const { i, u } = await loadImage(file);
  const sc = Math.min(1, max / Math.max(i.naturalWidth, i.naturalHeight));
  const cv = document.createElement("canvas"); cv.width = Math.round(i.naturalWidth * sc); cv.height = Math.round(i.naturalHeight * sc);
  cv.getContext("2d").drawImage(i, 0, 0, cv.width, cv.height); URL.revokeObjectURL(u);
  const blob = await new Promise(r => cv.toBlob(r, "image/jpeg", q));
  if (!blob) throw new Error("encode");
  return { blob, url: URL.createObjectURL(blob) };
}
function setStatus(msg, err) { const s = $("#status"); s.textContent = msg || ""; s.classList.toggle("err", !!err); }

function loadOwnForDate() {
  const date = $("#date").value;
  const p = myPosts.find(x => x.date === date) || null;
  editing = p; photoBlob = null; photoRemoved = false;
  const l = store.get("asalog.last") || {};
  if (p) {
    (p.visibility === "private" ? $("#vis-private") : $("#vis-public")).checked = true;
    (p.photo_hidden ? $("#pvis-private") : $("#pvis-public")).checked = true;
    skipped = !!p.skipped;
    $("#bed").value = p.bed || ""; $("#wake").value = p.wake || ""; $("#bft").value = p.bft || ""; $("#note").value = p.note || "";
    const picked = (p.tags || []).filter(t => FOOD_NAMES.includes(t));
    const rest = (p.menu || "").split(/[、,，]\s*/).map(x => x.trim()).filter(x => x && !picked.includes(x)).join("、");
    if (p.skipped) { G.food.set([NONE]); $("#menu-other").value = ""; $("#menu-other").hidden = true; }
    else { G.food.set(rest ? [...picked, "その他"] : picked); $("#menu-other").value = rest; $("#menu-other").hidden = !rest; }
    $("#sleep-box").open = !!(p.bed || p.wake);
    G.maker.set(p.maker === "partner" || p.maker === "mate" ? "family" : p.maker); G.feel.set(p.feel === "5" ? "4" : p.feel === "1" ? "2" : p.feel);
    setPreview(photoSrc(p));
    setText("#sheet-title", "記録を編集"); setText("#submit", "更新する");
  } else {
    $("#vis-public").checked = true; $("#pvis-public").checked = true;
    skipped = false;
    $("#note").value = ""; G.food.set([]); $("#menu-other").value = ""; $("#menu-other").hidden = true;
    G.feel.set(""); G.maker.set(l.maker && MAKER_CHOICES.some(c => c[0] === l.maker) ? l.maker : "");
    const isToday = date === todayKey(); const n = nowRounded();
    const inMorning = isToday && n >= 4 * 60 && n < 12 * 60;
    // sleep is optional and starts empty; breakfast time is taken from when the post is made
    $("#bed").value = ""; $("#wake").value = ""; $("#sleep-box").open = false;
    $("#bft").value = inMorning ? fromMin(n) : "";
    setPreview(null);
    setText("#sheet-title", isToday ? "今朝の記録" : "朝の記録"); setText("#submit", "投稿する");
  }
  document.querySelectorAll("#fav-row .fav-chip").forEach(c => c.setAttribute("aria-pressed", "false"));
  renderRecMe();
  syncDateLabel(); showPage(false); syncForm(); syncFavSave(); setStatus("");
}
$("#date").addEventListener("change", () => { $("#date").hidden = true; loadOwnForDate(); });

function streakOf(list) {
  const byDate = new Set(list.map(p => p.date)); let n = 0; const d = new Date();
  if (!byDate.has(ymd(d))) d.setDate(d.getDate() - 1);
  while (byDate.has(ymd(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
$("#rec-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const vis = $("#vis-private").checked ? "private" : "public";
  const date = $("#date").value, bed = normTime($("#bed").value), wake = normTime($("#wake").value);
  const bft = skipped ? "" : normTime($("#bft").value);
  skipped = G.food.get().includes(NONE);
  const foods = skipped ? [] : G.food.get().filter(f => f !== "その他");
  const other = skipped || !G.food.get().includes("その他") ? "" : $("#menu-other").value.trim();
  const menu = [...foods, ...(other ? [other] : [])].join("、").slice(0, 80);
  if (!date) { setStatus("日付を入れてください。", true); return; }
  const hasPhoto = !!photoBlob || (editing && editing.photo_path && !photoRemoved);
  if (!skipped && !menu && !hasPhoto) { showPage(false); setStatus("写真を撮るか、食べたものを選んでください。", true); return; }
  const btn = $("#submit"); btn.disabled = true; setStatus("保存しています…");
  let uploaded = null;
  const hadTypeBefore = myType && myType.ready;
  try {
    let photo_path = editing ? editing.photo_path : null;
    const oldPath = photo_path;
    if (skipped || photoRemoved) photo_path = null;
    if (photoBlob && !skipped) {
      uploaded = `${uid}/${date}-${Date.now().toString(36)}.jpg`;
      const { error } = await sb.storage.from("photos").upload(uploaded, photoBlob, { contentType: "image/jpeg", upsert: false });
      if (error) throw error;
      photo_path = uploaded;
    }
    const row = {
      author: uid, date, visibility: vis, skipped, menu, bed, wake, bft, sleep_min: sleepMinutes(bed, wake),
      maker: skipped ? "" : G.maker.get(), balance: skipped ? [] : balanceOf(foods), feel: G.feel.get(),
      // the picked foods become tags; fields no longer asked keep their old values
      tags: skipped ? [] : foods, place: editing ? editing.place || "" : "", with_whom: editing ? editing.with_whom || "" : "",
      dur: editing ? editing.dur || "" : "", sat: editing ? editing.sat || "" : "", mood: editing ? editing.mood || "" : "",
      note: $("#note").value.trim(), photo_path, photo_hidden: vis === "public" && $("#pvis-private").checked,
    };
    const { error } = await sb.from("posts").upsert(row, { onConflict: "author,date" });
    if (error) throw error;
    if (oldPath && oldPath !== photo_path) await sb.storage.from("photos").remove([oldPath]);
    const lastSave = { ...(store.get("asalog.last") || {}), maker: row.maker }; if (bed) lastSave.bed = bed; if (wake) lastSave.wake = wake;
    store.set("asalog.last", lastSave);
    photoBlob = null;
    const wasEdit = !!editing;
    pendingDay = date;
    await loadFeed();
    closeSheet(); vibrate([12, 40, 12]);
    if (currentView !== "home" && !wasEdit) show("home");
    if (currentView === "me") renderMe();
    const streak = streakOf(myPosts);
    const firstPost = myPostCount === 0 || (myPostCount === null && myPosts.length === 1);
    myPostCount = myPosts.length;
    if (isGuest()) { toast(firstPost ? "記録できました。登録すると、この記録をみんなに見せられます" : "記録しました"); renderSetupBanner(); return; }
    if (firstPost && !wasEdit) { toast("最初の記録ができました！あと少しで準備完了です"); setTimeout(() => runSetup(), 900); return; }
    if (!hadTypeBefore && myType && myType.ready) toast(`あさタイプが判定できました：${TYPES[myType.code].name}`);
    else toast(wasEdit ? "更新しました" : (streak >= 2 ? `投稿しました・${streak}日連続！` : "投稿しました"));
  } catch (err) {
    if (uploaded) await sb.storage.from("photos").remove([uploaded]).catch(() => {});
    setStatus("保存できませんでした：" + errText(err), true);
  } finally { btn.disabled = false; }
});

// ---------- me ----------
// one axis: "早起き型 23% [bar] 77% ゆっくり型"
function axisRow(ax, pct) {
  const r = el("div", "axis2");
  const on = pct >= ax.th;
  r.appendChild(el("div", "axis2-title", `${ax.icon} ${ax.title}`));
  const line = el("div", "axis2-line");
  const l = el("span", "axis2-side" + (on ? " on" : ""), `${ax.pos} ${pct}%`);
  const bar = el("div", "axis2-bar"); const fill = el("i"); fill.style.width = pct + "%"; bar.appendChild(fill);
  const rr = el("span", "axis2-side right" + (on ? "" : " on"), `${100 - pct}% ${ax.neg}`);
  line.append(l, bar, rr); r.appendChild(line);
  return r;
}
function typeHeader(c, code, kicker) {
  const info = TYPES[code];
  c.style.background = typeGrad(code);
  c.append(el("div", "kicker", kicker), el("div", "type-emoji", info.emoji));
  const h = el("h2"); h.append("あなたは「", el("span", null, info.name), "」"); c.appendChild(h);
  c.append(el("div", "code", code.split("").join(" ")), el("p", "catch", info.catch), el("p", null, info.desc));
}
function typeTraits(info) {
  const d = el("dl", "traits");
  [["口癖", `「${info.say}」`], ["朝の強み", info.strong], ["朝の弱点", info.weak], ["イメージ朝食", info.foods]].forEach(([k, v]) => d.append(el("dt", null, k), el("dd", null, v)));
  return d;
}
function renderTypeCard() {
  const slot = $("#type-slot"); slot.replaceChildren();
  const t = myType || computeType(myPosts);
  const sv = mySurvey && mySurvey.code && TYPES[mySurvey.code] ? mySurvey : null;
  const c = el("div", "type-card");
  if (!t.ready && !sv) {
    c.style.background = "linear-gradient(140deg,#FF8A3D,#FF3D7F 55%,#8B5CF6)";
    c.append(el("div", "kicker", "あさタイプ診断"), el("h2", null, "あなたの朝には、あなたらしさがある。"));
    c.appendChild(el("p", null, `直近30日の朝ごはんの記録から、あなたの朝の性格を8つのタイプに分けます。あと${Math.max(1, t.need - t.have)}日記録すると診断できます。`));
    const pr = el("div", "type-progress"); const i = el("i"); i.style.width = (t.have / t.need * 100) + "%"; pr.appendChild(i); c.appendChild(pr);
    const row = el("div", "btn-row");
    if (surveyAvailable) { const q = el("button", "btn sm", "1分アンケートで予想タイプを見る"); q.type = "button"; q.addEventListener("click", () => openSurvey(true)); row.appendChild(q); }
    const b = el("button", "btn sm ghost", "8つのタイプ"); b.type = "button"; b.addEventListener("click", () => show("types")); row.appendChild(b);
    c.appendChild(row); slot.appendChild(c); return;
  }
  if (!t.ready) {
    typeHeader(c, sv.code, "アンケートからの予想タイプ");
    const axes = el("div", "axes2"); AXES.forEach(ax => axes.appendChild(axisRow(ax, sv.pct[ax.key]))); c.appendChild(axes);
    c.appendChild(typeTraits(TYPES[sv.code]));
    c.appendChild(el("p", "small", `あと${Math.max(1, t.need - t.have)}日記録すると、毎日の記録からの診断に切り替わります。`));
    const pr = el("div", "type-progress"); const i = el("i"); i.style.width = (t.have / t.need * 100) + "%"; pr.appendChild(i); c.appendChild(pr);
    const row = el("div", "btn-row");
    const share = el("button", "btn sm"); share.type = "button"; share.append(svgUse("i-share"), "シェアする"); share.addEventListener("click", () => shareType(sv.code, sv.pct, true));
    const re = el("button", "btn sm ghost", "答えなおす"); re.type = "button"; re.addEventListener("click", () => openSurvey(true));
    row.append(share, re); c.appendChild(row); slot.appendChild(c); return;
  }
  typeHeader(c, t.code, "あなたのあさタイプ");
  const sub = el("div", "type-sec"); sub.appendChild(el("b", null, "あなたの朝の個性"));
  const axes = el("div", "axes2"); AXES.forEach(ax => axes.appendChild(axisRow(ax, t.pct[ax.key])));
  if (t.pct.R != null) axes.appendChild(axisRow(BONUS_AXIS, t.pct.R));
  sub.appendChild(axes); c.appendChild(sub);
  c.appendChild(typeTraits(TYPES[t.code]));
  const st = el("div", "type-sec"); st.appendChild(el("b", null, "あなたの直近30日"));
  const ul = el("ul", "type-stats");
  const add = (k, v) => { const li = el("li"); li.append(el("span", null, k), el("b", null, v)); ul.appendChild(li); };
  if (t.stats.wakeMedian != null) add("🌤️ 起床時間の中央値", fmtClock(t.stats.wakeMedian));
  else add("🌤️ 朝の時間の中央値（投稿時間から）", fmtClock(t.stats.morningMedian));
  add("🍽️ 平均朝食カテゴリー数", `${t.stats.avgCats.toFixed(1)}種類`);
  add("📅 朝食記録日数", `${t.n}日`);
  if (t.stats.topFood) add("🏆 最も多く登場した食べ物", t.stats.topFood);
  st.appendChild(ul); c.appendChild(st);
  if (sv && sv.code !== t.code) c.appendChild(el("p", "small", `アンケートでの予想は「${TYPES[sv.code].emoji} ${TYPES[sv.code].name}」でした。実際の朝は少しちがったようです。`));
  if (t.stats.proxyDays) c.appendChild(el("p", "small", `起きた時間の記録がない${t.stats.proxyDays}日は、朝ごはんを投稿した時間で代わりに判定しています。`));
  c.appendChild(el("p", "small", "性格の描写はエンターテインメントです。医学的な診断ではありません。"));
  const row = el("div", "btn-row");
  const share = el("button", "btn sm"); share.type = "button"; share.append(svgUse("i-share"), "診断結果をシェア"); share.addEventListener("click", () => shareType(t.code, t.pct, false));
  const all = el("button", "btn sm ghost", "ほかのタイプ"); all.type = "button"; all.addEventListener("click", () => show("types"));
  row.append(share, all); c.appendChild(row);
  slot.appendChild(c);
}
function renderTypesList() {
  const grid = $("#types-grid"); grid.replaceChildren();
  const mine = myType && myType.ready ? myType.code : (mySurvey && mySurvey.code) || "";
  Object.entries(TYPES).forEach(([code, t]) => {
    const d = el("div", "t" + (code === mine ? " me" : "")); d.style.background = typeGrad(code);
    const parts = [code[0] === "E" ? "早起き" : "ゆっくり", code[1] === "F" ? "充実" : "シンプル", code[2] === "S" ? "安定" : "自由"];
    d.append(el("div", "t-emoji", t.emoji), el("b", null, t.name), el("div", "t-catch", t.catch), el("div", "t-code", `${code}・${parts.join("・")}`));
    if (code === mine) d.appendChild(el("div", "t-me", "あなた"));
    grid.appendChild(d);
  });
}
$("#types-back").addEventListener("click", () => show("me"));
$("#acct-types").addEventListener("click", () => show("types"));

function wrapLines(ctx, text, maxW) {
  const out = []; let line = "";
  for (const ch of text) { if (ctx.measureText(line + ch).width > maxW && line) { out.push(line); line = ch; } else line += ch; }
  if (line) out.push(line); return out;
}
async function shareType(code, pct, predicted) {
  const info = TYPES[code];
  try { await document.fonts.ready; } catch {}
  const W = 1080, H = 1350, cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const x = cv.getContext("2d");
  const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, info.grad[0]); g.addColorStop(1, info.grad[1]); x.fillStyle = g; x.fillRect(0, 0, W, H);
  const rg = x.createRadialGradient(W - 140, 160, 10, W - 140, 160, 460); rg.addColorStop(0, "rgba(255,255,255,.35)"); rg.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = rg; x.fillRect(0, 0, W, H);
  const disp = '"M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", sans-serif', body = '"Zen Kaku Gothic New", "Hiragino Sans", sans-serif', emo = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  x.textBaseline = "top"; x.fillStyle = "#fff";
  x.globalAlpha = .92; x.font = `700 36px ${body}`; x.fillText(predicted ? "わたしの予想あさタイプ" : "わたしのあさタイプ", 90, 96);
  x.globalAlpha = 1; x.font = `150px ${emo}`; x.fillText(info.emoji, 80, 150);
  x.font = `800 100px ${disp}`; let y = 330;
  wrapLines(x, info.name, W - 180).forEach(l => { x.fillText(l, 90, y); y += 118; });
  x.globalAlpha = .9; x.font = `800 40px ${disp}`; x.fillText(code.split("").join("  "), 90, y + 4); y += 74;
  x.globalAlpha = 1; x.font = `700 46px ${body}`; wrapLines(x, info.catch, W - 180).forEach(l => { x.fillText(l, 90, y); y += 64; });
  y += 36;
  AXES.forEach(ax => {
    const v = pct[ax.key]; const on = v >= ax.th;
    x.font = `700 32px ${body}`;
    x.globalAlpha = on ? 1 : .65; x.fillText(`${ax.pos} ${v}%`, 90, y);
    x.globalAlpha = on ? .65 : 1; x.textAlign = "right"; x.fillText(`${100 - v}% ${ax.neg}`, W - 90, y); x.textAlign = "left";
    x.globalAlpha = .3; x.fillRect(90, y + 50, W - 180, 14);
    x.globalAlpha = 1; x.fillRect(90, y + 50, (W - 180) * v / 100, 14);
    y += 104;
  });
  x.globalAlpha = 1; x.font = `800 46px ${disp}`; x.fillText("あさログ", 90, H - 150);
  x.globalAlpha = .88; x.font = `500 30px ${body}`; x.fillText("朝ごはんの記録から、あなたの朝の性格がわかる", 90, H - 90);
  const blob = await new Promise(r => cv.toBlob(r, "image/png"));
  const file = new File([blob], `asalog-type-${code}.png`, { type: "image/png" });
  const text = `わたしのあさタイプは「${info.emoji} ${info.name}」（${code}）でした！ ${info.catch} #あさログ`;
  const url = location.origin + location.pathname;
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text, url }); return; }
    if (navigator.share) { await navigator.share({ text, url }); return; }
  } catch (e) { if (e && e.name === "AbortError") return; }
  const a2 = el("a"); a2.href = URL.createObjectURL(blob); a2.download = file.name; document.body.appendChild(a2); a2.click(); a2.remove();
  toast("画像を保存しました");
}

// ---------- 1分の朝アンケート ----------
$("#survey-skip").addEventListener("click", () => { if (surveyFromMenu) { show("me"); return; } store.set("asalog.survey.later", 1); enter(); });
$("#survey-back").addEventListener("click", () => { if (surveyStep > 0) { surveyStep--; renderSurveyStep(); } });
$("#acct-survey").addEventListener("click", () => openSurvey(true));
let mySurvey = null, surveyAvailable = true, surveyAns = {}, surveyStep = 0, surveyFromMenu = false;
async function loadSurvey() {
  const { data, error } = await sb.from("surveys").select("*").eq("user_id", uid).maybeSingle();
  if (error) { surveyAvailable = false; mySurvey = null; return; }
  surveyAvailable = true;
  mySurvey = data ? { ...data, pct: (data.answers && data.answers._pct) || null } : null;
  if (mySurvey && !mySurvey.pct) { const r = surveyType(mySurvey.answers || {}); if (r) mySurvey.pct = r.pct; }
}
function needsSurvey() { return surveyAvailable && !mySurvey && !store.get("asalog.survey.later"); }
function openSurvey(fromMenu) {
  surveyFromMenu = !!fromMenu; $("#survey-steps").hidden = !!fromMenu; surveyAns = mySurvey ? { ...(mySurvey.answers || {}) } : {}; delete surveyAns._pct; surveyStep = 0;
  showOnly("survey"); renderSurveyStep();
}
function renderSurveyStep() {
  const box = $("#survey-body"); box.replaceChildren();
  const prog = $("#survey-progress i"); prog.style.width = (surveyStep / SURVEY.length * 100) + "%";
  setText("#survey-count", surveyStep < SURVEY.length ? `${surveyStep + 1} / ${SURVEY.length}` : "");
  $("#survey-back").style.visibility = surveyStep === 0 || surveyStep >= SURVEY.length ? "hidden" : "visible";
  $("#survey-skip").style.visibility = surveyStep >= SURVEY.length ? "hidden" : "visible";
  if (surveyStep >= SURVEY.length) { renderSurveyResult(); return; }
  const q = SURVEY[surveyStep];
  box.appendChild(el("h2", "survey-q", q.q));
  const list = el("div", "survey-opts");
  q.opts.forEach(([label], i) => {
    const b = el("button", "survey-opt", label); b.type = "button"; b.setAttribute("aria-pressed", String(surveyAns[q.id] === i));
    b.addEventListener("click", () => { surveyAns[q.id] = i; vibrate(8); b.setAttribute("aria-pressed", "true"); setTimeout(() => { surveyStep++; renderSurveyStep(); }, 160); });
    list.appendChild(b);
  });
  box.appendChild(list);
}
async function renderSurveyResult() {
  const box = $("#survey-body");
  const r = surveyType(surveyAns);
  if (!r) { surveyStep = 0; renderSurveyStep(); return; }
  const makerOpt = SURVEY.find(q => q.id === "maker").opts[surveyAns.maker];
  if (makerOpt) store.set("asalog.last", { ...(store.get("asalog.last") || {}), maker: makerOpt[1] });
  const { error } = await sb.from("surveys").upsert({ user_id: uid, answers: { ...surveyAns, _pct: r.pct }, code: r.code }, { onConflict: "user_id" });
  if (!error) mySurvey = { answers: surveyAns, code: r.code, pct: r.pct };
  const c = el("div", "type-card");
  typeHeader(c, r.code, "アンケートからの予想タイプ");
  const axes = el("div", "axes2"); AXES.forEach(ax => axes.appendChild(axisRow(ax, r.pct[ax.key]))); c.appendChild(axes);
  c.appendChild(typeTraits(TYPES[r.code]));
  c.appendChild(el("p", "small", "これはアンケートからの予想です。7日分記録すると、毎日の記録からの診断に切り替わります。予想とのちがいも楽しんでください。"));
  box.replaceChildren(c);
  const go = el("button", "btn yolk block", surveyFromMenu ? "閉じる" : "次へ"); go.type = "button";
  go.addEventListener("click", () => { updateMyType(); if (surveyFromMenu) show("me"); else enter(); });
  box.appendChild(go);
  $("#survey-progress i").style.width = "100%";
  if (error) toast("回答を保存できませんでした");
}
// ---------- わたし ----------
const META_TAB = "asalog.metab";
let calMonth = null; // [year, monthIndex]
function setMeTab(t) {
  ["rec", "type", "set"].forEach(k => { $("#me-" + k).hidden = k !== t; $("#metab-" + k).checked = k === t; });
  store.set(META_TAB, t);
}
document.querySelectorAll("input[name=metab]").forEach(r => r.addEventListener("change", () => { setMeTab(r.value); window.scrollTo(0, 0); }));
function renderMe() {
  renderProjects();
  if (!me) return;
  setMeTab(store.get(META_TAB) || "rec");
  const av = $("#me-av"); av.textContent = me.nickname.slice(0, 1); av.style.background = colorOf(uid);
  const nm = $("#me-name"); nm.replaceChildren(me.nickname);
  if (myType && myType.ready) nm.appendChild(el("span", "pill type", TYPES[myType.code].name));
  if (isAdmin()) nm.appendChild(el("span", "badge owner", "管理者"));
  setText("#me-sub", `${new Date(me.created_at).toLocaleDateString("ja-JP")} から参加${me.bio ? "・" + me.bio : ""}`);
  renderTypeCard();
  renderFavList();
  renderSettingsSummary();
  const mine = myPosts;
  const eaten = mine.filter(p => !p.skipped);
  // stats
  const now = new Date(), monthKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  $("#s-count").replaceChildren(String(mine.length), el("small", null, "回"));
  $("#s-streak").replaceChildren(String(streakOf(mine)), el("small", null, "日"));
  $("#s-month").replaceChildren(String(mine.filter(p => p.date.startsWith(monthKey)).length), el("small", null, "日"));
  const foodCount = {};
  eaten.forEach(p => {
    const tags = (p.tags || []).filter(t => FOOD_NAMES.includes(t));
    if (tags.length) tags.forEach(t => { foodCount[t] = (foodCount[t] || 0) + 1; });
    else if (p.menu) foodCount["その他"] = (foodCount["その他"] || 0) + 1;
  });
  const ranked = Object.entries(foodCount).sort((a, b) => b[1] - a[1]);
  const emojiOf = (n) => (FOODS.find(f => f[0] === n) || [, "🍽️"])[1];
  const top = ranked.find(([n]) => n !== "その他");
  $("#s-top").replaceChildren(top ? emojiOf(top[0]) : "–");
  if (top) $("#s-top").title = top[0];
  // calendar
  renderCalendar();
  // food ranking
  const rank = $("#food-rank"); rank.replaceChildren();
  if (!ranked.length) rank.appendChild(el("p", "hint", "記録すると、よく食べたものがここに並びます。"));
  ranked.slice(0, 8).forEach(([n, c]) => {
    const r = el("div", "rank-row");
    const bar = el("div", "rank-bar"); const fill = el("i"); fill.style.width = Math.max(6, c / ranked[0][1] * 100) + "%"; bar.appendChild(fill);
    r.append(el("span", "rank-e", emojiOf(n)), el("span", "rank-n", n), bar, el("span", "rank-c", c + "回"));
    rank.appendChild(r);
  });
  // balance
  const bal = $("#bal-grid"); bal.replaceChildren();
  const BAL_ICON = { staple: "🍚", main: "🍳", side: "🥗", soup: "🍲", dairy: "🥛", fruit: "🍎" };
  Object.keys(BAL_ICON).forEach(k => {
    const n = eaten.filter(p => (p.balance || []).includes(k)).length;
    const pctv = eaten.length ? Math.round(n / eaten.length * 100) : 0;
    const t = el("div", "bal-t"); const meter = el("div", "bal-m"); const f = el("i"); f.style.width = pctv + "%"; meter.appendChild(f);
    t.append(el("span", "bal-e", BAL_ICON[k]), el("b", null, BAL_LABEL[k] || k), el("span", "bal-p", eaten.length ? pctv + "%" : "–"), meter);
    bal.appendChild(t);
  });
  // makers
  const counts = {}; let total = 0;
  mine.forEach(p => { if (p.skipped) { counts.skip = (counts.skip || 0) + 1; total++; } else if (p.maker) { counts[p.maker] = (counts[p.maker] || 0) + 1; total++; } });
  const stack = $("#maker-stack"), legend = $("#maker-legend"); stack.replaceChildren(); legend.replaceChildren();
  if (!total) legend.appendChild(el("span", null, "記録するときに作った人を選ぶと、ここに割合が出ます。"));
  [...MAKERS.map(m => m[0]), "skip"].forEach(k => {
    if (!counts[k]) return;
    const color = k === "skip" ? "var(--line)" : MAKER_COLOR[k];
    const sp = el("span"); sp.style.width = (counts[k] / total * 100) + "%"; sp.style.background = color; stack.appendChild(sp);
    const li = el("span"); const i = el("i"); i.style.background = color;
    li.append(i, `${k === "skip" ? "食べなかった" : MAKER_LABEL[k]} ${Math.round(counts[k] / total * 100)}%`); legend.appendChild(li);
  });
  // sleep (secondary)
  const byDate = new Map(mine.map(p => [p.date, p]));
  const chart = $("#chart"); chart.replaceChildren();
  const sleeps = [], wakes = [];
  for (let i = 13; i >= 0; i--) {
    const dt = new Date(); dt.setDate(dt.getDate() - i);
    const p = byDate.get(ymd(dt));
    const row = el("div", "chart-row" + (p ? "" : " nodata"));
    row.appendChild(el("span", null, `${dt.getMonth() + 1}/${dt.getDate()}${WEEK[dt.getDay()]}`));
    row.appendChild(sleepBar(p || {}, i === 0));
    const m = p ? sleepMinutes(p.bed, p.wake) : null;
    row.appendChild(el("span", "dur", m == null ? "" : `${(m / 60).toFixed(1)}h`));
    chart.appendChild(row);
    if (m != null) sleeps.push(m);
    const w = p ? toMin(p.wake) : null; if (w != null) wakes.push(w);
  }
  setText("#sleep-sum", sleeps.length || wakes.length
    ? [sleeps.length ? `平均睡眠 ${(sleeps.reduce((a, b) => a + b, 0) / sleeps.length / 60).toFixed(1)}時間` : "", wakes.length ? `平均起床 ${fmtClock(wakes.reduce((a, b) => a + b, 0) / wakes.length)}` : ""].filter(Boolean).join("・")
    : "まだ記録がありません");
}
function renderCalendar() {
  const now = new Date();
  if (!calMonth) calMonth = [now.getFullYear(), now.getMonth()];
  const [y, m] = calMonth;
  setText("#cal-title", `${y}年${m + 1}月の朝ごはん`);
  const first = myPosts.reduce((a, p) => (a && a < p.date ? a : p.date), null);
  const minKey = first ? first.slice(0, 7) : `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  const curKey = `${y}-${pad(m + 1)}`;
  $("#cal-prev").disabled = curKey <= minKey;
  $("#cal-next").disabled = y > now.getFullYear() || (y === now.getFullYear() && m >= now.getMonth());
  const monthPosts = myPosts.filter(p => p.date.startsWith(curKey)).sort((a, b) => a.date.localeCompare(b.date));
  const byDate = new Map(monthPosts.map(p => [p.date, p]));
  const cal = $("#cal"); cal.replaceChildren();
  WEEK.forEach((w, i) => cal.appendChild(el("span", "cal-w" + (i === 0 ? " sun" : i === 6 ? " sat" : ""), w)));
  const startDow = new Date(y, m, 1).getDay(), days = new Date(y, m + 1, 0).getDate(), todayKey = ymd(now);
  for (let i = 0; i < startDow; i++) cal.appendChild(el("span", "cal-d blank"));
  for (let d = 1; d <= days; d++) {
    const key = `${curKey}-${pad(d)}`, p = byDate.get(key);
    const c = el(p ? "button" : "span", "cal-d" + (key === todayKey ? " today" : "") + (key > todayKey ? " future" : "") + (p ? " has" : "") + (p && p.skipped ? " skip" : ""));
    if (p) {
      c.type = "button"; c.setAttribute("aria-label", `${m + 1}月${d}日 ${p.skipped ? "食べなかった" : (p.menu || (p.tags || []).join("、") || "朝ごはん")}`);
      const src = photoSrc(p);
      if (src) { const img = el("img"); img.alt = ""; img.loading = "lazy"; img.src = src; c.appendChild(img); }
      else { c.style.background = p.skipped ? "var(--surface-2)" : textBg(p); c.appendChild(el("span", "cal-e", mealEmoji(p))); }
      c.addEventListener("click", () => openStory(monthPosts, monthPosts.indexOf(p)));
    }
    c.appendChild(el("span", "cal-n", String(d)));
    cal.appendChild(c);
  }
  setText("#cal-hint", monthPosts.length ? `${monthPosts.filter(p => !p.skipped).length}日分の朝ごはん。日付をタップすると、その朝の記録が見られます。` : "この月の記録はまだありません。");
}
$("#cal-prev").addEventListener("click", () => { const [y, m] = calMonth; calMonth = m === 0 ? [y - 1, 11] : [y, m - 1]; renderCalendar(); });
$("#cal-next").addEventListener("click", () => { const [y, m] = calMonth; calMonth = m === 11 ? [y + 1, 0] : [y, m + 1]; renderCalendar(); });
let reminder = null; // { enabled, remind_at } or null (= default)
async function loadReminder() {
  const { data, error } = await sb.from("reminder_settings").select("enabled,remind_at").eq("user_id", uid).maybeSingle();
  if (error) { $("#rem-row").hidden = true; return; }
  $("#rem-row").hidden = false;
  reminder = data || null;
  const on = reminder ? reminder.enabled : true, at = reminder ? reminder.remind_at : "08:00";
  $("#rem-on").checked = on; $("#rem-time").value = at; $("#rem-time").disabled = !on;
  const sub = pushSupported() ? await currentSub() : null;
  $("#rem-nopush").hidden = !!sub;
  setText("#rem-sum", !sub ? "スマホ通知がオフ" : on ? `毎朝 ${at.replace(/^0/, "")}` : "オフ");
}
$("#rem-on").addEventListener("change", () => { $("#rem-time").disabled = !$("#rem-on").checked; });
$("#rem-push").addEventListener("click", () => { if (pushSupported()) openSetupPush("me"); else openSetupApp("me"); });
$("#rem-save").addEventListener("click", async () => {
  const st = $("#rem-status"); st.classList.remove("err");
  let t = $("#rem-time").value || "08:00";
  if (!/^\d{2}:\d{2}$/.test(t)) { st.textContent = "時刻を選んでください。"; st.classList.add("err"); return; }
  const { error } = await sb.from("reminder_settings").upsert({ user_id: uid, enabled: $("#rem-on").checked, remind_at: t }, { onConflict: "user_id" });
  if (error) { st.textContent = "保存できませんでした：" + errText(error); st.classList.add("err"); return; }
  st.textContent = ""; toast($("#rem-on").checked ? `毎朝 ${t.replace(/^0/, "")} に通知します` : "毎朝の通知をオフにしました");
  loadReminder();
});
async function renderSettingsSummary() {
  $("#guest-reg").hidden = !isGuest();
  if (isGuest()) { $("#rem-row").hidden = true; $("#acct-google-row").hidden = true; return; }
  loadReminder(); renderLoginMethods();
  setText("#set-name", me.nickname);
  const aff = AFF_LABEL[myPrivate.affiliation];
  setText("#set-meta", ["名前・色・ひとこと", aff ? `立場：${aff}${myPrivate.university ? "（" + myPrivate.university + "）" : ""}` : "立場：未回答"].join("　"));
  const sub = (typeof pushSupported === "function" && pushSupported()) ? await currentSub() : null;
  setText("#set-push", sub ? "通知オン ›" : "›");
}


// ---------- いつもの朝ごはん ----------
async function loadFavorites() {
  const { data, error } = await sb.from("favorites").select("*").eq("user_id", uid).order("sort").order("created_at");
  favAvailable = !error; favorites = error ? [] : (data || []);
  renderFavRow(); if (currentView === "me") renderFavList();
}
const favText = (f) => [...(f.foods || []), ...(f.other ? [f.other] : [])].join("、") || "（中身なし）";
function renderFavRow() {
  const row = $("#fav-row"); row.replaceChildren();
  if (!favAvailable) return;
  favorites.forEach(f => {
    const b = el("button", "fav-chip"); b.type = "button"; b.dataset.id = f.id; b.setAttribute("aria-pressed", "false");
    b.append(el("b", null, f.name), el("span", null, favText(f)));
    b.addEventListener("click", () => applyFavorite(f, b));
    row.appendChild(b);
  });
  if (!favorites.length) {
    const b = el("button", "fav-chip add", "＋ いつもの朝ごはんを登録"); b.type = "button";
    b.addEventListener("click", () => openFavEditor(null, currentSelection()));
    row.appendChild(b);
  }
}
function applyFavorite(f, btn) {
  const foods = (f.foods || []).filter(x => FOOD_NAMES.includes(x));
  G.food.set(f.other ? [...foods, "その他"] : foods);
  $("#menu-other").value = f.other || ""; $("#menu-other").hidden = !f.other;
  if (f.maker) G.maker.set(f.maker);
  skipped = false; syncForm();
  document.querySelectorAll("#fav-row .fav-chip").forEach(c => c.setAttribute("aria-pressed", String(c === btn)));
  vibrate(10); syncFavSave(); updateDetailSummary();
}
function currentSelection() {
  const sel = G.food.get();
  return { foods: sel.filter(x => x !== "その他"), other: sel.includes("その他") ? $("#menu-other").value.trim() : "", maker: G.maker.get() };
}
function syncFavSave() {
  const c = currentSelection(); c.foods = c.foods.filter(x => x !== NONE);
  const has = !skipped && (c.foods.length || c.other);
  const same = favorites.some(f => (f.foods || []).join() === c.foods.join() && (f.other || "") === c.other);
  $("#fav-save-current").hidden = !favAvailable || !has || same || favorites.length >= 12;
}
$("#g-food").addEventListener("click", () => setTimeout(() => { document.querySelectorAll("#fav-row .fav-chip").forEach(c => c.setAttribute("aria-pressed", "false")); syncFavSave(); }, 0));
$("#menu-other").addEventListener("input", syncFavSave);
$("#fav-save-current").addEventListener("click", () => openFavEditor(null, currentSelection()));

function renderFavList() {
  const list = $("#fav-list"); list.replaceChildren();
  $("#fav-card").hidden = !favAvailable;
  if (!favorites.length) list.appendChild(el("p", "hint", "まだ登録がありません。「＋ 追加」から登録できます。"));
  favorites.forEach(f => {
    const b = el("button", "fav-item"); b.type = "button";
    const t = el("div"); t.append(el("b", null, f.name), el("span", null, favText(f) + (f.maker && MAKER_CHOICES.find(m => m[0] === f.maker) ? "・" + MAKER_CHOICES.find(m => m[0] === f.maker)[1] : "")));
    b.append(t, el("span", "chev", "›")); b.addEventListener("click", () => openFavEditor(f));
    list.appendChild(b);
  });
  $("#fav-add").disabled = favorites.length >= 12;
}
const FG = {
  food: choiceGroup($("#fav-food"), FOODS.filter(f => f[0] !== NONE).map(([n, e]) => [n, n, e]), true, () => { $("#fav-other").hidden = !FG.food.get().includes("その他"); }),
  maker: choiceGroup($("#fav-maker"), MAKER_CHOICES, false),
};
let favEditing = null, favReturnToSheet = false;
function openFavEditor(f, preset) {
  favEditing = f || null;
  const src = f || preset || {};
  const foods = (src.foods || []).filter(x => FOOD_NAMES.includes(x));
  FG.food.set(src.other ? [...foods, "その他"] : foods);
  $("#fav-other").value = src.other || ""; $("#fav-other").hidden = !src.other;
  FG.maker.set(src.maker || "");
  $("#fav-name").value = f ? f.name : (foods.length ? foods.slice(0, 2).join("と") : "");
  setText("#fav-title", f ? "いつものを編集" : "いつものを登録"); setText("#fav-submit", f ? "保存する" : "登録する");
  $("#fav-del").hidden = !f; $("#fav-del").dataset.armed = ""; $("#fav-del").textContent = "削除"; $("#fav-del").disabled = false;
  setText("#fav-status", "");
  favReturnToSheet = !$("#sheet").hidden;
  $("#fav-sheet").hidden = false; document.body.style.overflow = "hidden";
}
function closeFavEditor() { $("#fav-sheet").hidden = true; if ($("#sheet").hidden) document.body.style.overflow = ""; }
$("#fav-close").addEventListener("click", closeFavEditor);
$("#fav-sheet").addEventListener("click", (e) => { if (e.target.id === "fav-sheet") closeFavEditor(); });
$("#fav-add").addEventListener("click", () => openFavEditor(null));
$("#fav-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const st = $("#fav-status"); st.classList.remove("err");
  const name = $("#fav-name").value.trim();
  const sel = FG.food.get(); const foods = sel.filter(x => x !== "その他"); const other = sel.includes("その他") ? $("#fav-other").value.trim() : "";
  if (!name) { st.textContent = "名前を入れてください。"; st.classList.add("err"); return; }
  if (!foods.length && !other) { st.textContent = "食べるものを1つ以上選んでください。"; st.classList.add("err"); return; }
  const row = { name, foods, other, maker: FG.maker.get() };
  const btn = $("#fav-submit"); btn.disabled = true;
  const { error } = favEditing ? await sb.from("favorites").update(row).eq("id", favEditing.id) : await sb.from("favorites").insert({ ...row, sort: favorites.length });
  btn.disabled = false;
  if (error) { st.textContent = /12件/.test(error.message || "") ? "いつもの朝ごはんは12件まで登録できます。" : "保存できませんでした：" + errText(error); st.classList.add("err"); return; }
  await loadFavorites(); closeFavEditor(); syncFavSave();
  toast(favEditing ? "保存しました" : "「いつもの」に登録しました");
});
$("#fav-del").addEventListener("click", () => {
  if (!favEditing) return;
  armed($("#fav-del"), async () => {
    const { error } = await sb.from("favorites").delete().eq("id", favEditing.id);
    if (error) throw error;
    await loadFavorites(); closeFavEditor(); toast("削除しました");
  }, "削除する？");
});

// ---------- export / import / account ----------
const CSV_COLS = ["date", "nickname", "visibility", "bed", "wake", "breakfast_time", "sleep_minutes", "skipped", "menu", "made_by", "tags", "balance", "wake_feeling", "place", "with", "eating_time", "satisfaction", "mood", "note", "has_photo", "photo_hidden"];
function csvRow(p) {
  return [p.date, nameOf(p.author), p.visibility === "private" ? "自分だけ" : "公開", p.bed, p.wake, p.skipped ? "" : p.bft, p.sleep_min ?? "", p.skipped ? "1" : "0", p.menu,
    MAKER_LABEL[p.maker] || "", (p.tags || []).join(" "), (p.balance || []).map(b => BAL_LABEL[b]).join(" "), FEEL_LABEL[p.feel] || "", PLACE_LABEL[p.place] || "",
    WITH_LABEL[p.with_whom] || "", DUR_LABEL[p.dur] || "", p.sat || "", MOOD_LABEL[p.mood] || "", p.note, p.photo_path ? "1" : "0", p.photo_hidden ? "1" : "0"]
    .map(v => { v = v == null ? "" : String(v); return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; }).join(",");
}
const toCsv = (list) => "\ufeff" + CSV_COLS.join(",") + "\n" + list.map(csvRow).join("\n");
const stamp = () => todayKey().replace(/-/g, "");
function download(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = el("a"); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
$("#acct-json").addEventListener("click", () => download(`asalog_mydata_${stamp()}.json`, JSON.stringify({ exportedAt: new Date().toISOString(), app: "asalog-web", profile: { nickname: me.nickname, bio: me.bio, color: me.color, type: myType && myType.ready ? myType.code : "", affiliation: AFF_LABEL[myPrivate.affiliation] || "", university: myPrivate.university || "" }, records: myPosts.map(({ author, ...r }) => r) }, null, 2), "application/json"));
$("#acct-csv").addEventListener("click", () => download(`asalog_records_${stamp()}.csv`, toCsv(myPosts.slice().sort((a, b) => a.date.localeCompare(b.date))), "text/csv"));
const pick = (v, list) => list.some(o => o[0] === v) ? v : "";
$("#import-file").addEventListener("change", async (e) => {
  const f = e.target.files && e.target.files[0]; e.target.value = ""; if (!f) return;
  try {
    const json = JSON.parse(await f.text());
    const recs = Array.isArray(json.records) ? json.records : [];
    const have = new Set(myPosts.map(p => p.date));
    const rows = recs.filter(r => r && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && !have.has(r.date)).map(r => ({
      author: uid, date: r.date, visibility: (r._vis === "private" || r.visibility === "private") ? "private" : "public", skipped: !!r.skipped,
      menu: String(r.menu || "").slice(0, 80), bed: normTime(r.bed), wake: normTime(r.wake), bft: r.skipped ? "" : normTime(r.bft),
      sleep_min: sleepMinutes(normTime(r.bed), normTime(r.wake)), maker: pick(r.maker, MAKERS), tags: Array.isArray(r.tags) ? r.tags.map(String).slice(0, 40) : [],
      balance: Array.isArray(r.balance) ? r.balance.filter(b => BAL_LABEL[b]) : [], feel: pick(String(r.feel || ""), FEELS), place: pick(r.place, PLACES),
      with_whom: pick(r.with || r.with_whom, WITHS), dur: pick(r.dur, DURS), sat: pick(String(r.sat || ""), SATS), mood: pick(r.mood, MOODS),
      note: String(r.note || "").slice(0, 300), photo_path: null, photo_hidden: false,
    }));
    if (!rows.length) { toast("取り込める新しい記録はありませんでした"); return; }
    const { error } = await sb.from("posts").insert(rows);
    if (error) throw error;
    await loadFeed(); renderMe();
    toast(`${rows.length}件を取り込みました`);
  } catch (err) { setText("#acct-status", "取り込めませんでした：" + errText(err)); }
});
$("#acct-passbtn").addEventListener("click", async () => {
  const p = $("#acct-newpass").value;
  if (p.length < 8) { setText("#acct-status", "パスワードは8文字以上にしてください。"); return; }
  const { error } = await sb.auth.updateUser({ password: p });
  if (error) setText("#acct-status", "変更できませんでした：" + errText(error)); else { toast("パスワードを変更しました"); $("#acct-newpass").value = ""; }
});
$("#acct-del").addEventListener("click", async () => {
  if ($("#acct-del-confirm").value.trim() !== "削除") { setText("#acct-status", "確認のため「削除」と入力してください。"); return; }
  const b = $("#acct-del"); b.disabled = true; setText("#acct-status", "削除しています…");
  try {
    for (;;) {
      const { data: files } = await sb.storage.from("photos").list(uid, { limit: 100 });
      if (!files || !files.length) break;
      const { error } = await sb.storage.from("photos").remove(files.map(f => `${uid}/${f.name}`));
      if (error) throw error;
    }
    const { error } = await sb.rpc("delete_my_account");
    if (error) throw error;
    await sb.auth.signOut();
  } catch (err) { setText("#acct-status", "削除できませんでした：" + errText(err)); b.disabled = false; }
});

// ---------- admin ----------
let adminProfiles = [], adminCounts = {}, adminPrivCounts = {}, adminPrivate = {};
let adminGuests = 0;
async function loadAdmin() {
  if (!isAdmin()) return;
  const [{ data: profs }, { data: all }, { data: privs }] = await Promise.all([
    sb.from("profiles").select("*").order("created_at", { ascending: true }),
    sb.from("posts").select("id,author,visibility").limit(20000),
    sb.from("profile_private").select("user_id,affiliation,university"),
  ]);
  let guestIds = new Set();
  try { const { data: gids } = await sb.rpc("admin_guest_ids"); guestIds = new Set((gids || []).map(g => typeof g === "string" ? g : Object.values(g)[0])); } catch {}
  adminGuests = (profs || []).filter(p => guestIds.has(p.id)).length;
  adminProfiles = (profs || []).filter(p => !guestIds.has(p.id));
  adminPrivate = {}; (privs || []).forEach(v => { adminPrivate[v.user_id] = v; });
  const affCnt = { student: 0, worker: 0, other: 0 }; adminProfiles.forEach(p => { const a = (adminPrivate[p.id] || {}).affiliation; if (affCnt[a] != null) affCnt[a]++; });
  setText("#a-aff", `大学生 ${affCnt.student}・社会人 ${affCnt.worker}・その他 ${affCnt.other}・未回答 ${adminProfiles.length - affCnt.student - affCnt.worker - affCnt.other}${adminGuests ? `　／　登録前のゲスト ${adminGuests}人` : ""}`);
  const pub = (all || []).filter(p => p.visibility === "public");
  adminCounts = {}; adminPrivCounts = {};
  (all || []).forEach(p => { const t = p.visibility === "public" ? adminCounts : adminPrivCounts; t[p.author] = (t[p.author] || 0) + 1; });
  loadAdminPj();
  setText("#a-posts", pub.length); setText("#a-private", (all || []).length - pub.length); setText("#a-members-n", adminProfiles.length);
  renderAdmin();
}
function renderAdmin() {
  const cnt = { active: 0, pending: 0, blocked: 0 };
  adminProfiles.forEach(p => { cnt[p.status] = (cnt[p.status] || 0) + 1; });
  setText("#a-active", cnt.active); setText("#a-pending", cnt.pending); setText("#a-blocked", cnt.blocked);
  const order = { pending: 0, active: 1, blocked: 2 };
  const list = adminProfiles.slice().sort((a, b) => (order[a.status] - order[b.status]) || a.created_at.localeCompare(b.created_at));
  const box = $("#a-members"); box.replaceChildren();
  list.forEach(m => {
    const st = m.role === "admin" ? "owner" : m.status;
    const row = el("div", "member");
    const av = el("div", "avatar", (m.nickname || "?").slice(0, 1)); av.style.background = COLORS.includes(m.color) ? m.color : "#8A93A6";
    const info = el("div");
    const nm = el("div", "nm"); nm.append(m.nickname, el("span", "badge " + st, STATUS_LABEL[st]));
    if (TYPES[m.type_code]) nm.appendChild(el("span", "pill", TYPES[m.type_code].name));
    const pv = adminPrivate[m.id];
    if (pv && AFF_LABEL[pv.affiliation]) nm.appendChild(el("span", "pill", AFF_LABEL[pv.affiliation] + (pv.university ? "・" + pv.university : "")));
    const n = adminCounts[m.id] || 0, np = adminPrivCounts[m.id] || 0;
    info.append(nm, el("div", "sub", `${new Date(m.created_at).toLocaleDateString("ja-JP")} 登録・公開 ${n}件・自分だけ ${np}件${m.bio ? "・" + m.bio : ""}`));
    row.append(av, info);
    const acts = el("div", "acts");
    const mk = (label, fn, cls) => { const b = el("button", "pill-btn" + (cls ? " " + cls : ""), label); b.type = "button"; b.addEventListener("click", () => fn(b)); acts.appendChild(b); };
    if (n + np) mk(`記録を見る（${n + np}件）`, () => openMemberRecords(m));
    if (m.id !== uid) {
      if (m.status === "pending") mk("承認する", () => updateMember(m.id, { status: "active" }));
      if (m.status === "active") mk("参加を停止", (b) => armed(b, () => updateMember(m.id, { status: "blocked" })), "danger");
      if (m.status === "blocked") mk("停止を解除", () => updateMember(m.id, { status: "active" }));
      if (m.status === "active") mk(m.role === "admin" ? "管理者から外す" : "管理者にする", (b) => armed(b, () => updateMember(m.id, { role: m.role === "admin" ? "member" : "admin" })));
      if (n) mk(`公開投稿を削除（${n}件）`, (b) => armed(b, async () => {
        const { data } = await sb.from("posts").select("id,photo_path").eq("author", m.id).eq("visibility", "public");
        const paths = (data || []).map(p => p.photo_path).filter(Boolean);
        if (paths.length) await sb.storage.from("photos").remove(paths);
        const { error } = await sb.from("posts").delete().eq("author", m.id).eq("visibility", "public");
        if (error) throw error;
        await loadAdmin(); await loadFeed(); toast("削除しました");
      }), "danger");
    }
    if (acts.childNodes.length) row.appendChild(acts);
    box.appendChild(row);
  });
  $("#a-group").value = config.group_name || "";
  $("#a-welcome").value = config.welcome || "";
  (config.approval === "manual" ? $("#appr-manual") : $("#appr-auto")).checked = true;
}
async function openMemberRecords(m) {
  const panel = $("#a-records"), list = $("#a-records-list");
  setText("#a-records-title", `${m.nickname} さんの記録`);
  list.replaceChildren(el("p", "hint", "読み込み中…"));
  panel.hidden = false; panel.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "start" });
  const { data, error } = await sb.from("posts").select("*").eq("author", m.id).order("date", { ascending: false }).limit(500);
  if (error) { list.replaceChildren(el("p", "hint", "読み込めませんでした：" + errText(error))); return; }
  profiles[m.id] = profiles[m.id] || m;
  list.replaceChildren();
  if (!data.length) { list.appendChild(el("p", "hint", "記録はまだありません。")); return; }
  data.forEach(p => list.appendChild(card(p, { noPhoto: true, readOnly: true, showDate: true })));
}
$("#a-records-close").addEventListener("click", () => { $("#a-records").hidden = true; });
async function updateMember(id, patch) {
  const { error } = await sb.from("profiles").update(patch).eq("id", id);
  if (error) { toast("変更できませんでした"); return; }
  await loadAdmin(); await loadFeed().catch(() => {}); toast("変更しました");
}
$("#a-save").addEventListener("click", async () => {
  const patch = { approval: $("#appr-manual").checked ? "manual" : "auto", group_name: $("#a-group").value.trim(), welcome: $("#a-welcome").value.trim() };
  const { data, error } = await sb.from("app_config").update(patch).eq("id", 1).select().maybeSingle();
  if (error) { toast("保存できませんでした"); return; }
  if (data) config = data;
  setText("#group-name", config.group_name || "");
  toast("設定を保存しました");
});
$("#a-copy").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(redirectUrl()); toast("URLをコピーしました"); } catch { toast(redirectUrl()); }
});
$("#a-json").addEventListener("click", async () => {
  const { data: all, error } = await sb.from("posts").select("*").order("date").limit(20000);
  if (error) { toast("書き出せませんでした"); return; }
  const nick = Object.fromEntries(adminProfiles.map(p => [p.id, p.nickname]));
  download(`asalog_all_${stamp()}.json`, JSON.stringify({
    exportedAt: new Date().toISOString(), app: "asalog-web", config: { approval: config.approval, group_name: config.group_name },
    members: adminProfiles.map(p => ({ id: p.id, nickname: p.nickname, bio: p.bio, status: p.status, role: p.role, type: p.type_code || "", created_at: p.created_at })),
    posts: (all || []).map(p => ({ ...p, nickname: nick[p.author] || "" })),
    surveys: await sb.from("surveys").select("*").then(r => (r.data || []).map(x => ({ ...x, nickname: nick[x.user_id] || "" }))).catch(() => []),
  }, null, 2), "application/json");
});
$("#a-csv").addEventListener("click", async () => {
  const { data: all, error } = await sb.from("posts").select("*").order("date").limit(20000);
  if (error) { toast("書き出せませんでした"); return; }
  adminProfiles.forEach(p => { profiles[p.id] = profiles[p.id] || p; });
  download(`asalog_all_records_${stamp()}.csv`, toCsv(all || []), "text/csv");
});

// ---------- home screen tutorial ----------
const A2HS_NEVER = "asalog.a2hs.never", A2HS_SHOWN = "asalog.a2hs.shown";
let installEvent = null;
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
const detectOS = () => /android/i.test(navigator.userAgent || "") ? "android" : "ios";
function syncA2HSTab() { const a = $("#a2hs-android").checked; $("#a2hs-steps-ios").hidden = a; $("#a2hs-steps-android").hidden = !a; $("#a2hs-install").hidden = !(a && installEvent); }
function openA2HS(fromMenu) {
  (detectOS() === "android" ? $("#a2hs-android") : $("#a2hs-ios")).checked = true;
  $("#a2hs-never").checked = !!store.get(A2HS_NEVER);
  $("#a2hs-never").closest("label").hidden = !!fromMenu && !!store.get(A2HS_NEVER);
  syncA2HSTab(); $("#a2hs").hidden = false; document.body.style.overflow = "hidden";
}
function closeA2HS() { if ($("#a2hs-never").checked) store.set(A2HS_NEVER, true); $("#a2hs").hidden = true; document.body.style.overflow = ""; }
function maybeShowA2HS() {
  if (isStandalone() || store.get(A2HS_NEVER)) return;
  try { if (sessionStorage.getItem(A2HS_SHOWN)) return; sessionStorage.setItem(A2HS_SHOWN, "1"); } catch {}
  setTimeout(() => { if ($("#sheet").hidden && $("#story").hidden) openA2HS(false); }, 900);
}
document.querySelectorAll('input[name="a2hs-os"]').forEach(r => r.addEventListener("change", syncA2HSTab));
$("#a2hs-ok").addEventListener("click", closeA2HS);
$("#a2hs-x").addEventListener("click", closeA2HS);
$("#a2hs").addEventListener("click", (e) => { if (e.target.id === "a2hs") closeA2HS(); });
$("#acct-a2hs").addEventListener("click", () => openSetupApp("me"));
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvent = e; syncA2HSTab(); });
window.addEventListener("appinstalled", () => { installEvent = null; store.set(A2HS_NEVER, true); closeA2HS(); });
$("#a2hs-install").addEventListener("click", async () => {
  if (!installEvent) return; installEvent.prompt();
  try { const { outcome } = await installEvent.userChoice; if (outcome === "accepted") { store.set(A2HS_NEVER, true); closeA2HS(); } } catch {}
  installEvent = null; syncA2HSTab();
});

// ---------- projects ----------
let projects = [], myEntries = {};
const ENTRY_LABEL = { pending: ["審査中", "wait"], approved: ["参加中", "ok"], rejected: ["見送り", "no"] };
async function loadProjects() {
  const [{ data: pjs, error }, { data: ents }] = await Promise.all([
    sb.from("projects").select("*").order("created_at", { ascending: false }),
    sb.from("project_entries").select("project_id,status,message").eq("user_id", uid),
  ]);
  if (error) { projects = []; return; }
  projects = pjs || []; myEntries = {}; (ents || []).forEach(e => { myEntries[e.project_id] = e; });
  if (currentView === "me") renderProjects();
}
function renderProjects() {
  const list = projects.filter(p => p.status !== "hidden");
  $("#pj-card").hidden = !list.length;
  const box = $("#pj-list"); box.replaceChildren();
  list.forEach(p => {
    const row = el("div", "pj");
    const hd = el("div", "hd"); hd.append(p.title);
    const ent = myEntries[p.id];
    if (ent) { const [l, c] = ENTRY_LABEL[ent.status]; hd.appendChild(el("span", "pill " + c, l)); }
    else hd.appendChild(el("span", "pill" + (p.status === "open" ? " warm" : ""), p.status === "open" ? "募集中" : "募集終了"));
    if (p.only_students) hd.appendChild(el("span", "pill", "大学生向け"));
    row.appendChild(hd);
    if (p.description) row.appendChild(el("p", "desc", p.description));
    const st = el("div", "status"); st.setAttribute("role", "status");
    if (ent && ent.status === "pending") {
      const b = el("button", "btn ghost sm", "エントリーを取り消す"); b.type = "button";
      b.addEventListener("click", () => armed(b, async () => {
        const { error } = await sb.from("project_entries").delete().eq("project_id", p.id).eq("user_id", uid);
        if (error) throw error; await loadProjects(); renderProjects(); toast("取り消しました");
      }));
      row.append(el("p", "hint", "運営が確認しています。結果はここに表示されます。"), b);
    } else if (!ent && p.status === "open") {
      if (p.only_students && myPrivate.affiliation !== "student") {
        row.appendChild(el("p", "hint", "大学生向けです。プロフィールの「いまの立場」を大学生にするとエントリーできます。"));
      } else {
        const wrap = el("div", "entry");
        const ta = el("textarea"); ta.maxLength = 300; ta.placeholder = "運営へのひとこと（任意）"; ta.hidden = true;
        const b = el("button", "btn sm", "エントリーする"); b.type = "button";
        b.addEventListener("click", async () => {
          if (ta.hidden) { ta.hidden = false; b.textContent = "この内容でエントリー"; ta.focus(); return; }
          b.disabled = true; st.textContent = "送っています…"; st.classList.remove("err");
          const { error } = await sb.from("project_entries").insert({ project_id: p.id, message: ta.value.trim() });
          b.disabled = false;
          if (error) { st.textContent = errText(error); st.classList.add("err"); return; }
          await loadProjects(); renderProjects(); toast("エントリーしました");
        });
        wrap.append(ta, b); row.appendChild(wrap);
      }
    } else if (ent && ent.status === "approved") {
      row.appendChild(el("p", "hint", "参加が決まりました。運営からのお知らせを確認してください。"));
    }
    row.appendChild(st);
    box.appendChild(row);
  });
}

// ---------- notices ----------
let notices = [], noticeReads = new Set();
async function loadNotices() {
  const [{ data, error }, { data: reads }] = await Promise.all([
    sb.from("announcements").select("id,title,body,created_at").order("created_at", { ascending: false }).limit(50),
    sb.from("announcement_reads").select("announcement_id").eq("user_id", uid),
  ]);
  if (error) { $("#bell").hidden = true; return; }
  notices = data || []; noticeReads = new Set((reads || []).map(r => r.announcement_id));
  $("#bell").hidden = false;
  $("#bell-dot").hidden = !notices.some(n => !noticeReads.has(n.id));
  if (currentView === "notices") renderNotices();
}
function renderNotices() {
  const box = $("#notice-list"); box.replaceChildren();
  if (!notices.length) box.appendChild(el("div", "empty", "お知らせはまだありません。"));
  const unread = [];
  notices.forEach(n => {
    const isNew = !noticeReads.has(n.id); if (isNew) unread.push(n.id);
    const c = el("article", "notice" + (isNew ? " unread" : "")); c.id = "notice-" + n.id;
    const when = new Date(n.created_at);
    c.append(el("div", "when", `${when.getMonth() + 1}月${when.getDate()}日 ${pad(when.getHours())}:${pad(when.getMinutes())}${isNew ? "・新着" : ""}`), el("h3", null, n.title));
    if (n.body) c.appendChild(el("div", "body", n.body));
    box.appendChild(c);
  });
  if (unread.length) {
    sb.from("announcement_reads").upsert(unread.map(id => ({ announcement_id: id, user_id: uid })), { onConflict: "announcement_id,user_id", ignoreDuplicates: true })
      .then(({ error }) => { if (!error) { unread.forEach(id => noticeReads.add(id)); $("#bell-dot").hidden = true; } });
  }
  renderPushCard();
}
$("#bell").addEventListener("click", () => show("notices"));
$("#notices-close").addEventListener("click", () => show("home"));
$("#acct-notices").addEventListener("click", () => show("notices"));

// ---------- push (Web Push) ----------
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64u = (s) => { const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)); return Uint8Array.from(b, c => c.charCodeAt(0)); };
const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && !(/iPhone|iPad|iPod/.test(navigator.userAgent) && !(window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true));
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const standalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
async function currentSub() { try { const reg = await navigator.serviceWorker.getRegistration("../"); return reg ? await reg.pushManager.getSubscription() : null; } catch { return null; } }
async function renderPushCard() {
  const card = $("#push-card"); card.hidden = false; setText("#push-status", ""); $("#push-on").parentElement.hidden = false;
  const on = $("#push-on"), off = $("#push-off");
  if (!pushSupported()) {
    on.hidden = true; off.hidden = true; on.parentElement.hidden = true;
    setText("#push-text", isIOS() && !standalone()
      ? "iPhoneでは、あさログをホーム画面に追加して、そこから開くと通知を受け取れます（iOS 16.4以降）。"
      : "このブラウザはスマホ通知に対応していません。お知らせはこの画面で確認できます。");
    return;
  }
  const sub = await currentSub();
  const denied = Notification.permission === "denied";
  on.hidden = !!sub || denied; off.hidden = !sub;
  on.parentElement.hidden = on.hidden && off.hidden;
  setText("#push-text", sub ? "このスマホで通知を受け取る設定になっています。"
    : denied ? "通知がブロックされています。スマホの設定から、このアプリの通知を許可してください。"
    : "お知らせが届いたときに、スマホに通知でお知らせします。");
}
async function subscribePush() {
  const { data: key, error: ke } = await sb.rpc("push_public_key");
  if (ke || !key) throw new Error("運営側でスマホ通知の準備がまだできていません");
  const perm = await Notification.requestPermission();
  if (perm !== "granted") { const e = new Error("通知が許可されませんでした"); e.denied = true; throw e; }
  const reg = await navigator.serviceWorker.register("../sw.js");
  await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64u(key) });
  const j = sub.toJSON();
  const { error } = await sb.from("push_subscriptions").upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }, { onConflict: "endpoint" });
  if (error) throw error;
}
$("#push-on").addEventListener("click", async () => {
  const b = $("#push-on"); b.disabled = true; setText("#push-status", "設定しています…");
  try {
    await subscribePush();
    toast("通知を受け取る設定にしました（毎朝の通知は「わたし」→「設定」で時刻を変えられます）");
  } catch (e) { setText("#push-status", "設定できませんでした：" + errText(e)); }
  finally { b.disabled = false; renderPushCard(); }
});
$("#push-off").addEventListener("click", async () => {
  const sub = await currentSub();
  if (sub) { await sb.from("push_subscriptions").delete().eq("endpoint", sub.endpoint); try { await sub.unsubscribe(); } catch {} }
  toast("通知を止めました"); renderPushCard();
});

// ---------- admin: projects & notices ----------
let adminProjects = [], adminEntries = [];
async function loadAdminPj() {
  const [{ data: pjs, error }, { data: ents }] = await Promise.all([
    sb.from("projects").select("*").order("created_at", { ascending: false }),
    sb.from("project_entries").select("*").order("created_at", { ascending: true }),
  ]);
  const ready = !error;
  $("#a-pj-card").hidden = !ready; $("#a-nt-card").hidden = !ready;
  if (!ready) return;
  adminProjects = pjs || []; adminEntries = ents || [];
  renderAdminPj(); renderNtTargets(); loadSentNotices(); checkPushSetup();
}
const PJ_STATUS = [["open", "募集中"], ["closed", "締切"], ["hidden", "非表示"]];
function renderAdminPj() {
  const box = $("#a-pj-list"); box.replaceChildren();
  if (!adminProjects.length) box.appendChild(el("p", "hint", "まだプロジェクトはありません。"));
  adminProjects.forEach(p => {
    const ents = adminEntries.filter(e => e.project_id === p.id);
    const n = (s) => ents.filter(e => e.status === s).length;
    const row = el("div", "pj");
    const hd = el("div", "hd"); hd.append(p.title);
    if (p.only_students) hd.appendChild(el("span", "pill", "大学生向け"));
    hd.appendChild(el("span", "pill", `参加 ${n("approved")}・審査中 ${n("pending")}`));
    row.appendChild(hd);
    const acts = el("div", "btn-row");
    PJ_STATUS.forEach(([v, l]) => {
      const b = el("button", "pill-btn" + (p.status === v ? " on" : ""), (p.status === v ? "● " : "") + l); b.type = "button";
      if (p.status !== v) b.addEventListener("click", async () => { const { error } = await sb.from("projects").update({ status: v }).eq("id", p.id); if (error) toast(errText(error)); else { toast(l + "にしました"); loadAdminPj(); } });
      acts.appendChild(b);
    });
    const del = el("button", "pill-btn danger", "削除"); del.type = "button";
    del.addEventListener("click", () => armed(del, async () => { const { error } = await sb.from("projects").delete().eq("id", p.id); if (error) throw error; toast("削除しました"); loadAdminPj(); loadNotices(); }, "エントリーと関連のお知らせも消えます。もう一度押す"));
    acts.appendChild(del); row.appendChild(acts);
    const det = el("details", "row"); const sm = el("summary", null, `エントリー（${ents.length}件）`); det.appendChild(sm);
    const inner = el("div", "inner");
    if (!ents.length) inner.appendChild(el("p", "hint", "まだエントリーはありません。"));
    ents.sort((a, b) => ({ pending: 0, approved: 1, rejected: 2 }[a.status] - { pending: 0, approved: 1, rejected: 2 }[b.status])).forEach(e => {
      const prof = adminProfiles.find(m => m.id === e.user_id) || {};
      const pv = adminPrivate[e.user_id] || {};
      const r = el("div", "ent");
      const who = el("div", "who"); who.append(prof.nickname || "（退会したメンバー）");
      const [l, c] = ENTRY_LABEL[e.status]; who.append(" ", el("span", "pill " + c, l));
      const sub = el("div", "hint", [AFF_LABEL[pv.affiliation], pv.university].filter(Boolean).join("・") || "立場：未回答");
      const left = el("div"); left.append(who, sub);
      const bs = el("div", "btn-row");
      const mk = (label, status, cls) => { const b = el("button", "pill-btn" + (cls ? " " + cls : ""), label); b.type = "button"; b.addEventListener("click", async () => { const { error } = await sb.from("project_entries").update({ status }).eq("project_id", e.project_id).eq("user_id", e.user_id); if (error) toast(errText(error)); else loadAdminPj(); }); bs.appendChild(b); };
      if (e.status !== "approved") mk("承認する", "approved");
      if (e.status !== "rejected") mk("見送る", "rejected", "danger");
      if (e.status !== "pending") mk("審査中に戻す", "pending");
      r.append(left, bs);
      if (e.message) r.appendChild(el("div", "msg", "「" + e.message + "」"));
      inner.appendChild(r);
    });
    det.appendChild(inner); row.appendChild(det);
    box.appendChild(row);
  });
}
$("#pj-create").addEventListener("click", async () => {
  const st = $("#pj-status"); st.classList.remove("err");
  const title = $("#pj-title").value.trim();
  if (!title) { st.textContent = "名前を入れてください。"; st.classList.add("err"); return; }
  const { error } = await sb.from("projects").insert({ title, description: $("#pj-desc").value.trim(), only_students: $("#pj-students").checked });
  if (error) { st.textContent = errText(error); st.classList.add("err"); return; }
  $("#pj-title").value = ""; $("#pj-desc").value = ""; $("#pj-students").checked = false; st.textContent = "";
  document.querySelector("#a-pj-card details").open = false;
  toast("プロジェクトをつくりました"); loadAdminPj(); loadProjects();
});

function ntTarget() {
  return {
    target_aff: [...document.querySelectorAll("input[name=nt-aff]:checked")].map(i => i.value),
    target_uni: $("#nt-uni").value.trim(),
    target_project: $("#nt-project").value || null,
  };
}
function ntRecipients(t) {
  return adminProfiles.filter(m => m.status === "active").filter(m => {
    const pv = adminPrivate[m.id] || {};
    if (t.target_aff.length && !t.target_aff.includes(pv.affiliation)) return false;
    if (t.target_uni && !(pv.university || "").toLowerCase().includes(t.target_uni.toLowerCase())) return false;
    if (t.target_project && !adminEntries.some(e => e.project_id === t.target_project && e.user_id === m.id && e.status === "approved")) return false;
    return true;
  });
}
function targetText(t) {
  const parts = [];
  if (t.target_aff && t.target_aff.length) parts.push(t.target_aff.map(a => AFF_LABEL[a]).join("・"));
  if (t.target_uni) parts.push(`大学名に「${t.target_uni}」`);
  if (t.target_project) { const p = adminProjects.find(x => x.id === t.target_project); parts.push((p ? p.title : "プロジェクト") + "の参加者"); }
  return parts.length ? parts.join(" × ") : "全員";
}
function renderNtCount() { const t = ntTarget(); setText("#nt-count", `届く相手：${targetText(t)}（いま ${ntRecipients(t).length}人）`); }
function renderNtTargets() {
  const sel = $("#nt-project"), keep = sel.value; sel.replaceChildren(el("option", null, "プロジェクトで絞り込まない")); sel.firstChild.value = "";
  adminProjects.forEach(p => { const o = el("option", null, p.title + "の参加者"); o.value = p.id; sel.appendChild(o); });
  sel.value = adminProjects.some(p => p.id === keep) ? keep : "";
  renderNtCount();
}
["#nt-uni", "#nt-project"].forEach(s => $(s).addEventListener("input", renderNtCount));
document.querySelectorAll("input[name=nt-aff]").forEach(i => i.addEventListener("change", renderNtCount));
let pushReady = false;
async function checkPushSetup() {
  const { data } = await sb.rpc("push_public_key");
  pushReady = !!data;
  const box = $("#nt-setup"); box.replaceChildren(); box.hidden = pushReady;
  if (pushReady) return;
  const b = el("button", "btn ghost sm", "スマホ通知の準備をする（最初に1回）"); b.type = "button";
  b.addEventListener("click", async () => {
    b.disabled = true;
    try {
      const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
      const pub = b64u(await crypto.subtle.exportKey("raw", kp.publicKey));
      const priv = (await crypto.subtle.exportKey("jwk", kp.privateKey)).d;
      const { error } = await sb.rpc("set_push_keys", { pub, priv, subj: new URL("../", location.href).href });
      if (error) throw error;
      toast("スマホ通知の準備ができました"); checkPushSetup();
    } catch (e) { toast("準備できませんでした：" + errText(e)); b.disabled = false; }
  });
  box.append(el("p", "hint", "スマホ通知を送るには、最初に一度だけ準備が必要です。"), b);
}
async function loadSentNotices() {
  const box = $("#nt-sent"); box.replaceChildren();
  const [{ data }, { data: reads }] = await Promise.all([
    sb.from("announcements").select("*").order("created_at", { ascending: false }).limit(30),
    sb.from("announcement_reads").select("announcement_id"),
  ]);
  const rc = {}; (reads || []).forEach(r => { rc[r.announcement_id] = (rc[r.announcement_id] || 0) + 1; });
  if (!(data || []).length) { box.appendChild(el("p", "hint", "まだ送っていません。")); return; }
  data.forEach(n => {
    const r = el("div", "ent");
    const left = el("div"); const d = new Date(n.created_at);
    left.append(el("div", "who", n.title), el("div", "hint", `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}・${targetText(n)}・既読 ${rc[n.id] || 0}人${n.push ? "・通知あり" : ""}`));
    const b = el("button", "pill-btn danger", "取り消す"); b.type = "button";
    b.addEventListener("click", () => armed(b, async () => { const { error } = await sb.from("announcements").delete().eq("id", n.id); if (error) throw error; toast("取り消しました"); loadSentNotices(); loadNotices(); }));
    r.append(left, b); box.appendChild(r);
  });
}
$("#nt-send").addEventListener("click", () => {
  const b = $("#nt-send"), st = $("#nt-status"); st.classList.remove("err");
  const title = $("#nt-title").value.trim();
  if (!title) { st.textContent = "タイトルを入れてください。"; st.classList.add("err"); return; }
  const t = ntTarget(), n = ntRecipients(t).length;
  armed(b, async () => {
    const push = $("#nt-push").checked && pushReady;
    const { data, error } = await sb.from("announcements").insert({ title, body: $("#nt-body").value.trim(), push, ...t }).select("id").single();
    if (error) { st.textContent = errText(error); st.classList.add("err"); throw error; }
    let msg = `${n}人に届けました`;
    if (push) {
      try {
        const { data: r, error: fe } = await sb.functions.invoke("send-push", { body: { announcement_id: data.id } });
        if (fe) throw fe;
        msg += `（スマホ通知 ${r.sent}台）`;
      } catch { msg += "（スマホ通知は送れませんでした。送信用の関数の設定を確認してください）"; }
    }
    st.textContent = msg;
    $("#nt-title").value = ""; $("#nt-body").value = "";
    b.disabled = false; b.textContent = "送信する";
    loadSentNotices(); loadNotices();
  }, `${n}人に送る（もう一度押す）`);
});


// ---------- 登録の流れ（ステップ表示・アプリに追加・通知） ----------
const APP_LATER = "asalog.setup.app.later", PUSH_LATER = "asalog.setup.push.later", BANNER_HIDE = "asalog.banner.hide";
const STEP_NAMES = ["登録", "最初の記録", "アンケート", "アプリ追加", "通知"];
function sessionFlag(k, v) { try { if (v === undefined || v === false) { const x = sessionStorage.getItem(k); if (v === false) sessionStorage.removeItem(k); return !!x; } sessionStorage.setItem(k, "1"); } catch {} return true; }
function renderStepBars() {
  document.querySelectorAll(".steps").forEach(box => {
    const cur = +box.dataset.step; box.replaceChildren();
    STEP_NAMES.forEach((n, i) => {
      const st = el("span", "st" + (i + 1 < cur ? " done" : i + 1 === cur ? " now" : ""));
      st.append(el("i", null, i + 1 < cur ? "✓" : String(i + 1)), el("b", null, n));
      box.appendChild(st);
    });
  });
}
renderStepBars();
const inAppName = () => {
  const ua = navigator.userAgent || "";
  if (/Instagram/i.test(ua)) return "Instagram";
  if (/Line\//i.test(ua)) return "LINE";
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return "Facebook";
  if (/TikTok|musical_ly|Bytedance/i.test(ua)) return "TikTok";
  if (/Twitter/i.test(ua)) return "X";
  return "";
};
const inAppBrowser = () => !!inAppName();
function escapeSteps(app, os) {
  if (os === "android") return app === "LINE" ? "右上の「︙」→「他のアプリで開く」→ Chrome を選んでください。" : "右上の「︙」→「外部ブラウザで開く」（または「Chromeで開く」）を選んでください。";
  if (app === "Instagram") return "右上の「…」→「外部ブラウザで開く」を選んでください。";
  if (app === "LINE") return "右下の共有ボタン（または「︙」）→「Safariで開く」を選んでください。";
  if (app === "Facebook") return "右上の「…」→「外部ブラウザで開く」を選んでください。";
  return "メニューから「Safariで開く」「ブラウザで開く」を選んでください。";
}
function renderBrowserTip() {
  const box = $("#browser-tip"); if (!box) return;
  const app = inAppName(), os = detectOS(), ua = navigator.userAgent || "";
  const iosOther = os === "ios" && /CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  box.hidden = isStandalone() || (!app && !iosOther);
  if (box.hidden) return;
  const browser = os === "android" ? "Chrome" : "Safari";
  box.classList.toggle("soft", !app);
  setText("#bt-title", app ? `いま ${app} の中で開いています` : "iPhoneでは Safari がおすすめです");
  setText("#bt-text", app
    ? `登録の前に ${browser} で開き直してください。${browser} から登録すると、そのままホーム画面に追加して、毎朝の通知も受け取れます。`
    : "Safari で開くと、ホーム画面への追加と毎朝の通知がスムーズです。");
  setText("#bt-steps", app ? escapeSteps(app, os) : "下のボタンでリンクをコピーして、Safari に貼り付けて開いてください。");
  $("#bt-chrome").hidden = !(app && os === "android");
}
$("#bt-copy").addEventListener("click", async () => {
  const url = location.origin + location.pathname;
  try { await navigator.clipboard.writeText(url); toast("リンクをコピーしました。Safari（Chrome）に貼り付けて開いてください"); }
  catch { prompt("このリンクをコピーして、Safari（Chrome）で開いてください", url); }
});
$("#bt-chrome").addEventListener("click", () => {
  location.href = `intent://${location.host}${location.pathname}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(location.href)};end`;
});
renderBrowserTip();
let pushKey;
async function pushKeyReady() { if (pushKey === undefined) { try { const { data } = await sb.rpc("push_public_key"); pushKey = data || null; } catch { pushKey = null; } } return !!pushKey; }
let myPostCount = null;
async function nextSetupStep() {
  if (isGuest()) return null;
  if (myPostCount === null) { const { count } = await sb.from("posts").select("id", { count: "exact", head: true }).eq("author", uid); myPostCount = count || 0; }
  if (!myPostCount) return null; // アンケート・アプリ追加・通知は、最初の記録のあとにお願いする
  if (needsSurvey()) return "survey";
  if (!isStandalone() && !store.get(APP_LATER) && !store.get(A2HS_NEVER)) return "app";
  if (pushSupported() && Notification.permission !== "denied" && !store.get(PUSH_LATER) && await pushKeyReady() && !(await currentSub())) return "push";
  return null;
}
async function runSetup() {
  const step = await nextSetupStep();
  if (step === "survey") { openSurvey(false); return true; }
  if (step === "app") { openSetupApp("flow"); return true; }
  if (step === "push") { openSetupPush("flow"); return true; }
  return false;
}
let setupFrom = "flow";
function finishSetupStep() {
  if (setupFrom === "me") { show("me"); renderMe(); }
  else if (setupFrom === "banner") { show("home"); renderSetupBanner(); }
  else enter();
}
// --- アプリに追加
let appStepsBuilt = false;
function syncAppOS() {
  const android = $("#app-android").checked;
  $("#app-steps").querySelectorAll("ol").forEach(o => { o.hidden = (o.dataset.os === "android") !== android; });
  $("#app-ios-note").hidden = android;
  $("#app-install").hidden = !(android && installEvent);
}
async function openSetupApp(from) {
  setupFrom = from;
  if (!appStepsBuilt) {
    ["ios", "android"].forEach(os => { const o = $("#a2hs-steps-" + os).cloneNode(true); o.removeAttribute("id"); o.dataset.os = os; o.hidden = false; $("#app-steps").appendChild(o); });
    appStepsBuilt = true;
  }
  (detectOS() === "android" ? $("#app-android") : $("#app-ios")).checked = true;
  const inapp = inAppBrowser();
  $("#inapp").hidden = !inapp;
  if (inapp) { setText("#inapp-title", `いま ${inAppName()} の中で開いています`); setText("#inapp-text", "このままでは追加できません。" + escapeSteps(inAppName(), detectOS())); }
  $("#app-main").hidden = false; $("#app-next").hidden = true;
  $("#view-setup-app .steps").hidden = from !== "flow";
  setText("#app-later", from === "flow" ? "あとで（このままブラウザで使う）" : "閉じる");
  try { const { data } = await sb.auth.getSession(); const u = data.session && data.session.user; setText("#app-email", u ? ((u.app_metadata && u.app_metadata.provider === "google") ? "Googleで続ける：" : "メール：") + (u.email || "") : ""); } catch {}
  syncAppOS(); showOnly("setup-app");
}
document.querySelectorAll("input[name=app-os]").forEach(r => r.addEventListener("change", syncAppOS));
$("#app-install").addEventListener("click", async () => {
  if (!installEvent) return; installEvent.prompt();
  try { const { outcome } = await installEvent.userChoice; if (outcome === "accepted") { store.set(APP_LATER, Date.now()); toast("ホーム画面に追加しました"); finishSetupStep(); } } catch {}
  installEvent = null; syncAppOS();
});
$("#app-done").addEventListener("click", () => {
  store.set(APP_LATER, Date.now());
  if ($("#app-ios").checked) { $("#app-main").hidden = true; $("#app-next").hidden = false; window.scrollTo(0, 0); }
  else finishSetupStep();
});
$("#app-later").addEventListener("click", () => { if (setupFrom === "flow") store.set(APP_LATER, Date.now()); finishSetupStep(); });
$("#app-browser").addEventListener("click", finishSetupStep);
$("#inapp-copy").addEventListener("click", async () => {
  const url = location.origin + location.pathname;
  try { await navigator.clipboard.writeText(url); toast("リンクをコピーしました。Safari（Chrome）に貼り付けて開いてください"); }
  catch { prompt("このリンクをコピーして、Safari（Chrome）で開いてください", url); }
});
// --- 通知
function openSetupPush(from) {
  setupFrom = from;
  $("#view-setup-push .steps").hidden = from !== "flow";
  $("#sp-time").value = (reminder && reminder.remind_at) || "08:00";
  setText("#sp-status", ""); $("#sp-on").disabled = false;
  setText("#sp-later", from === "flow" ? "通知なしで使う" : "閉じる");
  showOnly("setup-push");
}
$("#sp-on").addEventListener("click", async () => {
  const b = $("#sp-on"), st = $("#sp-status"); st.classList.remove("err");
  b.disabled = true; st.textContent = "設定しています…";
  try {
    await subscribePush();
    const t = /^\d{2}:\d{2}$/.test($("#sp-time").value) ? $("#sp-time").value : "08:00";
    await sb.from("reminder_settings").upsert({ user_id: uid, enabled: true, remind_at: t }, { onConflict: "user_id" });
    reminder = { enabled: true, remind_at: t };
    toast(`毎朝 ${t.replace(/^0/, "")} に通知します`);
    finishSetupStep();
  } catch (e) {
    b.disabled = false;
    st.textContent = e.denied
      ? "通知が許可されませんでした。あとから「わたし」→「設定」でオンにできます（スマホの設定でこのアプリの通知を許可してください）。"
      : "設定できませんでした：" + errText(e);
    st.classList.add("err");
    if (e.denied) { store.set(PUSH_LATER, Date.now()); setText("#sp-later", "次へ"); }
  }
});
$("#sp-later").addEventListener("click", () => { if (setupFrom === "flow") store.set(PUSH_LATER, Date.now()); finishSetupStep(); });
// --- ホーム上部のお願い（アプリ未追加・通知オフの人に）
async function renderSetupBanner() {
  const b = $("#setup-banner"); b.hidden = true;
  if (isGuest()) {
    if (Date.now() < (store.get(BANNER_HIDE + ".guest") || 0)) return;
    setText("#sb-e", "👋"); setText("#sb-t", "ゲストで試し中です。登録すると記録を引き継いで、みんなに見せられます"); setText("#sb-go", "登録する");
    b.dataset.kind = "guest"; b.hidden = false; return;
  }
  if (Date.now() < (store.get(BANNER_HIDE) || 0)) return;
  let kind = null;
  if (!isStandalone()) kind = "app";
  else if (pushSupported() && Notification.permission !== "denied" && await pushKeyReady() && !(await currentSub())) kind = "push";
  if (!kind) return;
  setText("#sb-e", kind === "app" ? "📲" : "🔔");
  setText("#sb-t", kind === "app" ? "アプリとして追加すると、毎朝の通知が届きます" : "毎朝の通知がオフになっています");
  setText("#sb-go", kind === "app" ? "追加する" : "オンにする");
  b.dataset.kind = kind; b.hidden = false;
}
$("#sb-go").addEventListener("click", () => { const k = $("#setup-banner").dataset.kind; if (k === "guest") openRegister(); else if (k === "app") openSetupApp("banner"); else openSetupPush("banner"); });
$("#sb-x").addEventListener("click", () => { const g = $("#setup-banner").dataset.kind === "guest"; store.set(BANNER_HIDE + (g ? ".guest" : ""), Date.now() + (g ? 1 : 3) * 864e5); $("#setup-banner").hidden = true; });

// ---------- ゲスト（登録せずに試す）と、あとからの登録 ----------
const UPGRADING = "asalog.upgrading";
function isGuest() { return !!(session && session.user && session.user.is_anonymous); }
let anonEnabled = false;
$("#a-guest").addEventListener("click", async () => {
  const st = $("#a-status"); st.classList.remove("err"); st.textContent = "準備しています…";
  const { error } = await sb.auth.signInAnonymously();
  if (error) { st.textContent = "はじめられませんでした：" + errText(error); st.classList.add("err"); } else st.textContent = "";
});
function openRegister() {
  setText("#rg-status", ""); $("#rg-status").classList.remove("err");
  $("#rg-google-box").hidden = !googleEnabled;
  $("#rg-google").disabled = inAppBrowser();
  setText("#rg-google-note", inAppBrowser() ? `Googleでの登録は ${inAppName()} の中では使えません。メールアドレスで登録するか、Safari（Chrome）で開いてください。` : "");
  showOnly("register");
}
$("#rg-close").addEventListener("click", () => { show("home"); renderSetupBanner(); });
$("#guest-reg-btn").addEventListener("click", openRegister);
$("#rg-google").addEventListener("click", async () => {
  store.set(UPGRADING, 1);
  const { error } = await sb.auth.linkIdentity({ provider: "google", options: { redirectTo: redirectUrl() } });
  if (error) { store.set(UPGRADING, 0); setText("#rg-status", "登録できませんでした：" + regErr(error)); $("#rg-status").classList.add("err"); }
});
function regErr(e) {
  const t = errText(e);
  if (/already|exists|registered/i.test(t)) return "このアカウントはすでに登録されています。いったんログアウトして、そのアカウントでログインしてください（ゲストの記録は引き継げません）。";
  if (/manual linking/i.test(t)) return "運営側の設定（Allow manual linking）がまだです。";
  return t;
}
$("#rg-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const st = $("#rg-status"); st.classList.remove("err");
  const email = $("#rg-email").value.trim(), pass = $("#rg-pass").value;
  if (!/^\S+@\S+\.\S+$/.test(email)) { st.textContent = "メールアドレスを確認してください。"; st.classList.add("err"); return; }
  if (pass.length < 8) { st.textContent = "パスワードは8文字以上にしてください。"; st.classList.add("err"); return; }
  st.textContent = "登録しています…";
  store.set(UPGRADING, 1);
  const { data, error } = await sb.auth.updateUser({ email }, { emailRedirectTo: redirectUrl() });
  if (error) { store.set(UPGRADING, 0); st.textContent = "登録できませんでした：" + regErr(error); st.classList.add("err"); return; }
  const u = data && data.user;
  if (u && u.new_email && !u.email) { st.textContent = `${email} に確認メールを送りました。メールのリンクを開くと登録が完了します。そのあと「設定」でパスワードを設定してください。`; return; }
  const { error: pe } = await sb.auth.updateUser({ password: pass });
  if (pe) toast("パスワードはあとで「設定」から設定してください");
  const { data: s2 } = await sb.auth.getSession(); if (s2 && s2.session) session = s2.session;
  enter();
});

checkGoogle();
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("../sw.js").catch(() => {});

boot();
