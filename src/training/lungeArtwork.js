import {LUNGE_ART} from './lungeArt.js';
import {LUNGE_FOUNDATIONS, LUNGE_GUARDS} from './catalogLungeAuditData.js';

// Keep the exact approved bilingual pair here so the artwork resolver does not
// pull the lazy plain-copy catalogue into the application entry point.
const split = LUNGE_FOUNDATIONS.find(row => row.id === 'an_splitsquat');
const plainSplit = {
  ...LUNGE_GUARDS.an_splitsquat,
  pos: ['Jedna noha vpředu, druhá vzadu na špičce. Chodidla na šířku boků.',
    'One foot forward, the other back on its toes. Feet hip-width apart.'],
  exe: ['Pokrč obě kolena a spusť pánev rovně dolů. Přes přední chodidlo nahoru. Celá série, pak vystřídej.',
    'Bend both knees and drop the hips straight down. Push up through the front foot. Full set, then switch.'],
};
const matches = (row, profile) => Object.entries(profile).every(([key, value]) =>
  JSON.stringify(row[key]) === JSON.stringify(value));

function isUnloadedSplit(row) {
  // Legacy Main rows can omit metadata. Explicit overrides must still agree.
  const requirements = row.taxonomy?.equipmentRequirements;
  return (!row.source || matches(row.source, split.source))
    && (!row.displayCz || row.displayCz === split.cz)
    && (!row.displayEn || row.displayEn === split.en)
    && (row.loadMode == null || row.loadMode === 'none')
    && (requirements == null || (Array.isArray(requirements) && !requirements.length))
    && ['variantKey', 'load', 'measurementType', 'pat', 'mode'].every(key =>
      row[key] == null || row[key] === split[key]);
}

// Use the unloaded drawing only for the reviewed unloaded identity. A custom
// loaded variation retains the historical drawing through the normal fallback.
export function lungeArtworkFor(row) {
  if (!row || row.custom || !Object.hasOwn(LUNGE_ART, row.id)) return null;
  const guard = LUNGE_GUARDS[row.id];
  if (!guard) return null;
  const isSplit = row.id === 'an_splitsquat';
  if (isSplit && !isUnloadedSplit(row)) return null;
  // Delivered cards use the longer field names. Check the entire pair,
  // preserve variant metadata and reject mixed or incomplete representations.
  if (isSplit && (Object.hasOwn(row, 'startPosition') || Object.hasOwn(row, 'execution'))) {
    if (row.measurementType !== split.measurementType || row.pat !== split.pat ||
        Object.hasOwn(row, 'pos') || Object.hasOwn(row, 'exe')) return null;
    const delivered = {...row, pos: row.startPosition, exe: row.execution};
    return matches(delivered, guard) || matches(delivered, plainSplit) ? LUNGE_ART[row.id] : null;
  }
  return matches(row, guard) || (isSplit && matches(row, plainSplit)) ? LUNGE_ART[row.id] : null;
}
