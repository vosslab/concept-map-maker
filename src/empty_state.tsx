// empty_state.tsx - inviting panel shown in the map pane when the document has
// zero triples. Offers one-click template buttons plus a "Start blank" affordance.
//
// The panel stays in the map pane and disappears when the document has triples.

import { For } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { AppState } from "./app_state";
import { TEMPLATES } from "./templates";
import { clone_template } from "./template_actions";

//============================================
// EmptyStateProps
//============================================

interface EmptyStateProps {
  state: AppState;
}

//============================================
// EmptyState
//============================================

// Inviting empty-state panel rendered inside the map pane when the concept map
// has no triples. Shows template buttons as the primary action and a secondary
// "Start blank" button that adds a new row and focuses the from-cell input.
export function EmptyState(props: EmptyStateProps): JSX.Element {
  // Both start actions remove the panel. Continue in the new rows.
  function focus_first_row(): void {
    requestAnimationFrame(() => {
      document.querySelector<HTMLInputElement>(".triple-row input")?.focus();
    });
  }

  function handle_start_blank(): void {
    props.state.add_triple();
    focus_first_row();
  }

  return (
    <div class="empty-state-panel" aria-label="Start a concept map">
      {/* Explanatory heading and subheading that teach the from/verb/to model */}
      <h3 class="empty-state-heading">Start with an example concept map</h3>
      <p class="empty-state-subheading">
        A concept map is built from simple statements:
        <br />
        <span class="empty-state-model">concept &rarr; relationship &rarr; concept</span>
      </p>

      {/* Template buttons: primary actions */}
      <ul class="empty-state-templates" role="list">
        <For each={TEMPLATES}>
          {(entry) => (
            <li>
              <button
                class="empty-state-template-btn"
                type="button"
                onClick={() => {
                  props.state.replace_document(clone_template(entry));
                  focus_first_row();
                }}
              >
                <span class="empty-state-template-label">{entry.label}</span>
                <span class="empty-state-template-desc">{entry.description}</span>
              </button>
            </li>
          )}
        </For>
      </ul>

      {/* Start blank: visually secondary so template buttons read as the main action */}
      <div class="empty-state-blank-row">
        <button class="empty-state-blank-btn" type="button" onClick={handle_start_blank}>
          Start blank
        </button>
      </div>
    </div>
  );
}
