import { CLIENT_ALWAYS, CLIENT_OPTIONAL, migrateClientModules } from './shared/product/roles.js';
import { applyClientModuleCommands, moduleCommandRevisions } from './shared/product/clientModules.js';
import { startPrivately } from './clientGuide.js';

export const coreRooms = CLIENT_ALWAYS;
export const personalRooms = Object.freeze(['prameny', 'denik', 'zapisnik']);
export const setupRooms = Object.freeze([...coreRooms, ...personalRooms]);
const byAgreement = CLIENT_OPTIONAL.filter(key => !personalRooms.includes(key));

// A page in an old, self-selected menu is not evidence of a coach assignment.
// The account's receipt keeps a delivered page usable between requests/offline.
export function availableModules(collection) {
  const receipts = moduleCommandRevisions(collection.moduleCommandRevisions);
  return migrateClientModules(collection.modules)?.filter(key => personalRooms.includes(key) || receipts[key]) ?? null;
}

// /api/modules returns the complete latest decisions, including applied ones.
// Preserve a newer sync, placement and all room data when access changes.
export function receivePageCommands(collection, commands, baseline) {
  if (!Array.isArray(collection.modules) || !Array.isArray(commands)) return collection;
  const current = moduleCommandRevisions(collection.moduleCommandRevisions);
  const managed = new Map();
  for (const command of commands) {
    const { module, enabled, revision } = command || {};
    if (!byAgreement.includes(module)) continue;
    if (managed.has(module) || typeof enabled !== 'boolean' || !revision ||
        moduleCommandRevisions({ [module]: revision })[module] !== revision) return collection;
    managed.set(module, command);
  }
  let next = applyClientModuleCommands(collection, commands, baseline);
  for (const key of byAgreement) {
    if (baseline && baseline[key] !== current[key]) continue;
    const grant = managed.get(key);
    const active = next.modules.includes(key);
    if (grant?.enabled && !active) next = { ...next, modules: [...next.modules, key] };
    if (!grant?.enabled && active) next = { ...next, modules: next.modules.filter(k => k !== key) };
    if (grant && next.moduleCommandRevisions?.[key] !== grant.revision) {
      next = { ...next, moduleCommandRevisions: { ...next.moduleCommandRevisions, [key]: grant.revision } };
    }
  }
  return next;
}

export function newTrainingProfile(c) {
  return !Array.isArray(c.modules) && !c.share && !c.tv2?.sessions?.length && !Object.keys(c.tv2?.sched || {}).length;
}

// Keep the latest account choices until the person actually changes a row.
export function setupPages(rooms, changes, preferred) {
  const visible = setupRooms.filter(key => changes[key] ?? rooms.includes(key));
  const keepAssigned = byAgreement.includes(preferred) && rooms.includes(preferred);
  return { visible, home: keepAssigned || visible.includes(preferred) ? preferred : visible[0] || '' };
}

export function changePage(rooms, changes, key, show) {
  const next = { ...changes };
  if (rooms.includes(key) === show) delete next[key];
  else next[key] = show;
  return next;
}

export function applySetup(collection, { changes, home, shareTraining }) {
  const base = startPrivately(collection);
  const ui = { ...base.uiCfg, ...base.ui };
  const nav = ui.navigation || {};
  const rooms = { ...nav.rooms };
  const modules = new Set(base.modules);
  for (const key of setupRooms) {
    if (changes[key] === true) {
      if (CLIENT_OPTIONAL.includes(key)) modules.add(key);
      rooms[key] = { ...rooms[key], sidebar: true, hidden: false };
    } else if (changes[key] === false) {
      // Navigation only. Keep the module, its data and the client's dock choices.
      rooms[key] = { ...rooms[key], hidden: true };
    }
  }
  const preserveHome = byAgreement.includes(home) && ui.home === home && availableModules(collection)?.includes(home);
  if ((!setupRooms.includes(home) && !preserveHome) || rooms[home]?.hidden === true ||
      (CLIENT_OPTIONAL.includes(home) && !modules.has(home))) return collection;
  const share = newTrainingProfile(collection) && shareTraining === true ? { ...base.share, training: true } : base.share;
  return { ...base, share, modules: [...modules], ui: { ...ui, home, navigation: { ...nav, rooms } } };
}
