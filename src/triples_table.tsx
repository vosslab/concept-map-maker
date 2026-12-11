// triples_table.tsx - spreadsheet-like table for entering concept-map triples.
// Renders a header row ("This concept | verb phrase | points to this concept"),
// a TripleRow for each triple in the document, a live concept count, and an
// "Add row" button.
//
// Paste behavior: onPaste on the rows container intercepts when clipboard text
// contains a newline or tab (multi-cell paste). Rows of 3 columns are mapped to
// triples (from, verb, to). A first row that looks like a header (any cell
// matches known header tokens) is skipped. Single-cell paste passes through natively.

import { For, createSignal, createMemo, createEffect, onSettled, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { AppState } from "./app_state";
import { TripleRow } from "./triple_row";
import { parse_table_text } from "./csv_codec";
import { measure_widest, resolve_cell_font } from "./measure_text";

//============================================
// Commit-time column autosize constants
//============================================

// Horizontal chrome added to the measured text width: .triple-cell uses
// padding 6px each side (12px) plus a 1px border each side (2px). A small
// buffer (8px) keeps the caret and a trailing space comfortable so committed
// text never visually clips at the column's right edge.
const CELL_CHROME_PX = 22;

//============================================
// Header detection tokens (lowercase)
//============================================

// Tokens that indicate a header row in the from, verb, or to columns.
const HEADER_TOKENS = new Set([
  "from",
  "this concept",
  "concept",
  "source",
  "verb",
  "verb phrase",
  "relation",
  "label",
  "predicate",
  "to",
  "points to this concept",
  "points to",
  "target",
  "destination",
]);

// Returns true when the row looks like a header row.
// Heuristic: at least one cell (trimmed, lowercased) matches a known token.
function looks_like_header(row: string[]): boolean {
  for (const cell of row) {
    if (HEADER_TOKENS.has(cell.trim().toLowerCase())) {
      return true;
    }
  }
  return false;
}

//============================================
// TriplesTableProps
//============================================

export interface TriplesTableProps {
  state: AppState;
}

//============================================
// TriplesTable
//============================================

export function TriplesTable(props: TriplesTableProps): JSX.Element {
  const [focused_row_id, set_focused_row_id] = createSignal<string | null>(null);
  const [cell_font, set_cell_font] = createSignal("");
  let table_el: HTMLDivElement | undefined;

  onSettled(() => {
    const sample = table_el?.querySelector(".triple-cell") ?? table_el ?? null;
    set_cell_font(resolve_cell_font(sample));
  });

  // Verb edits update the document as the user types. Measure verb text only
  // after blur or a row count change. Loading a document remounts the table.
  const [verb_snapshot, set_verb_snapshot] = createSignal<string[]>([]);

  function read_verbs(): string[] {
    return props.state.doc.triples.map((triple) => triple.verb);
  }

  function refresh_verb_snapshot(): void {
    set_verb_snapshot(read_verbs());
  }

  const row_count = createMemo(() => props.state.doc.triples.length);
  createEffect(
    () => {
      row_count();
      return untrack(read_verbs);
    },
    (verbs) => {
      set_verb_snapshot(verbs);
    },
  );

  // From and To fields already write to the document only on commit. CSS
  // clamps the measured widths to the pane without measurement on resize.
  const column_widths = createMemo((): JSX.CSSProperties => {
    const font = cell_font();
    const triples = props.state.doc.triples;
    const from = measure_widest(
      triples.map((triple) => triple.from),
      font,
    );
    const verb = measure_widest(verb_snapshot(), font);
    const to = measure_widest(
      triples.map((triple) => triple.to),
      font,
    );
    return {
      "--col-from": `${Math.round(from + CELL_CHROME_PX)}px`,
      "--col-verb": `${Math.round(verb + CELL_CHROME_PX)}px`,
      "--col-to": `${Math.round(to + CELL_CHROME_PX)}px`,
    };
  });

  // Preview the live verb and the last committed endpoint labels in the focused row.
  const preview_text = createMemo((): string => {
    const id = focused_row_id();
    if (id === null) {
      return "";
    }
    const triple = props.state.doc.triples.find((row) => row.id === id);
    if (triple === undefined) {
      return "";
    }
    const f = triple.from.trim();
    const v = triple.verb.trim();
    const t = triple.to.trim();
    if (f === "" && v === "" && t === "") {
      return "";
    }
    return `${f || "..."} - ${v || "..."} -> ${t || "..."}`;
  });

  function focus_row(id: string, cell = "input"): void {
    onSettled(() => {
      const row = table_el?.querySelector(`[data-triple-id="${CSS.escape(id)}"]`);
      row?.querySelector<HTMLInputElement>(cell)?.focus();
    });
  }

  // Enter in the verb field advances to the next row, adding one if needed.
  function handle_row_enter(id: string): void {
    const triples = props.state.doc.triples;
    const row_index = triples.findIndex((triple) => triple.id === id);
    if (row_index !== -1) {
      focus_row(triples[row_index + 1]?.id ?? props.state.add_triple());
    }
  }

  // Handle paste on the rows container. Multi-cell paste (text containing a
  // tab or newline) is intercepted and parsed into bulk-inserted triples. A
  // single-cell paste (no tab or newline) falls through to the focused input.
  function handle_paste(e: ClipboardEvent): void {
    const text = e.clipboardData?.getData("text") ?? "";
    // single-cell paste: let the focused input receive it natively
    if (!text.includes("\t") && !text.includes("\n")) {
      return;
    }
    // multi-cell paste: consume the event and parse
    e.preventDefault();
    const grid = parse_table_text(text);
    if (grid.length === 0) {
      return;
    }
    // determine start index: skip header row if detected
    let start = 0;
    const first_row = grid[0];
    if (first_row !== undefined && looks_like_header(first_row)) {
      start = 1;
    }
    // build triples from data rows; require at least 3 columns (from, verb, to)
    const rows: Array<{ from: string; verb: string; to: string }> = [];
    for (let i = start; i < grid.length; i++) {
      const row = grid[i];
      if (row === undefined) continue;
      // pad to at least 3 columns with empty strings
      const from = (row[0] ?? "").trim();
      const verb = (row[1] ?? "").trim();
      const to = (row[2] ?? "").trim();
      // skip entirely blank rows
      if (from === "" && verb === "" && to === "") continue;
      rows.push({ from, verb, to });
    }
    if (rows.length > 0) {
      props.state.bulk_insert_triples(rows);
    }
  }

  function handle_chain(id: string, to: string): void {
    const next_id = props.state.chain_triple(id, to);
    if (next_id !== null) {
      focus_row(next_id, "input.triple-cell-verb");
    }
  }

  return (
    <div
      class="triples-table"
      aria-label="Triples table"
      style={column_widths()}
      ref={(element) => {
        table_el = element;
      }}
    >
      {/* Table header - sentence-shaped labels reinforce direction */}
      <div class="triples-header" aria-hidden="true">
        <span class="header-cell header-cell-from" style={{ background: "var(--from-tint)" }}>
          This concept
        </span>
        <span class="header-arrow">&#8594;</span>
        <span class="header-cell header-cell-verb">verb phrase</span>
        <span class="header-arrow">&#8594;</span>
        <span class="header-cell header-cell-to" style={{ background: "var(--to-tint)" }}>
          points to this concept
        </span>
        {/* Empty spacers align with delete-button and chain-button columns */}
        <span class="header-cell header-cell-delete" aria-hidden="true"></span>
        <span class="header-cell header-cell-chain" aria-hidden="true"></span>
      </div>

      {/* Live concept count displayed near the header */}
      <div class="triples-meta" aria-live="polite">
        <span>Unique concepts: {props.state.concepts().length}</span>
      </div>

      {/* Rows - onPaste intercepts multi-cell spreadsheet paste */}
      <div class="triples-rows" onPaste={handle_paste}>
        <For each={props.state.doc.triples} keyed={(triple) => triple.id}>
          {(triple, index) => (
            <TripleRow
              triple={triple()}
              row_index={index()}
              state={props.state}
              on_enter={handle_row_enter}
              on_focus_change={set_focused_row_id}
              on_chain={handle_chain}
              on_verb_commit={refresh_verb_snapshot}
            />
          )}
        </For>
      </div>

      {/* Fixed-height preview slot: always occupies its height; shows the
          focused row's proposition sentence, empty string otherwise.
          This keeps the rows list height stable regardless of focus state. */}
      <div class="triple-preview-slot" aria-live="polite">
        {preview_text()}
      </div>

      <button
        class="triples-add-btn"
        type="button"
        onClick={() => focus_row(props.state.add_triple())}
      >
        + Add row
      </button>
    </div>
  );
}
