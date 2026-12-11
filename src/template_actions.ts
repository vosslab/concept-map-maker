// template_actions.ts - fresh document copies for the template launchers.

import type { TemplateEntry } from "./templates";
import type { CmapDocument } from "./types";
import { parse_document, serialize_document } from "./document_codec";

export function clone_template(entry: TemplateEntry): CmapDocument {
  // Downstream edits can mutate the loaded document.
  return parse_document(serialize_document(entry.doc));
}
