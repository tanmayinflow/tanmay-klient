import * as clientTrainingSeeds from "../../src/training/clientTrainingSeeds.js";
import { LIBRARY_PARITY_ADDITIONS, LIBRARY_PARITY_META } from '../../src/training/catalogParityData.js';
import {landingEquipmentDecision,landingSelectionAllowed,landingPolicyFor} from '../../src/training/catalogLandingAudit.js';
import {LANDING_AUDIT_CONTEXT} from '../../src/data/landingAuditContext.js';
import {complexTaskEquipmentDecision,complexTaskSelectionAllowed,complexTaskPolicyFor} from '../../src/training/catalogComplexTaskAudit.js';
import {COMPLEX_TASK_AUDIT_CONTEXT} from '../../src/data/complexTaskAuditContext.js';
import {throwEquipmentDecision,throwSelectionAllowed,throwPolicyFor} from '../../src/training/catalogThrowAudit.js';
import {THROW_AUDIT_CONTEXT} from '../../src/data/throwAuditContext.js';
import {breathingEquipmentDecision,breathingSelectionAllowed,breathingPolicyFor} from '../../src/training/catalogBreathingAudit.js';
import {BREATHING_AUDIT_CONTEXT} from '../../src/data/breathingAuditContext.js';
import {positionHoldEquipmentDecision,positionHoldViewPolicyFor,positionHoldDeliveredViewPolicy,positionHoldPolicyFor} from '../../src/training/catalogPositionHoldAudit.js';
import {POSITION_HOLD_AUDIT_CONTEXT} from '../../src/data/positionHoldAuditContext.js';
import {createAccessoryFocus,hasElbowHandAccessoryFocus} from '../../src/training/elbowHandAccessoryFocus.js';
import {elbowHandEquipmentDecision,elbowHandViewPolicyFor,elbowHandPolicyFor} from '../../src/training/catalogElbowHandAudit.js';
import {ELBOW_HAND_AUDIT_CONTEXT} from '../../src/data/elbowHandAuditContext.js';
import {shoulderEquipmentDecision} from '../../src/training/catalogShoulderAudit.js';
import {SHOULDER_AUDIT_CONTEXT} from '../../src/data/shoulderAuditContext.js';
import {hipEquipmentDecision} from '../../src/training/catalogHipAudit.js';
import {HIP_AUDIT_CONTEXT} from '../../src/data/hipAuditContext.js';
import {lowerLegEquipmentDecision} from '../../src/training/catalogLowerLegAudit.js';
import {LOWER_LEG_AUDIT_CONTEXT} from '../../src/data/lowerLegAuditContext.js';
// Read the shipped exercise data directly. Taxonomy and resolver declarations
// still live in App.tsx and are evaluated below for the same audit.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { locomotionEquipmentDecision } from "../../src/training/catalogLocomotionAuditPolicy.js";
import { LOCOMOTION_AUDIT_CONTEXT } from "../../src/data/locomotionAuditContext.js";
import { BALANCE_AUDIT_CONTEXT } from "../../src/data/balanceAuditContext.js";
import { MOVEMENT_AUDIT_CONTEXT } from "../../src/data/movementAuditContext.js";
import { TRUNK_AUDIT_CONTEXT } from "../../src/data/trunkAuditContext.js";
import { seedCompleteExerciseLibrary } from "../../src/training/catalogParity.js";
// Rozšíření V2 je skutečný modul, takže se importuje, ne vyřezává ze zdroje.
import { TRAINING_V2_META, extensionFor } from "../../src/training/catalogV2.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const DATA_CTX = vm.createContext(Object.create(null));
export const APP_PATH = resolve(HERE, "../../src/App.tsx");

export const SEED_NAMES = [
  "TEX_SEED", "TEX_SEED_2", "TEX_SEED_3", "TEX_SEED_4", "TEX_SEED_4B",
  "TEX_SEED_5", "TEX_SEED_5B", "TEX_SEED_6", "TEX_SEED_7", "TEX_SEED_8",
  "TEX_SEED_8B", "TEX_SEED_8C", "TEX_SEED_9", "TEX_SEED_SM", "TEX_SEED_CM",
  "TEX_SEED_VI",
];

// Osmnáct — respektive tady šestnáct — původních polí je původní seznam a jeho
// pořadí. Rozšíření je vždy poslední a nikdy se mezi ně nevkládá.
export const EXTENSION_NAME = "TEX_SEED_V2";
export const ORIGINAL_COUNT = 271;

function readSource() {
  return readFileSync(APP_PATH, "utf8");
}

// Pull `const NAME = <literal>;` out of the source by matching brackets, then evaluate
// it. Only array and object literals are ever asked for, so the sandbox is empty.
// A scanner that understands what it is walking past: strings, template literals,
// line comments and block comments. Without the comment cases an apostrophe inside
// a prose comment opens a string that never closes, and the slice runs to the end
// of the file — which is exactly how this was first written, and it was wrong.
function scan(src, from, onChar) {
  let i = from, inStr = null, esc = false, line = false, block = false;
  for (; i < src.length; i++) {
    const c = src[i], d = src[i + 1];
    if (line) { if (c === "\n") line = false; continue; }
    if (block) { if (c === "*" && d === "/") { block = false; i += 1; } continue; }
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === inStr) inStr = null;
      continue;
    }
    if (c === "/" && d === "/") { line = true; i += 1; continue; }
    if (c === "/" && d === "*") { block = true; i += 1; continue; }
    if (c === '"' || c === "'" || c === "`") { inStr = c; continue; }
    const stop = onChar(c, i);
    if (stop) return i;
  }
  return -1;
}

function extract(src, name, optional) {
  const re = new RegExp("^const " + name + "\\s*(?::[^=\\n]+)?=\\s*", "m");
  const m = re.exec(src);
  if (!m) {
    if (optional) return null;
    throw new Error(`exercise-library: ${name} not found in ${APP_PATH}`);
  }
  const start = m.index + m[0].length;
  const open = src[start];
  const close = open === "[" ? "]" : open === "{" ? "}" : null;
  if (!close) throw new Error(`exercise-library: ${name} is not an array or object literal`);
  let depth = 0;
  const end = scan(src, start, (c) => {
    if (c === open) { depth += 1; return false; }
    if (c === close) { depth -= 1; return depth === 0; }
    return false;
  });
  if (end < 0) throw new Error(`exercise-library: unbalanced literal for ${name}`);
  // ONE context for every literal in the file. Two contexts mean two Object
  // prototypes, and then two objects with identical contents are not deepStrictEqual
  // — which is a property of the reader, not of the library.
  return vm.runInContext("(" + src.slice(start, end + 1) + ")", DATA_CTX, { timeout: 5000 });
}

let cache = null;

export function loadLibrary() {
  if (cache) return cache;
  const src = readSource();
  const seeds = { ...clientTrainingSeeds };
  for (const name of SEED_NAMES) {
    if (!Object.hasOwn(seeds, name)) seeds[name] = extract(src, name);
  }

  const all = [];
  for (const name of SEED_NAMES) for (const ex of seeds[name]) all.push({ ...ex, seed: name });
  const ext = extensionFor(all.map((x) => x.id));
  seeds[EXTENSION_NAME] = ext;
  for (const ex of ext) all.push({ ...ex, seed: EXTENSION_NAME });

  seeds.TEX_SEED_PARITY = LIBRARY_PARITY_ADDITIONS.client;
  for (const ex of seeds.TEX_SEED_PARITY) all.push({ ...ex });

  const taxonomy = {
    patterns: extract(src, "T_PATTERNS"),
    equipment: extract(src, "T_EQUIP"),
    muscles: extract(src, "T_MUSCLES"),
    joints: extract(src, "T_JOINTS"),
    limiters: extract(src, "T_LIMITERS"),
  };
  // Present from the audited schema onwards; optional so this loader can also read
  // a pre-audit checkout and report the baseline.
  // Auditní literál si drží své jméno; rozšíření se slučuje nahoře, přesně jako
  // v aplikaci — a bez provenience, která na klientskou stranu nepatří.
  const metaBase = extract(src, "TEX_META_BASE", true) || extract(src, "TEX_META", true);
  const metaV2 = Object.fromEntries(Object.entries(TRAINING_V2_META).map(([id, m]) => {
    const out = {};
    for (const k of Object.keys(m)) { if (k !== "src" && k !== "ev") out[k] = m[k]; }
    return [id, out];
  }));
  const meta = metaBase ? { ...metaBase, ...metaV2, ...LIBRARY_PARITY_META } : null;
  const tiers = extract(src, "TEX_TIERS", true);
  const statuses = extract(src, "TEX_STATUSES", true);
  const goalRoles = extract(src, "TEX_GOAL_ROLES", true);
  const sessionBlocks = extract(src, "TEX_SESSION_BLOCKS", true);
  const genRules = extract(src, "TEX_GEN_RULES", true);
  const precautions = extract(src, "TEX_PRECAUTIONS", true);

  cache = { src, seeds, all, byId: Object.fromEntries(all.map((x) => [x.id, x])), taxonomy,
    meta, tiers, statuses, goalRoles, sessionBlocks, genRules, precautions };
  return cache;
}

// ---- the engine, in a sandbox ------------------------------------------------
// The generator is a pure function of the library plus a request, and the only way
// to test what it will actually hand somebody is to run it. So: pull the exact
// top-level declarations it depends on out of App.tsx, in source order, and
// evaluate them together. No React, no DOM, no mock of the thing under test.
const ENGINE_DECLS = [
  "uid",
  "T_PATTERNS", "T_PAT", "T_LEVELS", "T_DEMANDS", "T_DEMAND", "TP_CEIL", "T_POPS", "T_POP",
  "T_EQUIP", "T_EQ", "tCatOf", "tRecOf",
  "T_JOINTS", "T_J0", "T_STRAIGHTARM", "tJOf", "tJMax", "tJointsOf",
  "tSOf", "tCOf", "tLvlOf",
  "T_LIMITERS", "T_LIMITER", "T_LIMITER_OVERRIDE", "tLimiterOf", "tRateLimitWeeks",
  "T_MUSCLES", "T_MUS",
  "TEX_TIERS", "TEX_STATUSES", "TEX_GOAL_ROLES", "TEX_SESSION_BLOCKS", "TEX_GEN_RULES",
  "TEX_GEN_GENERIC", "TEX_PRECAUTIONS", "TEX_TIER_LABEL",
  "TEX_TIERS_DEFAULT", "TEX_TIERS_ADVANCED", "tExOnDefaultShelf", "tExOnShelf",
  "TEX_ARCHIVED_NOTE", "TEX_ARCHIVED_ALT", "TEX_ALIAS_GROUP_LABEL",
  "TEX_META_BASE",
  "tMetaOf", "tExCustomReady", "tPick", "tTierOf", "tStatusOf", "tGenRuleOf",
  "tRoleOf", "tBlockOf", "tPrepJointsOf", "tSkillClassOf", "tIsSkill", "tIsCoordSkill",
  "tArmModeOf", "tTendonOf", "tIsStraightArm", "tTissueRecOf", "tSkillFreqOf",
  "tAliasOf", "tCanonIdOf", "tAliasGroupOf", "tFamilyOf", "tCtxOf",
  "tRequiresCoach", "tPrecautionsOf", "tHasPrecaution",
  "tIsCatalog", "tIsArchived", "tIsProgramOnly", "tGenericEligible", "tTargetEligible",
  "tExNameCz", "tExNameEn", "tExSearchText",
  "TP_GOALS", "tpMergeGoals", "TP_GOAL",
  "TP_INJURIES", "TP_INJURY", "tpVerdict", "tpEase", "TP_VOL", "TP_SPLITS", "TP_KIND_PATS",
  "tpReviewedAllows", "tpAccessoryFocus", "tpRank", "tpPick", "tpChainRung", "tpWhyLost", "tpMinutes", "tpGenerate",
];

// `const NAME = …;` or `function NAME(…) {…}`, matched by brackets so a nested
// literal or a template string cannot end the slice early.
function sliceDecl(src, name) {
  const balanced = (from, open, close) => {
    let depth = 0;
    const end = scan(src, from, (c) => {
      if (c === open) { depth += 1; return false; }
      if (c === close) { depth -= 1; return depth === 0; }
      return false;
    });
    if (end < 0) throw new Error("exercise-library: unbalanced " + open + " in " + name);
    return end;
  };
  let m = new RegExp("^(const|let) " + name + "\\s*(?::[^=\\n]+)?=\\s*", "m").exec(src);
  if (m) {
    let depth = 0;
    const end = scan(src, m.index + m[0].length, (c) => {
      if (c === "(" || c === "[" || c === "{") { depth += 1; return false; }
      if (c === ")" || c === "]" || c === "}") { depth -= 1; return false; }
      return c === ";" && depth === 0;
    });
    if (end < 0) throw new Error("exercise-library: no end of declaration " + name);
    return src.slice(m.index, end + 1);
  }
  m = new RegExp("^function " + name + "\\s*\\(", "m").exec(src);
  if (!m) throw new Error("exercise-library: engine declaration not found: " + name);
  const parEnd = balanced(m.index + m[0].length - 1, "(", ")");
  const bodyStart = src.indexOf("{", parEnd);
  return src.slice(m.index, balanced(bodyStart, "{", "}") + 1);
}

let engine = null;

export function loadEngine() {
  if (engine) return engine;
  const { src } = loadLibrary();
  const parts = ENGINE_DECLS.map((n) => sliceDecl(src, n));
  // `tvar` je český tvar slova podle počtu; generátor ho bere ze sdíleného jazyka.
  const sandbox = { tvar: (n, a, b, c) => (n === 1 ? a : n >= 2 && n <= 4 ? b : c), createAccessoryFocus,hasElbowHandAccessoryFocus,console, TextEncoder, JSON, Math, Date, Object, Array, Number, String, Set, Map,
    LANDING_AUDIT_CONTEXT, COMPLEX_TASK_AUDIT_CONTEXT, THROW_AUDIT_CONTEXT, BREATHING_AUDIT_CONTEXT, POSITION_HOLD_AUDIT_CONTEXT, ELBOW_HAND_AUDIT_CONTEXT, SHOULDER_AUDIT_CONTEXT, HIP_AUDIT_CONTEXT, LOWER_LEG_AUDIT_CONTEXT, LOCOMOTION_AUDIT_CONTEXT, TV: { LIBRARY_PARITY_META, landingEquipmentDecision,landingSelectionAllowed,landingPolicyFor, complexTaskEquipmentDecision, complexTaskSelectionAllowed, complexTaskPolicyFor, throwEquipmentDecision, throwSelectionAllowed, throwPolicyFor, breathingEquipmentDecision, breathingSelectionAllowed, breathingPolicyFor, positionHoldEquipmentDecision, positionHoldViewPolicyFor, positionHoldDeliveredViewPolicy, positionHoldPolicyFor, elbowHandEquipmentDecision, elbowHandViewPolicyFor, elbowHandPolicyFor, shoulderEquipmentDecision, hipEquipmentDecision, lowerLegEquipmentDecision, locomotionEquipmentDecision, TRAINING_V2_META, extensionFor } };
  vm.createContext(sandbox);
  // `const` at the top level of a script is lexically scoped, not a property of the
  // context — so the script hands the names out itself on the last line.
  // TEX_META je v aplikaci sloučení, takže je sloučením i tady — deklarované
  // za vyřezanými literály a před vším, co ho čte.
  const merged = "const TEX_META = { ...TEX_META_BASE, ...Object.fromEntries(Object.entries(TV.TRAINING_V2_META).map(function (e) { var m = e[1], out = {}; Object.keys(m).forEach(function (k) { if (k !== 'src' && k !== 'ev') out[k] = m[k]; }); return [e[0], out]; })), ...TV.LIBRARY_PARITY_META };";
  const expose = "globalThis.__engine = { " + ENGINE_DECLS.join(", ") + ", TEX_META };";
  const idx = ENGINE_DECLS.indexOf("TEX_META_BASE");
  const body = parts.slice(0, idx + 1).join("\n") + "\n" + merged + "\n" + parts.slice(idx + 1).join("\n");
  vm.runInContext(body + "\n" + expose + "\n", sandbox, { timeout: 20000 });
  engine = sandbox.__engine;
  return engine;
}

// ---- the library as the app completes it --------------------------------------
// `loadLibrary()` is the seed level plus the parity additions. On first open the
// app hands the seed level to `seedCompleteExerciseLibrary`, which runs every
// content audit over it and adds the foundation cards. Those cards live in the
// audit modules, not in any seed array, so no general check here ever saw them.
//
// Nothing is copied: the pipeline is the app's own function, and the role, the
// seed rows and the options are read out of the app's own calls. A context the
// app adds and this reader does not know stops the check instead of being skipped.
function completionCalls(src) {
  const calls = [];
  const re = /seedCompleteExerciseLibrary\(/g;
  let m;
  while ((m = re.exec(src))) {
    const args = [];
    let depth = 0, start = m.index + m[0].length;
    const end = scan(src, start, (c, i) => {
      if (c === "(" || c === "[" || c === "{") { depth += 1; return false; }
      if (c === ")" || c === "]" || c === "}") { if (depth === 0) return true; depth -= 1; return false; }
      if (c === "," && depth === 0) { args.push(src.slice(start, i).trim()); start = i + 1; }
      return false;
    });
    if (end < 0) throw new Error("exercise-library: unbalanced seedCompleteExerciseLibrary call");
    args.push(src.slice(start, end).trim());
    calls.push(args);
  }
  return calls;
}

let complete = null;
export function loadCompleteLibrary() {
  if (complete) return complete;
  const lib = loadLibrary();
  const { TEX_META } = loadEngine();
  const calls = completionCalls(lib.src);
  // The first argument is the person's own collection and differs by call site.
  const shapes = new Set(calls.map((a) => JSON.stringify([a[0], a[2], String(a[3]).replace(/\s+/g, "")])));
  if (!calls.length || shapes.size !== 1) throw new Error("exercise-library: the app completes its library in " + shapes.size + " different ways");
  const [roleText, , rowsText, optionsText] = calls[0];
  const role = roleText.replace(/^['"]|['"]$/g, "");
  if (rowsText !== EXTENSION_NAME) throw new Error("exercise-library: unexpected seed rows in the app's call: " + rowsText);
  const sandbox = vm.createContext({ TRUNK_AUDIT_CONTEXT, MOVEMENT_AUDIT_CONTEXT, BALANCE_AUDIT_CONTEXT,
    LOCOMOTION_AUDIT_CONTEXT, LOWER_LEG_AUDIT_CONTEXT, HIP_AUDIT_CONTEXT, SHOULDER_AUDIT_CONTEXT,
    ELBOW_HAND_AUDIT_CONTEXT, LANDING_AUDIT_CONTEXT, COMPLEX_TASK_AUDIT_CONTEXT, THROW_AUDIT_CONTEXT,
    BREATHING_AUDIT_CONTEXT, POSITION_HOLD_AUDIT_CONTEXT, TEX_META });
  const options = vm.runInContext("(" + optionsText + ")", sandbox, { timeout: 5000 });
  // Seed level only, without the reader's `seed` label: the parity additions are
  // the pipeline's to add. Deep copies, so nothing an audit does to a row can
  // reach the cached library other tests read.
  const seedLevel = lib.all.filter((x) => x.seed).map(({ seed: _seed, ...row }) => structuredClone(row));
  const done = seedCompleteExerciseLibrary(role, { tEx: seedLevel }, lib.seeds[EXTENSION_NAME], options);
  const seedOf = new Map(lib.all.map((x) => [x.id, x.seed || "TEX_SEED_PARITY"]));
  const rows = done.tEx.map((row) => ({ ...row, seed: seedOf.get(row.id) || "FIRST_OPEN" }));
  complete = { role, rows, byId: Object.fromEntries(rows.map((x) => [x.id, x])),
    added: rows.filter((x) => !seedOf.has(x.id)) };
  return complete;
}

export function seedOrder() {
  const { seeds } = loadLibrary();
  const ids = [];
  for (const name of SEED_NAMES) for (const ex of seeds[name]) ids.push(ex.id);
  return ids;
}

export function fullOrder() {
  const { all } = loadLibrary();
  return all.map((x) => x.id);
}
