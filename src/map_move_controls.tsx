import { createMemo, createSignal, For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";

import type { AppState } from "./app_state";
import type { ConceptKey } from "./types";

// A fixed map-space step keeps movement independent of pan and zoom.
const MOVE_STEP = 12;

const DIRECTIONS = [
  { label: "left", symbol: "\u2190", dx: -MOVE_STEP, dy: 0 },
  { label: "up", symbol: "\u2191", dx: 0, dy: -MOVE_STEP },
  { label: "down", symbol: "\u2193", dx: 0, dy: MOVE_STEP },
  { label: "right", symbol: "\u2192", dx: MOVE_STEP, dy: 0 },
];

export function MapMoveControls(props: { state: AppState }): JSX.Element {
  const [selected_key, set_selected_key] = createSignal<ConceptKey>("");
  const [status, set_status] = createSignal("");
  const selected_concept = createMemo(() =>
    props.state.concepts().find((concept) => concept.key === selected_key()),
  );

  function move_concept(direction: (typeof DIRECTIONS)[number]): void {
    const concept = selected_concept();
    if (concept === undefined) {
      return;
    }
    const position = props.state.node_position(concept.key);
    if (position === null) {
      return;
    }

    const x = position.x + direction.dx;
    const y = position.y + direction.dy;
    props.state.set_override(concept.key, { x, y });
    set_status(
      `${concept.label} moved ${direction.label}. X ${Math.round(x)}, Y ${Math.round(y)}.`,
    );
  }

  return (
    <Show when={props.state.node_boxes().size > 0}>
      <div class="map-move-controls" role="group" aria-label="Concept movement">
        <label>
          Move concept
          <select
            onChange={(event) => {
              set_selected_key(event.currentTarget.value);
              set_status("");
            }}
          >
            <option value="" selected={selected_concept() === undefined}>
              Choose a concept
            </option>
            <For each={props.state.concepts()}>
              {(concept) => (
                <option value={concept.key} selected={selected_key() === concept.key}>
                  {concept.label}
                </option>
              )}
            </For>
          </select>
        </label>
        <div class="map-move-directions">
          <For each={DIRECTIONS}>
            {(direction) => (
              <button
                type="button"
                aria-label={`Move ${direction.label}`}
                disabled={selected_concept() === undefined}
                onClick={() => move_concept(direction)}
              >
                {direction.symbol}
              </button>
            )}
          </For>
        </div>
        <output class="map-move-status">{selected_concept() === undefined ? "" : status()}</output>
      </div>
    </Show>
  );
}
