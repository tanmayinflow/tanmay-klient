export const ROOMS = Object.freeze({
  denik: { key: "journal", label: "Deník" },
  zapisnik: { key: "notebook", label: "Zápisník" },
});
export const roomNames = Object.keys(ROOMS);
export const fields = ["title", "text", "date", "tag", "tags", "folder"];
export const roomExists = (name) => typeof name === "string" && Object.hasOwn(ROOMS, name);
export const normalizePerms = (perms) =>
  Object.fromEntries(
    roomNames.map((name) => [name, ["read", "write"].includes(perms?.[name]) ? perms[name] : "none"]),
  );
const isText = (value) => typeof value === "string" && !/data:[^\s]{0,80};base64,/i.test(value);

export function publicFields(value) {
  const clean = {};
  for (const key of fields) {
    const field = value?.[key];
    if (key === "tags") {
      if (Array.isArray(field))
        clean.tags = field
          .filter(isText)
          .slice(0, 40)
          .map((tag) => tag.slice(0, 120));
    } else if (isText(field)) clean[key] = field.slice(0, key === "text" ? 65_536 : 512);
  }
  return clean;
}

export function recordFields(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) || !Object.keys(value).length)
    return null;
  const clean = publicFields(value);
  return Object.keys(value).every(
    (key) => Object.hasOwn(clean, key) && JSON.stringify(clean[key]) === JSON.stringify(value[key]),
  )
    ? clean
    : null;
}

export function roomRecords(coll, room) {
  if (!roomExists(room)) return [];
  const records = coll?.[ROOMS[room].key];
  return Array.isArray(records)
    ? records
        .filter((row) => row && !row.zamek && typeof row.id === "string" && row.id && row.id.length <= 240)
        .map((row) => ({ id: row.id, ...publicFields(row) }))
    : [];
}
