import { CLIENT_ROOMS } from './shared/product/navigation.js';
import { CLIENT_OPTIONAL } from './shared/product/roles.js';
import { startPrivately } from './clientGuide.js';

export const setupRooms = CLIENT_ROOMS.filter(key => key !== 'kos');

// Keep the latest account choices until the person actually changes a row.
export function setupPages(rooms, changes, preferred) {
  const visible = setupRooms.filter(key => changes[key] ?? rooms.includes(key));
  return { visible, home: visible.includes(preferred) ? preferred : visible[0] || '' };
}

export function changePage(rooms, changes, key, show) {
  const next = { ...changes };
  if (rooms.includes(key) === show) delete next[key];
  else next[key] = show;
  return next;
}

export function applySetup(collection, { changes, home }) {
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
  if (!setupRooms.includes(home) || rooms[home]?.hidden === true ||
      (CLIENT_OPTIONAL.includes(home) && !modules.has(home))) return collection;
  return { ...base, modules: [...modules], ui: { ...ui, home, navigation: { ...nav, rooms } } };
}
