// Standalone autocomplete input for concept labels.
//
// Renders an <input> with an absolutely-positioned dropdown listbox.
// Filters existing concepts by substring match on their normalized key.
// Committing a value whose concept_key matches an existing concept snaps to
// that concept's canonical label (first-seen casing) and shows a transient hint.
// Free text is always allowed - unmatched text commits as-is.

import { createSignal, createMemo, createUniqueId, For, Show, onSettled } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { Concept } from "./derive_concepts.js";
import { concept_key } from "./types.js";

// Maximum number of dropdown suggestions to show at once.
const MAX_SUGGESTIONS = 8;

// Duration in milliseconds for the "matched existing concept" transient hint.
const HINT_DURATION_MS = 1500;

//============================================
// ConceptAutocompleteProps
//============================================
export interface ConceptAutocompleteProps {
  // The row owns the editable value and the last committed value.
  value: string;
  committed_value: string;
  concepts: Concept[];
  on_draft_change: (text: string) => void;
  on_commit: (value: string) => void;
  // Placeholder text for the input element.
  placeholder?: string;
  // Accessible label for the input (required for screen readers).
  aria_label: string;
  // Optional CSS custom-property value for tinting the input background,
  // e.g. "var(--from-tint)". Applied as inline style on the wrapper.
  tint_var?: string;
}

//============================================
// match_concept
//============================================

export function match_concept(text: string, concepts: Concept[]): Concept | undefined {
  const key = concept_key(text);
  return concepts.find((concept) => concept.key === key);
}

//============================================
// ConceptAutocomplete
//============================================
export function ConceptAutocomplete(props: ConceptAutocompleteProps): JSX.Element {
  // Whether the dropdown listbox is open.
  const [open, set_open] = createSignal(false);
  // Index of the highlighted suggestion (-1 = none).
  const [highlight_index, set_highlight_index] = createSignal(-1);
  // Transient hint visibility flag.
  const [show_hint, set_show_hint] = createSignal(false);

  // Timer handle for auto-hiding the hint.
  let hint_timer: ReturnType<typeof setTimeout> | null = null;
  function clear_hint_timer(): void {
    if (hint_timer !== null) {
      clearTimeout(hint_timer);
    }
  }
  onSettled(() => clear_hint_timer);

  // Filtered suggestion list: concepts whose label or key contains the
  // normalized draft as a substring, capped at MAX_SUGGESTIONS.
  const suggestions = createMemo(() => {
    const query = concept_key(props.value);
    if (query.length === 0) {
      return [];
    }
    const all = props.concepts;
    const matched: Concept[] = [];
    for (const c of all) {
      if (matched.length >= MAX_SUGGESTIONS) break;
      // match against the normalized key (handles case/whitespace variants)
      if (c.key.includes(query)) {
        matched.push(c);
      }
    }
    return matched;
  });

  //============================================
  // show_transient_hint
  //============================================
  // Show the "matched existing concept" hint and auto-hide after HINT_DURATION_MS.
  function show_transient_hint(): void {
    clear_hint_timer();
    set_show_hint(true);
    hint_timer = setTimeout(() => {
      set_show_hint(false);
      hint_timer = null;
    }, HINT_DURATION_MS);
  }

  //============================================
  // commit
  //============================================
  function close_list(): void {
    set_open(false);
    set_highlight_index(-1);
  }

  function commit(text: string): void {
    close_list();
    if (text === props.committed_value && text === props.value) {
      return;
    }
    const existing = match_concept(text, props.concepts);
    if (existing !== undefined) {
      show_transient_hint();
    }
    props.on_commit(existing?.label ?? text);
  }

  //============================================
  // handle_input
  //============================================
  const handle_input: JSX.EventHandler<HTMLInputElement, InputEvent> = (event) => {
    const value = event.currentTarget.value;
    props.on_draft_change(value);
    set_highlight_index(-1);
    set_open(value.trim().length > 0);
  };

  //============================================
  // handle_keydown
  //============================================
  function handle_keydown(event: KeyboardEvent): void {
    // Some browsers report 229 on the key that ends composition.
    if (event.isComposing || event.keyCode === 229) {
      return;
    }
    if (event.key === "Escape") {
      close_list();
      return;
    }

    const list = suggestions();
    const current = open() ? highlight_index() : -1;
    if (event.key === "Enter") {
      event.preventDefault();
      commit(list[current]?.label ?? props.value);
    } else if (list.length > 0 && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      set_open(true);
      const next =
        event.key === "ArrowDown" ? current + 1 : current < 0 ? list.length - 1 : current - 1;
      set_highlight_index((next + list.length) % list.length);
    }
    // Tab moves focus natively and blur commits the typed value.
  }

  const uid = createUniqueId();
  const listbox_id = `${uid}-listbox`;
  const list_is_open = (): boolean => open() && suggestions().length > 0;

  // Active descendant id for the highlighted option (empty string = none).
  const active_descendant = createMemo(() => {
    const idx = highlight_index();
    const list = suggestions();
    if (!open() || idx < 0 || idx >= list.length) return "";
    return `${uid}-opt-${idx}`;
  });

  // Wrapper inline style for optional tint.
  const wrapper_style = (): JSX.CSSProperties => {
    const tint = props.tint_var;
    if (tint !== undefined && tint.length > 0) {
      return { background: tint, position: "relative" as const };
    }
    return { position: "relative" as const };
  };

  return (
    <span style={wrapper_style()}>
      <input
        type="text"
        role="combobox"
        value={props.value}
        title={props.committed_value}
        placeholder={props.placeholder ?? ""}
        aria-label={props.aria_label}
        aria-autocomplete="list"
        aria-expanded={list_is_open() ? "true" : "false"}
        aria-controls={list_is_open() ? listbox_id : undefined}
        aria-activedescendant={active_descendant() || undefined}
        autocomplete="off"
        onInput={handle_input}
        onKeyDown={handle_keydown}
        onBlur={(event) => commit(event.currentTarget.value)}
      />
      <Show when={show_hint()}>
        <span
          aria-live="polite"
          style={{
            position: "absolute",
            bottom: "100%",
            left: "0",
            "font-size": "0.75em",
            "white-space": "nowrap",
            background: "#fffbcc",
            border: "1px solid #ccc",
            padding: "2px 6px",
            "border-radius": "3px",
            "pointer-events": "none",
            "z-index": "10",
          }}
        >
          matched existing concept
        </span>
      </Show>
      <Show when={list_is_open()}>
        <ul
          id={listbox_id}
          role="listbox"
          style={{
            position: "absolute",
            top: "100%",
            left: "0",
            margin: "0",
            padding: "0",
            "list-style": "none",
            border: "1px solid #ccc",
            background: "#fff",
            "z-index": "20",
            "min-width": "100%",
            "box-shadow": "0 2px 6px rgba(0,0,0,0.15)",
            /* prevent overflow viewport on long concept lists */
            "max-height": "240px",
            "overflow-y": "auto",
          }}
        >
          <For each={suggestions()}>
            {(concept, index) => (
              <li
                id={`${uid}-opt-${index()}`}
                role="option"
                aria-selected={index() === highlight_index() ? "true" : "false"}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => commit(concept.label)}
                style={{
                  padding: "4px 8px",
                  cursor: "pointer",
                  background: index() === highlight_index() ? "#e0eeff" : "transparent",
                }}
              >
                {concept.label}
              </li>
            )}
          </For>
        </ul>
      </Show>
    </span>
  );
}
