// triple_row.tsx - one editable row in the triples table.
// Renders: from-cell (ConceptAutocomplete), arrow glyph, verb input, arrow glyph,
// to-cell (ConceptAutocomplete), delete button, chain button.
// The proposition preview line is rendered in a fixed-height slot OUTSIDE the row
// by TriplesTable so row height never changes on focus/blur.

import { createMemo, createSignal } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { Triple } from "./types";
import { concept_key } from "./types";
import type { AppState, CellRole } from "./app_state";
import { ConceptAutocomplete, match_concept } from "./concept_autocomplete";

//============================================
// TripleRowProps
//============================================

export interface TripleRowProps {
  triple: Triple;
  row_index: number;
  state: AppState;
  on_enter: (row_id: string) => void;
  on_focus_change: (row_id: string | null) => void;
  on_chain: (row_id: string, to: string) => void;
  on_verb_commit: () => void;
}

//============================================
// TripleRow
//============================================

export function TripleRow(props: TripleRowProps): JSX.Element {
  const [from_draft, set_from_draft] = createSignal(() => props.triple.from);
  const [to_draft, set_to_draft] = createSignal(() => props.triple.to);
  const chain_enabled = (): boolean => to_draft().trim().length > 0;
  let to_cell: HTMLSpanElement | undefined;

  function handle_keydown(event: KeyboardEvent): void {
    if (event.isComposing || event.keyCode === 229) {
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      props.on_enter(props.triple.id);
    }
  }

  // Keep focus on the destination input until the click can save and chain it together.
  function preserve_to_focus(event: MouseEvent): void {
    if (event.button === 0 && to_cell?.contains(document.activeElement)) {
      event.preventDefault();
    }
  }

  function handle_chain(): void {
    const draft = to_draft();
    const to = match_concept(draft, props.state.concepts())?.label ?? draft;
    set_to_draft(to);
    props.on_chain(props.triple.id, to);
  }

  const handle_delete: JSX.EventHandler<HTMLButtonElement, MouseEvent> = (event) => {
    if (event.currentTarget.closest(".triple-row")?.contains(document.activeElement)) {
      props.state.set_cell_focus(null);
      props.on_focus_change(null);
    }
    props.state.remove_triple(props.triple.id);
  };

  // Hover handlers wire into app_state cross-highlight signal.
  function handle_mouse_enter(): void {
    props.state.set_hover({ source: "row", tripleId: props.triple.id, conceptKey: null });
  }

  function handle_mouse_leave(): void {
    props.state.set_hover({ source: null, tripleId: null, conceptKey: null });
  }

  // Verb edits update the preview while the table keeps its last committed width.
  const on_verb_input: JSX.EventHandler<HTMLInputElement, InputEvent> = (event) => {
    props.state.update_triple(props.triple.id, { verb: event.currentTarget.value });
  };

  function on_from_commit(value: string): void {
    set_from_draft(value);
    props.state.update_triple(props.triple.id, { from: value });
  }

  function on_to_commit(value: string): void {
    set_to_draft(value);
    props.state.update_triple(props.triple.id, { to: value });
  }

  const row_num = (): number => props.row_index + 1;

  //--------------------------------------------
  // per-cell active-concept highlighting
  //--------------------------------------------

  // Focus/hover wiring drives the app-wide active_concept. Focus passes the
  // cell's COMMITTED value (props.triple.from / .to), so highlighting reflects
  // the committed concept, not in-progress keystrokes. Hover only takes effect
  // when no cell is focused (resolved inside app_state).
  function on_from_focus_in(): void {
    props.state.set_cell_focus(props.triple.from);
  }
  function on_to_focus_in(): void {
    props.state.set_cell_focus(props.triple.to);
  }
  // Focus-clear is on the outer row div (see onFocusOut below).
  // Per-span focusout handlers are not used so intra-row transitions (from-cell
  // -> verb -> to-cell) do NOT pass through a null gap.
  // Row-level clear: fires only when focus truly leaves the row by checking that
  // relatedTarget (the element gaining focus) is outside this row element.
  function on_row_focus_out(e: FocusEvent): void {
    const row_el = e.currentTarget as HTMLElement;
    // relatedTarget is null when focus leaves the document entirely;
    // only clear when focus moves outside this row (not between spans within it)
    if (e.relatedTarget === null || !row_el.contains(e.relatedTarget as Node)) {
      props.state.set_cell_focus(null);
      props.on_focus_change(null);
    }
  }
  function on_from_mouse_enter(): void {
    props.state.set_cell_hover(props.triple.from);
  }
  function on_to_mouse_enter(): void {
    props.state.set_cell_hover(props.triple.to);
  }
  function on_cell_mouse_leave(): void {
    props.state.set_cell_hover(null);
  }

  // Look up this cell's role for the current active concept. An empty cell value
  // never matches (compute_cell_classification stores no empty key), so blank
  // cells carry no role. Returns null when the cell has no highlight role.
  function cell_role(value: string): CellRole | null {
    const key = concept_key(value);
    if (key === "") {
      return null;
    }
    const role = props.state.cell_classification().get(key);
    return role ?? null;
  }
  const from_role = createMemo((): CellRole | null => cell_role(props.triple.from));
  const to_role = createMemo((): CellRole | null => cell_role(props.triple.to));

  // Cross-highlight: this row is emphasized when the hover-derived triple set
  // contains its id. This is the node/edge -> row direction (hovering a bubble
  // or an edge lights up every row that references it).
  const is_highlighted = (): boolean => props.state.highlighted_triples().has(props.triple.id);

  return (
    <div
      class={["triple-row", { highlighted: is_highlighted() }]}
      data-triple-id={props.triple.id}
      onMouseEnter={handle_mouse_enter}
      onMouseLeave={handle_mouse_leave}
      onFocusIn={() => {
        // Notify parent so it can show this row's preview in the fixed slot.
        props.on_focus_change(props.triple.id);
      }}
      onFocusOut={on_row_focus_out}
    >
      {/* From cell - ConceptAutocomplete with from tint */}
      <span
        class={[
          "triple-cell triple-cell-from",
          {
            "cell-from": from_role() === "from",
            "cell-to": from_role() === "to",
            "cell-same": from_role() === "same",
          },
        ]}
        onFocusIn={on_from_focus_in}
        onMouseEnter={on_from_mouse_enter}
        onMouseLeave={on_cell_mouse_leave}
      >
        <ConceptAutocomplete
          value={from_draft()}
          committed_value={props.triple.from}
          concepts={props.state.concepts()}
          on_draft_change={set_from_draft}
          on_commit={on_from_commit}
          aria_label={`Row ${row_num()} from concept`}
          tint_var="var(--from-tint)"
        />
      </span>

      {/* Arrow glyph between from and verb */}
      <span class="triple-arrow" aria-hidden="true">
        &#8594;
      </span>

      {/* Verb phrase cell */}
      <input
        class="triple-cell triple-cell-verb"
        type="text"
        aria-label={`Row ${row_num()} verb phrase`}
        title={props.triple.verb}
        value={props.triple.verb}
        onInput={on_verb_input}
        onKeyDown={handle_keydown}
        onBlur={() => props.on_verb_commit()}
      />

      {/* Arrow glyph between verb and to */}
      <span class="triple-arrow" aria-hidden="true">
        &#8594;
      </span>

      {/* To cell - ConceptAutocomplete with to tint */}
      <span
        ref={(element) => {
          to_cell = element;
        }}
        class={[
          "triple-cell triple-cell-to",
          {
            "cell-from": to_role() === "from",
            "cell-to": to_role() === "to",
            "cell-same": to_role() === "same",
          },
        ]}
        onFocusIn={on_to_focus_in}
        onMouseEnter={on_to_mouse_enter}
        onMouseLeave={on_cell_mouse_leave}
      >
        <ConceptAutocomplete
          value={to_draft()}
          committed_value={props.triple.to}
          concepts={props.state.concepts()}
          on_commit={on_to_commit}
          aria_label={`Row ${row_num()} to concept`}
          tint_var="var(--to-tint)"
          on_draft_change={set_to_draft}
        />
      </span>

      {/* Delete row button */}
      <button
        class="triple-delete-btn"
        type="button"
        aria-label={`Delete row ${row_num()}`}
        onClick={handle_delete}
      >
        &#10005;
      </button>

      {/* Chain button: insert a new row below with from = this row's to */}
      <button
        class="triple-chain-btn"
        type="button"
        aria-label={`Chain new row from row ${row_num()}`}
        title={
          chain_enabled()
            ? "Chain: add row starting from this concept"
            : "Add a points-to concept first."
        }
        disabled={!chain_enabled()}
        onMouseDown={preserve_to_focus}
        onClick={handle_chain}
      >
        &#8627;
      </button>
    </div>
  );
}
