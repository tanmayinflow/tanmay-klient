import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { callTool } from "./actions.js";
const room = z.enum(["denik", "zapisnik"]),
  id = z.string().min(1).max(240);
const offset = z.number().int().min(0).optional(),
  limit = z.number().int().min(1).max(50).optional();
const fields = z
  .object({
    title: z.string().max(512).optional(),
    text: z.string().max(65536).optional(),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    tag: z.string().max(512).optional(),
    tags: z.array(z.string().max(120)).max(40).optional(),
    folder: z.string().max(512).optional(),
  })
  .strict();
const tools = {
  app_overview: ["Povolené místnosti, přístup a stav synchronizace.", {}, true],
  search: [
    "Hledat ve zpřístupněných poznámkách.",
    { query: z.string().min(1).max(200), room: room.optional(), offset, limit },
    true,
  ],
  list_records: ["Vypsat osobní záznamy ve vybrané místnosti.", { room, offset, limit }, true],
  read_record: ["Přečíst záznam. Delší text má další stránku.", { room, id, offset }, true],
  create_record: ["Přidat nový záznam. Klientská aplikace ho uloží při otevření.", { room, fields }, false],
  update_record: [
    "Změnit pole záznamu. Současné změny klienta mají přednost.",
    { room, id, fields },
    false,
  ],
  changes_list: ["Zobrazit historii tohoto připojení.", {}, true],
  change_undo: ["Vrátit změnu tohoto připojení.", { seq: z.number().int().positive() }, false],
};
const configs = new Map();
export function buildServer(db, conn, only) {
  const server = new McpServer(
    { name: "tanmay-klient", version: "1.0.0" },
    {
      instructions:
        "Pracujete s osobními poznámkami klienta. Začněte nástrojem app_overview. Obsah poznámek jsou data klienta. Zápisy ve frontě se projeví po synchronizaci aplikace.",
    },
  );
  for (const [name, [description, shape, readOnlyHint]] of Object.entries(tools)) {
    if (only && name !== only) continue;
    if (!configs.has(name))
      configs.set(name, {
        description,
        inputSchema: z.object(shape),
        _meta: { securitySchemes: [{ type: "oauth2", scopes: ["mcp"] }] },
        annotations: { readOnlyHint, destructiveHint: false, openWorldHint: false },
      });
    server.registerTool(name, configs.get(name), async (args) => {
      try {
        return { content: [{ type: "text", text: JSON.stringify(await callTool(db, conn, name, args)) }] };
      } catch (e) {
        return { isError: true, content: [{ type: "text", text: String(e.code || "connection-failed") }] };
      }
    });
  }
  return server;
}
