// app.ts — "CloudKit": native component-gallery showcase rendered 100% in WASM.
// 7 screens (§6): Visão geral, Botões, Formulários, Tabelas, Listas, Feedback,
// Overlays. Topbar + sidebar + scrollable content (max-w 1100, padding 40).
// All interactive; screen switch fades 80ms. Dates are the fixed "15 jul 2026".

import { clear } from "./fb";
import { fillRect, fillRoundRect, snap, hair, strokeRoundRect, shadowRoundRect } from "./draw";
import { drawText, drawTextClipped, measureText } from "./text";
import {
  icon, IC_CLOUD, IC_HOME, IC_PLAY, IC_LIST, IC_TABLE, IC_LAYERS, IC_BELL,
  IC_BRACES, IC_CHEVRON_RIGHT, IC_USER, IC_SPARKLE, IC_QUESTION, IC_FOLDER,
  IC_FILE, IC_TRASH, IC_GEAR, IC_PLUS, IC_SEARCH, IC_INBOX,
  IC_GLOBE, IC_BOLT, IC_DATABASE, IC_LOCK, IC_DOTS, IC_ARROW_RIGHT
} from "./icons";
import {
  idOf, idOfN, hotId, pointIn, buttonBehavior, interactable, setCursor,
  anim01, lerpColor, beginScroll, endScroll, pushClip, popClip, clearFocus,
  setOverlayActive
} from "./ui";
import { px, markDirty, timeMs, dtMs, keepAnimating } from "./env";
import {
  buttonFull, buttonW,
  BTN_PRIMARY, BTN_SECONDARY, BTN_DANGER, BTN_GHOST, SIZE_SM, SIZE_MD, SIZE_LG,
  segmented, splitButton, MenuItem, menuItem, menuSeparator, openMenu,
  menuIsOpen, menuOpenFor, closeMenu, menuPickedFor, menuOverlay,
  textInput, textInputEx, textInputFull, searchInput, textInputSubmitted,
  checkboxTri, checkboxBoxAt, CHK_OFF, CHK_ON, CHK_IND,
  radio, toggleSized, slider, stepper,
  badge, statusBadge, BADGE_DEFAULT, BADGE_SUCCESS, BADGE_WARN, BADGE_DANGER,
  chip, chipW, card, avatar,
  select, selectOverlay, selectIsOpen,
  openModal, requestCloseModal, anyModalOpen, modalBegin, modalEnd,
  modalX, modalY, modalW, modalH,
  pushToast, pushToastKind, TOAST_WARN, TOAST_ERROR, drawToasts,
  tooltip, progressBar, spinner, skeleton,
  alertBanner,
  breadcrumbs, pagination, paginationW, thSortCell, tableRowH, treeChevron,
  emptyState, baselineIn
} from "./widgets";
import * as T from "./theme";

// ════════════════════════════════════════════════════════════════
// Navigation / global chrome state
// ════════════════════════════════════════════════════════════════
const SCREENS: i32 = 7;
let gScreen: i32 = 0;
let gFadeStart: f64 = -100000.0;
let gContentH = new StaticArray<f32>(SCREENS); // measured last frame (per screen)

const NAV_LABELS = ["Visão geral", "Botões", "Formulários", "Tabelas", "Listas", "Feedback", "Overlays"];
const NAV_ICONS: StaticArray<i32> = [IC_HOME, IC_PLAY, IC_LIST, IC_TABLE, IC_LAYERS, IC_BELL, IC_BRACES];
const NAV_DESCS = [
  "Arquitetura e atalhos",
  "Variantes, tamanhos, split e segmented",
  "Inputs, selects, toggles, sliders",
  "Ordenação, seleção, paginação e busca",
  "List view, tree view, accordion, chips",
  "Badges, banners, progress, skeleton",
  "Modais, dropdown menu e toasts"
];

function gotoScreen(s: i32): void {
  if (s == gScreen || s < 0 || s >= SCREENS) return;
  gScreen = s;
  gFadeStart = timeMs;
  markDirty();
}

// ════════════════════════════════════════════════════════════════
// Screen state — Botões
// ════════════════════════════════════════════════════════════════
let gSegDemo: i32 = 0;
let gSegView: i32 = 1;

// ════════════════════════════════════════════════════════════════
// Screen state — Formulários
// ════════════════════════════════════════════════════════════════
let gInName: string = "";
let gInMail: string = "";
let gInIcon: string = "";
let gInSearch: string = "";
let gSelRegion: i32 = 0;
let gChkA: bool = true;
let gChkB: bool = false;
let gRadioSel: i32 = 0;
let gTglA: bool = true;
let gTglB: bool = false;
let gSliderVal: f32 = 42.0;
let gStepVal: i32 = 3;
// example form
let gFormName: string = "";
let gFormMail: string = "";
let gFormRegion: i32 = 0;
let gFormNotify: bool = true;
let gFormTriedSubmit: bool = false;

const REGION_OPTS = ["GRU — São Paulo", "IAD — Ashburn", "FRA — Frankfurt", "NRT — Tóquio", "LHR — Londres"];

// ════════════════════════════════════════════════════════════════
// Screen state — Tabelas
// ════════════════════════════════════════════════════════════════
class SvcRow {
  name: string = "";
  env: i32 = 0;     // 0 Produção, 1 Staging, 2 Dev
  status: i32 = 0;  // 0 Ativo, 1 Degradado, 2 Falha, 3 Implantando
  region: i32 = 0;
  selected: bool = false;
}
const ENV_NAMES = ["Produção", "Staging", "Dev"];
const STATUS_NAMES = ["Ativo", "Degradado", "Falha", "Implantando"];
const REGION_SHORT = ["GRU", "IAD", "FRA", "NRT", "LHR"];
const DATE_FIXED = "15 jul 2026";

let gRows: Array<SvcRow> = new Array<SvcRow>(0);
let gRowsInit: bool = false;
let gTblQuery: string = "";
let gSortCol: i32 = -1;   // 0 nome, 1 ambiente, 2 status, 3 região
let gSortAsc: bool = true;
let gPage: i32 = 0;
let gPageSizeIdx: i32 = 1; // 0=5, 1=10, 2=20
const PAGESIZE_OPTS = ["5 / página", "10 / página", "20 / página"];

const SVC_NAMES = [
  "api-gateway", "edge-cache", "auth-service", "billing-worker", "cdn-proxy",
  "dns-resolver", "image-optimizer", "log-pipeline", "metrics-agent",
  "queue-broker", "rate-limiter", "search-index", "session-store",
  "ssl-manager", "stream-relay", "tunnel-broker", "waf-engine",
  "webhook-runner", "worker-cron", "zone-sync", "kv-store", "pages-builder",
  "r2-gateway"
];

function ensureRows(): void {
  if (gRowsInit) return;
  gRowsInit = true;
  gRows = new Array<SvcRow>(0);
  for (let i = 0; i < SVC_NAMES.length; i++) {
    let r = new SvcRow();
    r.name = SVC_NAMES[i];
    r.env = i % 3;
    r.status = (i * 7) % 4;
    r.region = (i * 3) % 5;
    gRows.push(r);
  }
}

function cmpStr(a: string, b: string): i32 {
  let n = a.length < b.length ? a.length : b.length;
  for (let i = 0; i < n; i++) {
    let d = a.charCodeAt(i) - b.charCodeAt(i);
    if (d != 0) return d;
  }
  return a.length - b.length;
}
function cmpRow(a: SvcRow, b: SvcRow): i32 {
  let d: i32 = 0;
  if (gSortCol == 0) d = cmpStr(a.name, b.name);
  else if (gSortCol == 1) d = a.env - b.env;
  else if (gSortCol == 2) d = a.status - b.status;
  else if (gSortCol == 3) d = a.region - b.region;
  if (d == 0) d = cmpStr(a.name, b.name);
  return gSortAsc ? d : -d;
}
function sortRows(): void {
  if (gSortCol < 0) return;
  let n = gRows.length;
  for (let i = 1; i < n; i++) {
    let key = gRows[i];
    let j = i - 1;
    while (j >= 0 && cmpRow(gRows[j], key) > 0) {
      gRows[j + 1] = gRows[j];
      j--;
    }
    gRows[j + 1] = key;
  }
}
function statusColor(s: i32): u32 {
  if (s == 0) return T.SUCCESS;
  if (s == 1) return T.WARN;
  if (s == 2) return T.DANGER;
  return T.BLUE;
}

// ════════════════════════════════════════════════════════════════
// Screen state — Listas
// ════════════════════════════════════════════════════════════════
const LIST_NAMES = ["Ana Lima", "Bruno Souza", "Carla Mendes", "Diego Torres", "Elisa Rocha"];
const LIST_ROLES = ["Administradora", "Desenvolvedor", "SRE", "Analista de segurança", "Product designer"];
const LIST_INITS = ["AL", "BS", "CM", "DT", "ER"];
const AVATAR_COLORS: StaticArray<u32> = [0xFF0051C3, 0xFFF6821F, 0xFF10B981, 0xFF7C3AED, 0xFFDC2626];

// tree data (static)
const TREE_LABELS = ["assets", "icons", "cloud.svg", "check.svg", "logo.png",
                     "src", "components", "button.ts", "table.ts", "index.ts", "README.md"];
const TREE_DEPTH: StaticArray<i32> = [0, 1, 2, 2, 1, 0, 1, 2, 2, 1, 0];
const TREE_FOLDER: StaticArray<bool> = [true, true, false, false, false, true, true, false, false, false, false];
const TREE_N: i32 = 11;
let gTreeExpanded = new StaticArray<bool>(TREE_N);
let gTreeInit: bool = false;
let gTreeSel: i32 = -1;
let gTreeT = new StaticArray<f32>(TREE_N);
let gTreeEff = new StaticArray<f32>(TREE_N);

function ensureTree(): void {
  if (gTreeInit) return;
  gTreeInit = true;
  gTreeExpanded[0] = true;
  gTreeExpanded[1] = false;
  gTreeExpanded[5] = true;
  gTreeExpanded[6] = true;
}
// computeTreeEff(): per-node effective visibility (product of ancestor anim t).
// Returns the total animated height of the tree body.
function computeTreeEff(): f32 {
  let stackDepth = new StaticArray<i32>(8);
  let stackProd = new StaticArray<f32>(8);
  let top: i32 = 0;
  let rowH = snap(px(32));
  let total: f32 = 0;
  for (let i = 0; i < TREE_N; i++) {
    let t: f32 = 1.0;
    if (TREE_FOLDER[i]) t = anim01(idOfN("tree.exp", i), gTreeExpanded[i], 10.0);
    gTreeT[i] = t;
    let d = TREE_DEPTH[i];
    while (top > 0 && stackDepth[top - 1] >= d) top--;
    let eff: f32 = top > 0 ? stackProd[top - 1] : 1.0;
    gTreeEff[i] = eff;
    total += rowH * eff;
    if (TREE_FOLDER[i] && top < 8) {
      stackDepth[top] = d;
      stackProd[top] = eff * t;
      top++;
    }
  }
  return total;
}

// accordion
const ACC_TITLES = ["O que é o CloudKit?", "Como o texto é renderizado?", "Por que immediate mode?"];
const ACC_BODIES = [
  "Uma galeria de componentes desenhada pixel a pixel dentro do WASM,\nsem nenhum nó DOM além do canvas.",
  "O host assa um atlas de glifos uma única vez no boot; o engine\nblita cada glifo em coordenadas inteiras com blend gamma-aware.",
  "Sem árvore de widgets retida: cada frame redesenha o que mudou.\nEstado fica no app; o core cuida de hot/active/focus e animações."
];
let gAccOpen: i32 = 0;

// chips
const CHIP_LABELS = ["produção", "us-east", "edge", "wasm", "http/3"];
let gChipAlive = new StaticArray<bool>(5);
let gChipInit: bool = false;
function ensureChips(): void {
  if (gChipInit) return;
  gChipInit = true;
  for (let i = 0; i < 5; i++) gChipAlive[i] = true;
}

// ════════════════════════════════════════════════════════════════
// Screen state — Feedback
// ════════════════════════════════════════════════════════════════
let gBannerAlive = new StaticArray<bool>(4);
let gBannerInit: bool = false;
function ensureBanners(): void {
  if (gBannerInit) return;
  gBannerInit = true;
  for (let i = 0; i < 4; i++) gBannerAlive[i] = true;
}
let gProgressOn: bool = false;
let gProgressVal: f32 = 0.35;
let gSkeletonOn: bool = true;

// ════════════════════════════════════════════════════════════════
// Screen state — Overlays
// ════════════════════════════════════════════════════════════════
let gMName: string = "";
let gMPlan: i32 = 0;
let gMActive: bool = true;
let gMTried: bool = false;
const PLAN_OPTS = ["Free", "Pro", "Business", "Enterprise"];

// ════════════════════════════════════════════════════════════════
// Small composition helpers
// ════════════════════════════════════════════════════════════════
function screenTitle(title: string, sub: string, x: f32, y: f32): f32 {
  drawText(T.F_H1, title, x, y + px(28), T.TEXT);
  drawText(T.F_BODY, sub, x, y + px(56), T.TEXT_SECONDARY);
  return y + px(84);
}

// sectionCard(title,desc,x,y,w,h): card + heading; returns the body start y.
function sectionCard(title: string, desc: string, x: f32, y: f32, w: f32, h: f32): f32 {
  card(x, y, w, h);
  drawText(T.F_H3, title, x + px(24), y + px(36), T.TEXT);
  if (desc.length > 0) drawText(T.F_SMALL, desc, x + px(24), y + px(58), T.TEXT_SECONDARY);
  return y + px(desc.length > 0 ? 78 : 58);
}

function label(text: string, x: f32, y: f32): void {
  drawText(T.F_SMALL, text, x, y, T.TEXT_SECONDARY);
}

function contentFooter(x: f32, y: f32, w: f32): f32 {
  fillRect(snap(x), snap(y), snap(w), hair(), T.BORDER_SUBTLE);
  let ly = y + px(28);
  let cx = x;
  let items = ["Documentação", "GitHub", "Atalhos", "Status"];
  for (let i = 0; i < items.length; i++) {
    let tw = measureText(T.F_SMALL, items[i]);
    let id = idOfN("footer.link", i);
    if (buttonBehavior(id, cx, ly - px(14), tw, px(20))) pushToast("Link: " + items[i]);
    let hov = hotId == id;
    if (hov) setCursor(1);
    drawText(T.F_SMALL, items[i], cx, ly, hov ? T.BLUE : T.TEXT_SECONDARY);
    cx += tw + px(10);
    if (i < items.length - 1) {
      drawText(T.F_SMALL, "|", cx, ly, T.BORDER);
      cx += measureText(T.F_SMALL, "|") + px(10);
    }
  }
  let cop = "© 2026 CloudKit";
  drawText(T.F_SMALL, cop, x + w - measureText(T.F_SMALL, cop), ly, T.TEXT_MUTED);
  return ly + px(20);
}

// ════════════════════════════════════════════════════════════════
// SCREEN 0 — Visão geral
// ════════════════════════════════════════════════════════════════
const STAT_NUMS = ["0", "~30 KB", "60 fps", "1"];
const STAT_LBLS = ["nós DOM", "de WASM", "rasterizador AA", "canvas"];

function drawOverview(x: f32, y: f32, w: f32): f32 {
  y = screenTitle("CloudKit — UI 100% WebAssembly", "Todos os pixels desta página nascem dentro do WASM: rasterizador AA, texto por atlas e imgui.", x, y);

  drawText(T.F_BODY, "O JavaScript apenas encaminha eventos e copia o framebuffer para um único canvas.", x, y + px(6), T.TEXT_SECONDARY);
  drawText(T.F_BODY, "Explore o catálogo pela barra lateral — cada tela demonstra um grupo de componentes.", x, y + px(26), T.TEXT_SECONDARY);
  y += px(48);

  // stat cards
  let gap = px(16);
  let cw = (w - gap * 3) / 4;
  let ch = px(96);
  for (let i = 0; i < 4; i++) {
    let cx = x + <f32>i * (cw + gap);
    card(cx, y, cw, ch);
    drawText(T.F_H2, STAT_NUMS[i], cx + px(20), y + px(44), T.BLUE);
    drawText(T.F_SMALL, STAT_LBLS[i], cx + px(20), y + px(68), T.TEXT_SECONDARY);
  }
  y += ch + px(28);

  // shortcut cards (screens 1..6)
  drawText(T.F_H3, "Catálogo", x, y + px(10), T.TEXT);
  y += px(28);
  let cols = 3;
  let scw = (w - gap * <f32>(cols - 1)) / <f32>cols;
  let sch = px(108);
  for (let i = 1; i < SCREENS; i++) {
    let k = i - 1;
    let row = k / cols;
    let col = k % cols;
    let cx = x + <f32>col * (scw + gap);
    let cy = y + <f32>row * (sch + gap);
    let id = idOfN("ov.short", i);
    let clicked = buttonBehavior(id, cx, cy, scw, sch);
    let hovT = anim01(id, hotId == id, 10.0);
    if (hotId == id) setCursor(1);
    let lift = hovT * px(2);
    shadowRoundRect(cx, cy - lift + px(4) + lift, scw, sch, px(T.R_LG), px(10.0 + 8.0 * hovT), <u32>(18.0 + 16.0 * hovT));
    fillRoundRect(cx, cy - lift, scw, sch, px(T.R_LG), T.BG);
    strokeRoundRect(cx + hair() * 0.5, cy - lift + hair() * 0.5, scw - hair(), sch - hair(), px(T.R_LG), hair(), lerpColor(T.BORDER, T.BLUE, hovT * 0.6));
    icon(NAV_ICONS[i], cx + px(30), cy - lift + px(32), px(20), lerpColor(T.TEXT_SECONDARY, T.BLUE, hovT));
    drawText(T.F_H3, NAV_LABELS[i], cx + px(50), cy - lift + px(38), T.TEXT);
    drawTextClipped(T.F_SMALL, NAV_DESCS[i], cx + px(20), cy - lift + px(68), scw - px(56), T.TEXT_SECONDARY);
    icon(IC_CHEVRON_RIGHT, cx + scw - px(22), cy - lift + sch * 0.5, px(14), lerpColor(T.BORDER_STRONG, T.BLUE, hovT));
    if (clicked) gotoScreen(i);
  }
  y += <f32>2 * (sch + gap) + px(12);
  return y;
}

// ════════════════════════════════════════════════════════════════
// SCREEN 1 — Botões
// ════════════════════════════════════════════════════════════════
function drawButtons(x: f32, y: f32, w: f32): f32 {
  y = screenTitle("Botões", "Relevo semi-3D: gradiente vertical, highlight interno, sombra — e pressed que desce 1px.", x, y);

  // variantes
  let by = sectionCard("Variantes", "primary, secondary, danger e ghost — passe o mouse e pressione.", x, y, w, px(150));
  let bx = x + px(24);
  if (buttonFull("bt.v.pri", "Primary", -1, bx, by, -1, BTN_PRIMARY, SIZE_MD, false)) pushToast("Primary clicado");
  bx += buttonW("Primary", SIZE_MD) + px(14);
  if (buttonFull("bt.v.sec", "Secondary", -1, bx, by, -1, BTN_SECONDARY, SIZE_MD, false)) pushToast("Secondary clicado");
  bx += buttonW("Secondary", SIZE_MD) + px(14);
  if (buttonFull("bt.v.dan", "Danger", -1, bx, by, -1, BTN_DANGER, SIZE_MD, false)) pushToastKind("Danger clicado", TOAST_ERROR);
  bx += buttonW("Danger", SIZE_MD) + px(14);
  if (buttonFull("bt.v.gho", "Ghost", -1, bx, by, -1, BTN_GHOST, SIZE_MD, false)) pushToast("Ghost clicado");
  y += px(150) + px(20);

  // estados
  by = sectionCard("Estados", "desabilitado e focus (clique para ver o anel de foco).", x, y, w, px(150));
  bx = x + px(24);
  buttonFull("bt.s.dis1", "Desabilitado", -1, bx, by, -1, BTN_PRIMARY, SIZE_MD, true);
  bx += buttonW("Desabilitado", SIZE_MD) + px(14);
  buttonFull("bt.s.dis2", "Desabilitado", -1, bx, by, -1, BTN_SECONDARY, SIZE_MD, true);
  bx += buttonW("Desabilitado", SIZE_MD) + px(14);
  buttonFull("bt.s.foc", "Clique p/ focar", -1, bx, by, -1, BTN_SECONDARY, SIZE_MD, false);
  y += px(150) + px(20);

  // tamanhos
  by = sectionCard("Tamanhos", "sm 28 · md 36 · lg 44 (px lógicos).", x, y, w, px(160));
  bx = x + px(24);
  let midY = by + px(22);
  if (buttonFull("bt.t.sm", "Small", -1, bx, midY - px(14), -1, BTN_PRIMARY, SIZE_SM, false)) pushToast("Small");
  bx += buttonW("Small", SIZE_SM) + px(14);
  if (buttonFull("bt.t.md", "Medium", -1, bx, midY - px(18), -1, BTN_PRIMARY, SIZE_MD, false)) pushToast("Medium");
  bx += buttonW("Medium", SIZE_MD) + px(14);
  if (buttonFull("bt.t.lg", "Large", -1, bx, midY - px(22), -1, BTN_PRIMARY, SIZE_LG, false)) pushToast("Large");
  y += px(160) + px(20);

  // com ícone
  by = sectionCard("Com ícone", "ícones procedurais desenhados com as mesmas primitivas.", x, y, w, px(150));
  bx = x + px(24);
  if (buttonFull("bt.i.new", "Criar serviço", IC_PLUS, bx, by, -1, BTN_PRIMARY, SIZE_MD, false)) pushToast("Serviço criado");
  bx += buttonW("Criar serviço", SIZE_MD) + px(16) + px(7) + px(14);
  if (buttonFull("bt.i.del", "Excluir", IC_TRASH, bx, by, -1, BTN_DANGER, SIZE_MD, false)) pushToastKind("Excluído", TOAST_ERROR);
  bx += buttonW("Excluir", SIZE_MD) + px(16) + px(7) + px(14);
  if (buttonFull("bt.i.cfg", "Configurar", IC_GEAR, bx, by, -1, BTN_SECONDARY, SIZE_MD, false)) pushToast("Configurações abertas");
  y += px(150) + px(20);

  // segmented
  by = sectionCard("Segmented control", "trilho cavado com segmento ativo em relevo.", x, y, w, px(160));
  gSegDemo = segmented("bt.seg1", x + px(24), by, ["Dia", "Semana", "Mês"], gSegDemo);
  gSegView = segmented("bt.seg2", x + px(24), by + px(46), ["Lista", "Grade", "Mapa", "Timeline"], gSegView);
  y += px(160) + px(20);

  // split button
  by = sectionCard("Split button", "ação principal + menu de variações.", x, y, w, px(150));
  let items = new Array<MenuItem>(0);
  items.push(menuItem("Implantar agora", IC_BOLT, false));
  items.push(menuItem("Implantar com aprovação", IC_LOCK, false));
  items.push(menuSeparator());
  items.push(menuItem("Cancelar implantação", IC_TRASH, true));
  if (splitButton("bt.split", "Implantar", x + px(24), by, BTN_PRIMARY, items) == 1) {
    pushToast("Implantação iniciada");
  }
  let pick = menuPickedFor("bt.split#menu");
  if (pick == 0) pushToast("Implantação imediata iniciada");
  else if (pick == 1) pushToast("Aguardando aprovação");
  else if (pick == 3) pushToastKind("Implantação cancelada", TOAST_ERROR);
  y += px(150);
  return y;
}

// ════════════════════════════════════════════════════════════════
// SCREEN 2 — Formulários
// ════════════════════════════════════════════════════════════════
function drawForms(x: f32, y: f32, w: f32): f32 {
  y = screenTitle("Formulários", "Inputs cavados com sombra interna, foco com anel azul e validação.", x, y);

  let colW = (w - px(48) - px(24)) / 2;
  let lx = x + px(24);
  let rx = lx + colW + px(24);

  // inputs
  let by = sectionCard("Inputs de texto", "normal, placeholder, desabilitado, inválido, com ícone e busca em pill.", x, y, w, px(310));
  label("Normal", lx, by + px(2));
  gInName = textInput("fm.name", lx, by + px(10), colW, gInName, "");
  label("Com placeholder", rx, by + px(2));
  gInMail = textInput("fm.mail", rx, by + px(10), colW, gInMail, "voce@exemplo.com");
  let row2 = by + px(76);
  label("Desabilitado", lx, row2 + px(2));
  textInputFull("fm.dis", lx, row2 + px(10), colW, "somente leitura", "", false, false, true, -1);
  label("Inválido", rx, row2 + px(2));
  textInputEx("fm.bad", rx, row2 + px(10), colW, "email-sem-arroba", "", false, true);
  drawText(T.F_CAPTION, "Informe um e-mail válido.", rx, row2 + px(64), T.DANGER);
  let row3 = row2 + px(82);
  label("Com ícone", lx, row3 + px(2));
  gInIcon = textInputFull("fm.icon", lx, row3 + px(10), colW, gInIcon, "usuário", false, false, false, IC_USER);
  label("Busca (pill)", rx, row3 + px(2));
  gInSearch = searchInput("fm.search", rx, row3 + px(10), colW, gInSearch);
  y += px(310) + px(20);

  // select + stepper + slider
  by = sectionCard("Select, stepper e slider", "o slider mostra uma bolha com o valor durante o arrasto.", x, y, w, px(190));
  label("Região", lx, by + px(2));
  gSelRegion = select("fm.region", lx, by + px(10), colW, REGION_OPTS, gSelRegion);
  label("Réplicas", rx, by + px(2));
  gStepVal = stepper("fm.step", rx, by + px(10), gStepVal, 0, 12);
  label("Limite de requisições: " + (<i32>Mathf.round(gSliderVal)).toString() + " req/s", lx, by + px(82));
  gSliderVal = slider("fm.slider", lx, by + px(92), colW, gSliderVal, 0.0, 100.0);
  y += px(190) + px(20);

  // checkbox / radio / toggle
  by = sectionCard("Seleção", "checkbox com estado indeterminado, radio group e toggles em 2 tamanhos.", x, y, w, px(210));
  // parent tri-state derived from two children
  let parentState = gChkA && gChkB ? CHK_ON : (gChkA || gChkB ? CHK_IND : CHK_OFF);
  let newParent = checkboxTri("fm.chkAll", "Todos os recursos", lx, by + px(4), parentState);
  if (newParent != parentState) {
    let on = newParent == CHK_ON;
    gChkA = on; gChkB = on;
  }
  gChkA = checkboxTri("fm.chkA", "Cache na borda", lx + px(24), by + px(34), gChkA ? CHK_ON : CHK_OFF) == CHK_ON;
  gChkB = checkboxTri("fm.chkB", "Compressão brotli", lx + px(24), by + px(62), gChkB ? CHK_ON : CHK_OFF) == CHK_ON;

  label("Ambiente padrão", rx, by + px(2));
  gRadioSel = radio("fm.radio", 0, "Produção", rx, by + px(14), gRadioSel);
  gRadioSel = radio("fm.radio", 1, "Staging", rx, by + px(42), gRadioSel);
  gRadioSel = radio("fm.radio", 2, "Desenvolvimento", rx, by + px(70), gRadioSel);

  gTglA = toggleSized("fm.tglA", "Modo de manutenção", lx, by + px(100), gTglA, false);
  gTglB = toggleSized("fm.tglB", "Logs verbosos (small)", lx, by + px(132), gTglB, true);
  y += px(210) + px(20);

  // example form with validation
  by = sectionCard("Formulário de exemplo", "validação ao enviar: nome obrigatório e e-mail com @.", x, y, w, px(250));
  let nameBad = gFormTriedSubmit && gFormName.length == 0;
  let mailBad = gFormTriedSubmit && !(gFormMail.length > 2 && gFormMail.includes("@"));
  label("Nome do projeto *", lx, by + px(2));
  gFormName = textInputEx("fmx.name", lx, by + px(10), colW, gFormName, "meu-projeto", false, nameBad);
  if (nameBad) drawText(T.F_CAPTION, "Obrigatório.", lx, by + px(64), T.DANGER);
  label("E-mail do responsável *", rx, by + px(2));
  gFormMail = textInputEx("fmx.mail", rx, by + px(10), colW, gFormMail, "voce@exemplo.com", false, mailBad);
  if (mailBad) drawText(T.F_CAPTION, "E-mail inválido.", rx, by + px(64), T.DANGER);
  let fr2 = by + px(82);
  label("Região", lx, fr2 + px(2));
  gFormRegion = select("fmx.region", lx, fr2 + px(10), colW, REGION_OPTS, gFormRegion);
  gFormNotify = toggleSized("fmx.notify", "Notificar por e-mail", rx, fr2 + px(18), gFormNotify, false);
  let submitY = fr2 + px(70);
  if (buttonFull("fmx.submit", "Enviar", -1, lx, submitY, -1, BTN_PRIMARY, SIZE_MD, false) || textInputSubmitted()) {
    gFormTriedSubmit = true;
    let okName = gFormName.length > 0;
    let okMail = gFormMail.length > 2 && gFormMail.includes("@");
    if (okName && okMail) {
      pushToast("Projeto \"" + gFormName + "\" criado em " + DATE_FIXED);
      gFormTriedSubmit = false;
      gFormName = ""; gFormMail = "";
      clearFocus();
    } else {
      pushToastKind("Corrija os campos destacados", TOAST_ERROR);
    }
  }
  if (buttonFull("fmx.clear", "Limpar", -1, lx + buttonW("Enviar", SIZE_MD) + px(12), submitY, -1, BTN_GHOST, SIZE_MD, false)) {
    gFormName = ""; gFormMail = ""; gFormTriedSubmit = false;
    clearFocus();
  }
  y += px(250);
  return y;
}

// ════════════════════════════════════════════════════════════════
// SCREEN 3 — Tabelas
// ════════════════════════════════════════════════════════════════
function drawTables(x: f32, y: f32, w: f32): f32 {
  ensureRows();
  y = screenTitle("Tabelas", "Ordenação por coluna, seleção com selecionar-todas, busca e paginação.", x, y);

  // build filtered view
  let q = gTblQuery.toLowerCase();
  let vis = new Array<i32>(0);
  for (let i = 0; i < gRows.length; i++) {
    if (q.length == 0 || gRows[i].name.includes(q)) vis.push(i);
  }
  let pageSize = gPageSizeIdx == 0 ? 5 : (gPageSizeIdx == 2 ? 20 : 10);
  let pageCount = (vis.length + pageSize - 1) / pageSize;
  if (pageCount < 1) pageCount = 1;
  if (gPage >= pageCount) gPage = pageCount - 1;
  if (gPage < 0) gPage = 0;
  let start = gPage * pageSize;
  let end = start + pageSize;
  if (end > vis.length) end = vis.length;
  let shown = end - start;

  // selection stats (over the filtered set)
  let selCount = 0;
  for (let i = 0; i < vis.length; i++) if (gRows[vis[i]].selected) selCount++;

  let rowH = tableRowH();
  let headH = snap(px(40));
  let toolH = px(64);
  let footH = px(60);
  let bodyH = shown > 0 ? <f32>shown * rowH : px(230);
  let cardH = toolH + headH + bodyH + footH + px(4);
  card(x, y, w, cardH);
  let hl = hair();

  // ── toolbar ──
  let tbY = y + px(14);
  gTblQuery = searchInput("tbl.q", x + px(16), tbY, px(280), gTblQuery);
  if (selCount > 0) {
    let selTxt = selCount.toString() + (selCount == 1 ? " selecionado" : " selecionados");
    let delW = buttonW("Excluir", SIZE_SM);
    let txW = measureText(T.F_BODY, selTxt);
    let bx = x + w - px(16) - delW;
    drawText(T.F_BODY, selTxt, bx - px(12) - txW, baselineIn(T.F_BODY, tbY, px(36)), T.TEXT_SECONDARY);
    if (buttonFull("tbl.del", "Excluir", -1, bx, tbY + px(4), delW, BTN_DANGER, SIZE_SM, false)) {
      let kept = new Array<SvcRow>(0);
      let removed = 0;
      for (let i = 0; i < gRows.length; i++) {
        if (gRows[i].selected && (q.length == 0 || gRows[i].name.includes(q))) { removed++; continue; }
        kept.push(gRows[i]);
      }
      gRows = kept;
      pushToastKind(removed.toString() + (removed == 1 ? " linha excluída" : " linhas excluídas"), TOAST_ERROR);
    }
  } else {
    let cnt = vis.length.toString() + " de " + gRows.length.toString() + " serviços";
    drawText(T.F_SMALL, cnt, x + w - px(16) - measureText(T.F_SMALL, cnt), baselineIn(T.F_SMALL, tbY, px(36)), T.TEXT_MUTED);
  }

  // ── header ──
  let hy = y + toolH;
  fillRect(snap(x + px(1)), snap(hy), snap(w - px(2)), headH, T.BG_TABLE_HEAD);
  fillRect(snap(x + px(1)), snap(hy + headH - hl), snap(w - px(2)), hl, T.BORDER_SUBTLE);
  // column layout
  let cbW = px(48);
  let nameW = w * 0.26;
  let envW = w * 0.15;
  let stW = w * 0.19;
  let rgW = w * 0.14;
  // select-all tri-state
  let allState = CHK_OFF;
  if (vis.length > 0 && selCount == vis.length) allState = CHK_ON;
  else if (selCount > 0) allState = CHK_IND;
  if (checkboxBoxAt(idOf("tbl.selall"), x + px(16), hy + (headH - px(16)) * 0.5, allState)) {
    let target = allState != CHK_ON;
    for (let i = 0; i < vis.length; i++) gRows[vis[i]].selected = target;
    markDirty();
  }
  let hx = x + cbW;
  let colX = new StaticArray<f32>(5);
  let colW2 = new StaticArray<f32>(5);
  colX[0] = hx; colW2[0] = nameW;
  colX[1] = hx + nameW; colW2[1] = envW;
  colX[2] = hx + nameW + envW; colW2[2] = stW;
  colX[3] = hx + nameW + envW + stW; colW2[3] = rgW;
  colX[4] = hx + nameW + envW + stW + rgW; colW2[4] = w - cbW - nameW - envW - stW - rgW - px(16);
  let colNames = ["Serviço", "Ambiente", "Status", "Região"];
  for (let c = 0; c < 4; c++) {
    let st = gSortCol == c ? (gSortAsc ? 1 : 2) : 0;
    if (thSortCell("tbl.h" + c.toString(), colNames[c], colX[c], hy, colW2[c], headH, st)) {
      if (gSortCol == c) gSortAsc = !gSortAsc;
      else { gSortCol = c; gSortAsc = true; }
      sortRows();
      markDirty();
    }
  }
  drawText(T.F_SMALL, "Atualizado", colX[4] + px(16), baselineIn(T.F_SMALL, hy, headH), T.TEXT_SECONDARY);

  // ── rows ──
  let ry = hy + headH;
  if (shown == 0) {
    if (emptyState("tbl.empty", x, ry + px(10), w, IC_SEARCH,
        "Nenhum serviço encontrado", "Tente outro termo de busca.", "Limpar busca")) {
      gTblQuery = "";
      clearFocus();
      markDirty();
    }
  } else {
    for (let k = start; k < end; k++) {
      let ri = vis[k];
      let row = gRows[ri];
      let hov = interactable() && pointIn(x, ry, w, rowH);
      if (row.selected) fillRect(snap(x + px(1)), snap(ry), snap(w - px(2)), rowH, 0xFFF0F6FF);
      else if (hov) fillRect(snap(x + px(1)), snap(ry), snap(w - px(2)), rowH, T.ROW_HOVER);
      fillRect(snap(x + px(1)), snap(ry + rowH - hl), snap(w - px(2)), hl, T.BORDER_SUBTLE);
      // checkbox
      if (checkboxBoxAt(idOfN("tbl.rowchk", ri), x + px(16), ry + (rowH - px(16)) * 0.5, row.selected ? CHK_ON : CHK_OFF)) {
        row.selected = !row.selected;
        markDirty();
      }
      // cells
      drawTextClipped(T.F_BODY_SB, row.name, colX[0] + px(16), baselineIn(T.F_BODY_SB, ry, rowH), colW2[0] - px(24), T.TEXT);
      let envVar = row.env == 0 ? BADGE_SUCCESS : (row.env == 1 ? BADGE_WARN : BADGE_DEFAULT);
      badge(ENV_NAMES[row.env], colX[1] + px(16), ry + (rowH - px(18)) * 0.5, envVar);
      statusBadge(STATUS_NAMES[row.status], colX[2] + px(16), ry + (rowH - px(20)) * 0.5, statusColor(row.status));
      drawText(T.F_BODY, REGION_SHORT[row.region], colX[3] + px(16), baselineIn(T.F_BODY, ry, rowH), T.TEXT_SECONDARY);
      drawText(T.F_BODY, DATE_FIXED, colX[4] + px(16), baselineIn(T.F_BODY, ry, rowH), T.TEXT_SECONDARY);
      ry += rowH;
    }
  }

  // ── footer: page size + pagination ──
  let fy = y + cardH - footH + px(12);
  gPageSizeIdx = select("tbl.psize", x + px(16), fy, px(140), PAGESIZE_OPTS, gPageSizeIdx);
  if (vis.length > 0) {
    let info = "Mostrando " + (start + 1).toString() + "–" + end.toString() + " de " + vis.length.toString();
    drawText(T.F_SMALL, info, x + px(172), baselineIn(T.F_SMALL, fy, px(36)), T.TEXT_MUTED);
  }
  gPage = pagination("tbl.pg", x + w - px(16) - paginationW(pageCount), fy + px(4), gPage, pageCount);

  y += cardH;
  return y;
}

// ════════════════════════════════════════════════════════════════
// SCREEN 4 — Listas
// ════════════════════════════════════════════════════════════════
function drawLists(x: f32, y: f32, w: f32): f32 {
  ensureTree();
  ensureChips();
  y = screenTitle("Listas", "List view com avatar, tree view animado, accordion, breadcrumbs e tags.", x, y);

  let hl = hair();
  let colW = (w - px(24)) / 2;

  // ── list view (left column) ──
  let itemH = snap(px(60));
  let lvH = px(66) + <f32>LIST_NAMES.length * itemH + px(16);
  let by = sectionCard("List view", "", x, y, colW, lvH);
  let ly = by + px(4);
  for (let i = 0; i < LIST_NAMES.length; i++) {
    let hov = interactable() && pointIn(x + px(1), ly, colW - px(2), itemH);
    if (hov) fillRect(snap(x + px(1)), snap(ly), snap(colW - px(2)), itemH, T.ROW_HOVER);
    if (i > 0) fillRect(snap(x + px(16)), snap(ly), snap(colW - px(32)), hl, T.BORDER_SUBTLE);
    avatar(x + px(38), ly + itemH * 0.5, px(16), LIST_INITS[i], AVATAR_COLORS[i]);
    drawText(T.F_BODY_SB, LIST_NAMES[i], x + px(64), ly + itemH * 0.5 - px(3), T.TEXT);
    drawText(T.F_SMALL, LIST_ROLES[i], x + px(64), ly + itemH * 0.5 + px(15), T.TEXT_MUTED);
    if (buttonFull("lst.act" + i.toString(), "Convidar", -1, x + colW - px(16) - buttonW("Convidar", SIZE_SM), ly + (itemH - snap(px(28))) * 0.5, -1, BTN_SECONDARY, SIZE_SM, false)) {
      pushToast("Convite enviado para " + LIST_NAMES[i]);
    }
    ly += itemH;
  }

  // ── tree view (right column) ──
  let rowH = snap(px(32));
  let treeBodyH = computeTreeEff();
  let tvH = px(66) + treeBodyH + px(20);
  let tx = x + colW + px(24);
  let tby = sectionCard("Tree view", "", tx, y, colW, tvH);
  let tyy = tby + px(2);
  pushClip(tx + px(1), tby, colW - px(2), treeBodyH + px(8));
  for (let i = 0; i < TREE_N; i++) {
    let eff = gTreeEff[i];
    if (eff < 0.01) continue;
    let rh = rowH * eff;
    let alpha = <u32>(eff * 255.0);
    let indent = px(16) + <f32>TREE_DEPTH[i] * px(20);
    let id = idOfN("tree.row", i);
    let hov = eff > 0.9 && interactable() && pointIn(tx + px(1), tyy, colW - px(2), rh);
    let selT = anim01(id ^ 0x51, gTreeSel == i, 12.0);
    if (selT > 0.02) fillRect(snap(tx + px(6)), snap(tyy + px(1)), snap(colW - px(12)), rh - px(2), lerpColor(T.BG, T.BG_SELECTED, selT));
    else if (hov) fillRect(snap(tx + px(6)), snap(tyy + px(1)), snap(colW - px(12)), rh - px(2), T.BG_HOVER);
    if (hov) setCursor(1);
    if (eff > 0.9 && buttonBehavior(id, tx + px(1), tyy, colW - px(2), rh)) {
      if (TREE_FOLDER[i]) { gTreeExpanded[i] = !gTreeExpanded[i]; markDirty(); }
      else { gTreeSel = i; markDirty(); }
    }
    let cy = tyy + rh * 0.5;
    if (TREE_FOLDER[i]) {
      treeChevron(tx + indent + px(6), cy, px(14), gTreeT[i], T.withAlpha(T.TEXT_SECONDARY, alpha));
      icon(IC_FOLDER, tx + indent + px(26), cy, px(15), T.withAlpha(T.BRAND_ORANGE, alpha));
    } else {
      icon(IC_FILE, tx + indent + px(26), cy, px(14), T.withAlpha(T.TEXT_MUTED, alpha));
    }
    let fnt = gTreeSel == i ? T.F_BODY_SB : T.F_BODY;
    drawText(fnt, TREE_LABELS[i], tx + indent + px(40), cy + px(5), T.withAlpha(gTreeSel == i ? T.TEXT : T.TEXT_SECONDARY, alpha));
    tyy += rh;
  }
  popClip();

  let bottomL = y + lvH;
  let bottomR = y + tvH;
  y = (bottomL > bottomR ? bottomL : bottomR) + px(20);

  // ── accordion ──
  // compute anim first, then the card height
  let accT = new StaticArray<f32>(3);
  let accHeadH = snap(px(46));
  let accBodyH = px(58);
  let accTotal: f32 = 0;
  for (let i = 0; i < 3; i++) {
    accT[i] = anim01(idOfN("acc.t", i), gAccOpen == i, 9.0);
    accTotal += accHeadH + accBodyH * accT[i];
  }
  let accCardH = px(66) + accTotal + px(20);
  let aby = sectionCard("Accordion", "", x, y, w, accCardH);
  let ay = aby + px(2);
  for (let i = 0; i < 3; i++) {
    let id = idOfN("acc.h", i);
    let hov = interactable() && pointIn(x + px(1), ay, w - px(2), accHeadH);
    if (hov) { setCursor(1); fillRect(snap(x + px(1)), snap(ay), snap(w - px(2)), accHeadH, T.BG_HOVER); }
    if (buttonBehavior(id, x + px(1), ay, w - px(2), accHeadH)) {
      gAccOpen = gAccOpen == i ? -1 : i;
      markDirty();
    }
    treeChevron(x + px(28), ay + accHeadH * 0.5, px(14), accT[i], T.TEXT_SECONDARY);
    drawText(T.F_BODY_SB, ACC_TITLES[i], x + px(46), baselineIn(T.F_BODY_SB, ay, accHeadH), T.TEXT);
    ay += accHeadH;
    let bh = accBodyH * accT[i];
    if (bh > 1) {
      pushClip(x + px(1), ay, w - px(2), bh);
      let alpha = <u32>(accT[i] * 255.0);
      let body = ACC_BODIES[i];
      let nl = body.indexOf("\n");
      let l1 = nl >= 0 ? body.substring(0, nl) : body;
      let l2 = nl >= 0 ? body.substring(nl + 1) : "";
      drawText(T.F_BODY, l1, x + px(46), ay + px(22), T.withAlpha(T.TEXT_SECONDARY, alpha));
      if (l2.length > 0) drawText(T.F_BODY, l2, x + px(46), ay + px(42), T.withAlpha(T.TEXT_SECONDARY, alpha));
      popClip();
      ay += bh;
    }
    fillRect(snap(x + px(16)), snap(ay), snap(w - px(32)), hl, T.BORDER_SUBTLE);
  }
  y += accCardH + px(20);

  // ── breadcrumbs + chips ──
  let bcH = px(150);
  let bby = sectionCard("Breadcrumbs e tags removíveis", "", x, y, w, bcH);
  let crumbs = ["Início", "Projetos", "CloudKit", "Componentes"];
  let ci = breadcrumbs("lst.bc", crumbs, x + px(24), bby);
  if (ci >= 0) pushToast("Navegar para: " + crumbs[ci]);
  let chY = bby + px(40);
  let chX = x + px(24);
  let anyChip = false;
  for (let i = 0; i < 5; i++) {
    if (!gChipAlive[i]) continue;
    anyChip = true;
    if (chip("lst.chip" + i.toString(), CHIP_LABELS[i], chX, chY)) {
      gChipAlive[i] = false;
      markDirty();
    }
    chX += chipW(CHIP_LABELS[i]) + px(8);
  }
  if (!anyChip) {
    drawText(T.F_SMALL, "Todas as tags foram removidas.", x + px(24), chY + px(17), T.TEXT_MUTED);
    if (buttonFull("lst.chip.reset", "Restaurar tags", -1, x + px(230), chY - px(2), -1, BTN_SECONDARY, SIZE_SM, false)) {
      for (let i = 0; i < 5; i++) gChipAlive[i] = true;
      markDirty();
    }
  }
  y += bcH;
  return y;
}

// ════════════════════════════════════════════════════════════════
// SCREEN 5 — Feedback
// ════════════════════════════════════════════════════════════════
const BANNER_TEXTS = [
  "Novidade: métricas em tempo real estão disponíveis no plano Pro.",
  "Implantação concluída com sucesso em " + DATE_FIXED + ".",
  "Certificado expira em 7 dias — renove para evitar interrupção.",
  "Falha ao sincronizar a zona — verifique as credenciais."
];

function drawFeedback(x: f32, y: f32, w: f32): f32 {
  ensureBanners();
  y = screenTitle("Feedback", "Badges, banners, progresso, spinner, skeleton, tooltip e empty-state.", x, y);

  // badges
  let by = sectionCard("Badges", "", x, y, w, px(120));
  let bx = x + px(24);
  bx += badge("Default", bx, by, BADGE_DEFAULT) + px(10);
  bx += badge("Success", bx, by, BADGE_SUCCESS) + px(10);
  bx += badge("Warning", bx, by, BADGE_WARN) + px(10);
  bx += badge("Danger", bx, by, BADGE_DANGER) + px(24);
  bx += statusBadge("Ativo", bx, by - px(1), T.SUCCESS) + px(10);
  bx += statusBadge("Degradado", bx, by - px(1), T.WARN) + px(10);
  statusBadge("Falha", bx, by - px(1), T.DANGER);
  y += px(120) + px(20);

  // alert banners
  let aliveCount = 0;
  for (let i = 0; i < 4; i++) if (gBannerAlive[i]) aliveCount++;
  let bannersH = px(66) + <f32>aliveCount * px(56) + (aliveCount < 4 ? px(48) : px(8)) + px(8);
  let ay = sectionCard("Alert banners", "quatro sabores com botão de fechar.", x, y, w, bannersH);
  for (let i = 0; i < 4; i++) {
    if (!gBannerAlive[i]) continue;
    if (alertBanner("fb.banner" + i.toString(), i, BANNER_TEXTS[i], x + px(24), ay, w - px(48))) {
      gBannerAlive[i] = false;
      markDirty();
    }
    ay += px(56);
  }
  if (aliveCount < 4) {
    if (buttonFull("fb.banner.reset", "Restaurar banners", -1, x + px(24), ay + px(4), -1, BTN_SECONDARY, SIZE_SM, false)) {
      for (let i = 0; i < 4; i++) gBannerAlive[i] = true;
      markDirty();
    }
  }
  y += bannersH + px(20);

  // progress + spinner
  let py2 = sectionCard("Progress e spinner", "", x, y, w, px(150));
  gProgressOn = toggleSized("fb.prog.tgl", "Simular progresso", x + px(24), py2, gProgressOn, false);
  if (gProgressOn) {
    gProgressVal += <f32>dtMs * 0.00012;
    if (gProgressVal > 1.0) gProgressVal = 0.0;
    keepAnimating(); markDirty();
  }
  progressBar(x + px(24), py2 + px(44), w * 0.45, gProgressVal);
  let pct = (<i32>Mathf.round(gProgressVal * 100.0)).toString() + "%";
  drawText(T.F_SMALL, pct, x + px(24) + w * 0.45 + px(12), py2 + px(52), T.TEXT_MUTED);
  spinner(x + w - px(220), py2 + px(24), px(10));
  spinner(x + w - px(160), py2 + px(24), px(16));
  spinner(x + w - px(80), py2 + px(24), px(24));
  y += px(150) + px(20);

  // skeleton
  let sy = sectionCard("Skeleton loading", "alterne para ver os blocos pulsantes.", x, y, w, px(190));
  gSkeletonOn = toggleSized("fb.skel.tgl", "Carregando…", x + px(24), sy, gSkeletonOn, false);
  let skY = sy + px(40);
  if (gSkeletonOn) {
    skeleton(x + px(24), skY, px(44), px(44));
    skeleton(x + px(80), skY, w * 0.4, px(14));
    skeleton(x + px(80), skY + px(22), w * 0.3, px(12));
    skeleton(x + px(24), skY + px(58), w * 0.55, px(12));
  } else {
    avatar(x + px(46), skY + px(22), px(22), "CK", T.BLUE);
    drawText(T.F_BODY_SB, "CloudKit engine", x + px(80), skY + px(18), T.TEXT);
    drawText(T.F_SMALL, "Conteúdo carregado — 100% WASM", x + px(80), skY + px(38), T.TEXT_SECONDARY);
    drawText(T.F_SMALL, "Nenhum nó DOM foi ferido durante a renderização desta página.", x + px(24), skY + px(68), T.TEXT_MUTED);
  }
  y += px(190) + px(20);

  // tooltip demo
  let ty2 = sectionCard("Tooltip", "pare o mouse sobre os ícones (~500 ms).", x, y, w, px(130));
  let icons: StaticArray<i32> = [IC_GLOBE, IC_BOLT, IC_DATABASE, IC_LOCK, IC_GEAR];
  let tips = ["Rede global", "Aceleração", "Armazenamento", "Segurança", "Configurações"];
  let ix = x + px(30);
  for (let i = 0; i < 5; i++) {
    let hov = interactable() && pointIn(ix - px(14), ty2 - px(2), px(32), px(32));
    if (hov) { setCursor(1); fillRoundRect(ix - px(14), ty2 - px(2), px(32), px(32), px(6), T.BG_HOVER); }
    icon(icons[i], ix + px(2), ty2 + px(14), px(18), hov ? T.BLUE : T.TEXT_SECONDARY);
    tooltip(tips[i], ix - px(14), ty2 - px(2), px(32), px(32), hov);
    ix += px(48);
  }
  y += px(130) + px(20);

  // empty state
  let ey = sectionCard("Empty state", "", x, y, w, px(270));
  if (emptyState("fb.empty", x, ey - px(6), w, IC_INBOX,
      "Nenhum evento por aqui", "Quando algo acontecer, os eventos aparecem nesta lista.", "Criar primeiro evento")) {
    pushToast("Evento criado");
  }
  y += px(270);
  return y;
}

// ════════════════════════════════════════════════════════════════
// SCREEN 6 — Overlays
// ════════════════════════════════════════════════════════════════
function drawOverlays(x: f32, y: f32, w: f32): f32 {
  y = screenTitle("Overlays", "Modais com fade+scale, dropdown menu e toasts empilháveis.", x, y);

  // modals
  let by = sectionCard("Modais", "formulário completo e confirmação destrutiva.", x, y, w, px(150));
  let bx = x + px(24);
  if (buttonFull("ov.m.form", "Novo projeto…", IC_PLUS, bx, by, -1, BTN_PRIMARY, SIZE_MD, false)) {
    gMName = ""; gMPlan = 0; gMActive = true; gMTried = false;
    openModal("m.form");
  }
  bx += buttonW("Novo projeto…", SIZE_MD) + px(16) + px(7) + px(14);
  if (buttonFull("ov.m.del", "Excluir recurso…", IC_TRASH, bx, by, -1, BTN_DANGER, SIZE_MD, false)) {
    openModal("m.confirm");
  }
  y += px(150) + px(20);

  // dropdown menu
  by = sectionCard("Dropdown menu", "itens com ícone, separador e item destrutivo.", x, y, w, px(150));
  let mw = px(220);
  if (buttonFull("ov.menu.btn", "Ações", IC_DOTS, x + px(24), by, -1, BTN_SECONDARY, SIZE_MD, false)) {
    if (menuOpenFor("ov.menu")) closeMenu();
    else {
      let items = new Array<MenuItem>(0);
      items.push(menuItem("Editar", IC_GEAR, false));
      items.push(menuItem("Duplicar", IC_PLUS, false));
      items.push(menuItem("Mover para…", IC_ARROW_RIGHT, false));
      items.push(menuSeparator());
      items.push(menuItem("Excluir", IC_TRASH, true));
      openMenu("ov.menu", x + px(24), by + snap(px(36)) + px(4), mw, items);
    }
  }
  let mp = menuPickedFor("ov.menu");
  if (mp == 0) pushToast("Editar selecionado");
  else if (mp == 1) pushToast("Recurso duplicado");
  else if (mp == 2) pushToast("Movido para outro projeto");
  else if (mp == 4) pushToastKind("Recurso excluído", TOAST_ERROR);
  y += px(150) + px(20);

  // toasts
  by = sectionCard("Toasts", "empilham no canto inferior direito e somem após 4 s.", x, y, w, px(150));
  bx = x + px(24);
  if (buttonFull("ov.t.ok", "Sucesso", -1, bx, by, -1, BTN_SECONDARY, SIZE_MD, false))
    pushToast("Operação concluída com sucesso");
  bx += buttonW("Sucesso", SIZE_MD) + px(14);
  if (buttonFull("ov.t.warn", "Aviso", -1, bx, by, -1, BTN_SECONDARY, SIZE_MD, false))
    pushToastKind("Uso de CPU acima de 80%", TOAST_WARN);
  bx += buttonW("Aviso", SIZE_MD) + px(14);
  if (buttonFull("ov.t.err", "Erro", -1, bx, by, -1, BTN_SECONDARY, SIZE_MD, false))
    pushToastKind("Não foi possível salvar as alterações", TOAST_ERROR);
  y += px(150);
  return y;
}

// modal bodies are drawn late (over everything), driven by widget modal state.
function drawModals(W: f32, H: f32): void {
  // ── form modal ──
  let bodyY = modalBegin("m.form", "Novo projeto", px(480), px(400), W, H);
  if (bodyY >= 0) {
    let mxp = modalX(), mwp = modalW();
    let lx = mxp + px(24);
    let fw = mwp - px(48);
    let yy = bodyY + px(20);
    let nameBad = gMTried && gMName.length == 0;
    label("Nome do projeto *", lx, yy);
    gMName = textInputEx("m.form.name", lx, yy + px(8), fw, gMName, "meu-projeto", false, nameBad);
    if (nameBad) drawText(T.F_CAPTION, "Obrigatório.", lx, yy + px(62), T.DANGER);
    yy += px(78);
    label("Plano", lx, yy);
    gMPlan = select("m.form.plan", lx, yy + px(8), fw, PLAN_OPTS, gMPlan);
    yy += px(78);
    gMActive = toggleSized("m.form.active", "Ativar imediatamente", lx, yy, gMActive, false);
    // footer
    let fy = modalY() + modalH() - px(64);
    fillRect(snap(mxp), snap(fy), snap(mwp), hair(), T.BORDER_SUBTLE);
    let saveW = buttonW("Salvar", SIZE_MD);
    let cancW = buttonW("Cancelar", SIZE_MD);
    if (buttonFull("m.form.cancel", "Cancelar", -1, mxp + mwp - px(24) - saveW - px(12) - cancW, fy + px(14), cancW, BTN_SECONDARY, SIZE_MD, false)) {
      requestCloseModal();
    }
    if (buttonFull("m.form.save", "Salvar", -1, mxp + mwp - px(24) - saveW, fy + px(14), saveW, BTN_PRIMARY, SIZE_MD, false)) {
      gMTried = true;
      if (gMName.length > 0) {
        pushToast("Projeto \"" + gMName + "\" (" + PLAN_OPTS[gMPlan] + ") criado");
        requestCloseModal();
      }
    }
    modalEnd();
  }

  // ── destructive confirm modal ──
  bodyY = modalBegin("m.confirm", "Excluir recurso", px(440), px(240), W, H);
  if (bodyY >= 0) {
    let mxp = modalX(), mwp = modalW();
    let lx = mxp + px(24);
    drawText(T.F_BODY, "Esta ação é permanente e não pode ser desfeita.", lx, bodyY + px(34), T.TEXT);
    drawText(T.F_BODY, "O serviço \"edge-cache\" será removido de todas as regiões.", lx, bodyY + px(56), T.TEXT_SECONDARY);
    let fy = modalY() + modalH() - px(64);
    fillRect(snap(mxp), snap(fy), snap(mwp), hair(), T.BORDER_SUBTLE);
    let delW = buttonW("Excluir", SIZE_MD);
    let cancW = buttonW("Cancelar", SIZE_MD);
    if (buttonFull("m.conf.cancel", "Cancelar", -1, mxp + mwp - px(24) - delW - px(12) - cancW, fy + px(14), cancW, BTN_SECONDARY, SIZE_MD, false)) {
      requestCloseModal();
    }
    if (buttonFull("m.conf.del", "Excluir", -1, mxp + mwp - px(24) - delW, fy + px(14), delW, BTN_DANGER, SIZE_MD, false)) {
      pushToastKind("Recurso excluído permanentemente", TOAST_ERROR);
      requestCloseModal();
    }
    modalEnd();
  }
}

// ════════════════════════════════════════════════════════════════
// Chrome: topbar + sidebar
// ════════════════════════════════════════════════════════════════
function drawTopbar(W: f32): f32 {
  let tbH = snap(px(T.TOPBAR_H));
  let hl = hair();
  fillRect(0, 0, W, tbH, T.WHITE);
  fillRect(0, snap(tbH - hl), W, hl, T.BORDER_SUBTLE);
  icon(IC_CLOUD, px(30), tbH * 0.5, px(28), T.BRAND_ORANGE);
  drawText(T.F_H2, "CloudKit", px(52), tbH * 0.5 + px(7), T.TEXT);
  badge("WASM", px(146), tbH * 0.5 - px(9), BADGE_WARN);

  // right side: Tema, Sobre, avatar
  let rx = W - px(24);
  // avatar
  let avR = px(15);
  let avId = idOf("tb.avatar");
  let avX = rx - avR * 2;
  let avHov = interactable() && pointIn(avX, tbH * 0.5 - avR, avR * 2, avR * 2);
  if (avHov) setCursor(1);
  if (buttonBehavior(avId, avX, tbH * 0.5 - avR, avR * 2, avR * 2)) pushToast("Conta: iskschluter@gmail.com");
  avatar(avX + avR, tbH * 0.5, avR, "IS", avHov ? T.BLUE_HOVER : T.BLUE);
  tooltip("iskschluter@gmail.com", avX, tbH * 0.5 - avR, avR * 2, avR * 2, avHov);
  rx = avX - px(20);

  // "Sobre"
  let sw = measureText(T.F_BODY, "Sobre") + px(22);
  let sx = rx - sw;
  let sid = idOf("tb.about");
  let sHov = interactable() && pointIn(sx, px(12), sw, tbH - px(24));
  if (sHov) setCursor(1);
  if (buttonBehavior(sid, sx, px(12), sw, tbH - px(24))) pushToast("CloudKit — demo recreativa, " + DATE_FIXED);
  icon(IC_QUESTION, sx + px(8), tbH * 0.5, px(15), sHov ? T.BLUE : T.TEXT_SECONDARY);
  drawText(T.F_BODY, "Sobre", sx + px(20), tbH * 0.5 + px(5), sHov ? T.BLUE : T.TEXT_SECONDARY);
  tooltip("Sobre o CloudKit", sx, px(12), sw, tbH - px(24), sHov);
  rx = sx - px(16);

  // "Tema"
  let tw = measureText(T.F_BODY, "Tema") + px(22);
  let txx = rx - tw;
  let tid = idOf("tb.theme");
  let tHov = interactable() && pointIn(txx, px(12), tw, tbH - px(24));
  if (tHov) setCursor(1);
  if (buttonBehavior(tid, txx, px(12), tw, tbH - px(24))) pushToastKind("Tema escuro em breve", TOAST_WARN);
  icon(IC_SPARKLE, txx + px(8), tbH * 0.5, px(15), tHov ? T.BLUE : T.TEXT_SECONDARY);
  drawText(T.F_BODY, "Tema", txx + px(20), tbH * 0.5 + px(5), tHov ? T.BLUE : T.TEXT_SECONDARY);
  tooltip("Alternar tema", txx, px(12), tw, tbH - px(24), tHov);
  return tbH;
}

function drawSidebar(tbH: f32, H: f32): f32 {
  let sbW = snap(px(T.SIDEBAR_W));
  let hl = hair();
  fillRect(0, tbH, sbW, H - tbH, T.WHITE);
  fillRect(snap(sbW - hl), tbH, hl, H - tbH, T.BORDER_SUBTLE);

  let y = tbH + px(20);
  drawText(T.F_CAPTION, "COMPONENTES", px(16), y + px(4), T.TEXT_MUTED);
  y += px(16);

  let itemH = snap(px(36));
  for (let i = 0; i < SCREENS; i++) {
    let id = idOfN("nav.item", i);
    let on = gScreen == i;
    let hovT = anim01(id, hotId == id && !on, 12.0);
    if (buttonBehavior(id, 0, y, sbW - hl, itemH)) gotoScreen(i);
    if (hotId == id) setCursor(1);
    if (on) {
      fillRect(px(6), snap(y + px(2)), snap(sbW - px(12)), itemH - px(4), T.BG_SELECTED);
      fillRoundRect(px(6), y + px(6), px(3), itemH - px(12), px(1.5), T.BLUE);
    } else if (hovT > 0.02) {
      fillRect(px(6), snap(y + px(2)), snap(sbW - px(12)), itemH - px(4), T.withAlpha(T.BG_HOVER, <u32>(hovT * 255.0)));
    }
    icon(NAV_ICONS[i], px(30), y + itemH * 0.5, px(16), on ? T.BLUE : T.TEXT_SECONDARY);
    drawText(on ? T.F_BODY_SB : T.F_BODY, NAV_LABELS[i], px(48), baselineIn(T.F_BODY, y, itemH), on ? T.TEXT : T.TEXT_SECONDARY);
    y += itemH;
  }

  // bottom hint
  let hy = H - px(56);
  fillRect(px(16), snap(hy - px(12)), snap(sbW - px(32)), hl, T.BORDER_SUBTLE);
  drawText(T.F_CAPTION, "Renderizado em WASM", px(16), hy + px(6), T.TEXT_MUTED);
  drawText(T.F_CAPTION, DATE_FIXED, px(16), hy + px(22), T.TEXT_MUTED);
  return sbW;
}

// ════════════════════════════════════════════════════════════════
// render(W,H): one frame. W/H are physical framebuffer pixels.
// ════════════════════════════════════════════════════════════════
export function render(W: f32, H: f32): void {
  // overlays gate base-widget interaction (set before base widgets)
  setOverlayActive(selectIsOpen() || anyModalOpen() || menuIsOpen());

  clear(T.BG);

  let tbH = drawTopbar(W);
  let sbW = drawSidebar(tbH, H);

  // ── content scroll area ──
  let areaX = sbW;
  let areaY = tbH;
  let areaW = W - sbW;
  let areaH = H - tbH;
  let pad = px(40);
  let contentW = areaW - pad * 2;
  let maxW = px(1100);
  if (contentW > maxW) contentW = maxW;
  let cx = areaX + pad;

  let cH = gContentH[gScreen];
  if (cH < areaH) cH = areaH;
  let off = beginScroll(idOfN("content.scroll", gScreen), areaX, areaY, areaW, areaH, cH);
  let y0 = areaY - off + pad * 0.75;

  let endY: f32 = y0;
  if (gScreen == 0) endY = drawOverview(cx, y0, contentW);
  else if (gScreen == 1) endY = drawButtons(cx, y0, contentW);
  else if (gScreen == 2) endY = drawForms(cx, y0, contentW);
  else if (gScreen == 3) endY = drawTables(cx, y0, contentW);
  else if (gScreen == 4) endY = drawLists(cx, y0, contentW);
  else if (gScreen == 5) endY = drawFeedback(cx, y0, contentW);
  else if (gScreen == 6) endY = drawOverlays(cx, y0, contentW);

  // footer
  endY = contentFooter(cx, endY + px(28), contentW);

  endScroll();
  gContentH[gScreen] = endY - y0 + pad * 0.75 + pad;

  // screen-switch fade (80ms): white veil over the content area
  let fAge = timeMs - gFadeStart;
  if (fAge < 90.0) {
    let a: f32 = 1.0 - <f32>fAge / 80.0;
    if (a < 0) a = 0;
    fillRect(areaX, areaY, areaW, areaH, T.withAlpha(0x00FFFFFF, <u32>(a * 255.0)));
    keepAnimating(); markDirty();
  }

  // ── overlays (paint last, on top) ──
  drawModals(W, H);
  selectOverlay();
  menuOverlay();
  drawToasts(W, H);
}
