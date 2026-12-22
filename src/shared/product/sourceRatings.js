import { catalogueView, sites, siteKeys } from './sourceCatalogues.js';

export const ratingSites = Object.keys(sites);
export const sortSite = sort => ratingSites.find(key => sort === key || sort === key + 'Asc');
export const ratingText = (key, value, locale) => value == null ? '—' :
  value.toLocaleString(locale, { maximumFractionDigits: 2 }) + (key === 'csfd' ? ' %' : '/' + sites[key].scale);

// Share the detail view's identity checks, manual values and Cinemeta fallback.
// Compute once per candidate, never during comparison and never fetch here.
export function sourceRatings(entries, sort, filter) {
  const order = sortSite(sort);
  const values = new Map();
  if (order || filter) {
    for (const e of entries) {
      if (!e.externalMeta || !siteKeys(e.type).length) continue;
      values.set(e, catalogueView(e));
    }
  }
  const get = (e, key) => values.get(e)?.[key]?.rating ?? null;
  const matches = e => {
    if (!filter) return true;
    const value = get(e, filter.site);
    return value !== null && value >= filter.min;
  };
  const compare = order ? (a, b) => {
    const x = get(a, order), y = get(b, order);
    if (x == null || y == null) return Number(x == null) - Number(y == null);
    return sort === order ? y - x : x - y;
  } : null;
  const label = (e, locale) => {
    const keys = [order, filter?.site].filter((key, index, list) =>
      key && list.indexOf(key) === index && siteKeys(e.type).includes(key));
    return keys.map(key => sites[key].name + ' ' + ratingText(key, get(e, key), locale)).join(' · ');
  };
  return { matches, compare, label };
}
