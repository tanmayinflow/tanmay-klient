import { fmtPlanned, fmtDistance } from './training/measurements.js';
import { SET_TYPE_LABEL } from './training/types.js';

// The coach can vary the targets and rest in every set, including warm-ups.
// Only condense the whole sequence when each set has the same instructions.
export function clientBlockSummary(block, cs = true) {
  const sets = block.sets || [];
  if (!sets.length) return cs ? 'Bez předepsaných sérií' : 'No sets prescribed';
  const rest = set => set.restSec ?? block.restSec;
  const pause = seconds => seconds == null ? '' : (cs ? 'pauza ' : 'rest ') + seconds + ' s';
  const sameRest = sets.every(set => rest(set) === rest(sets[0]));
  const values = sets.map(set => {
    const p = set.planned || {};
    const type = block.measurementType;
    const target = fmtPlanned(type, p, cs).replace(/^× /, '').replace(/^(\d+(?:–\d+)?)×?$/, cs ? '$1 opak.' : '$1 reps');
    const parts = [
      set.type !== 'work' && SET_TYPE_LABEL[set.type]?.[cs ? 0 : 1],
      set.side === 'L' ? (cs ? 'levá' : 'left') : set.side === 'R' ? (cs ? 'pravá' : 'right') : '',
      target || (cs ? 'dle potřeby' : 'as needed'),
    ];
    if (type === 'ROUNDS' && p.targetDurationSec != null && p.targetRounds != null)
      parts.push(fmtPlanned(type, { targetRounds: p.targetRounds }, cs));
    if (type === 'WEIGHT_DURATION' && p.targetDurationSec != null && p.targetDistanceM != null)
      parts.push(fmtDistance(p.targetDistanceM, cs));
    if (p.targetRir != null) parts.push('RIR ' + p.targetRir);
    if (!sameRest) parts.push(pause(rest(set)));
    return parts.filter(Boolean).join(' · ');
  });
  const n = sets.length;
  const word = cs ? (n < 5 ? 'série' : 'sérií') : (n === 1 ? 'set' : 'sets');
  return [n + ' ' + word, values.every(v => v === values[0]) ? values[0] : values.join(' / '),
    sameRest && pause(rest(sets[0]))].filter(Boolean).join(' · ');
}
