// Layout experiments change positions only. The graph and theme stay editable.
import { createSignal, For, onSettled } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { AppState } from "./app_state";
import { ARRANGEMENTS, letter_candidates, refine_positions } from "./letter_layout";
import type { Arrangement } from "./letter_layout";
import type { CmapDocument } from "./types";

type Action = Arrangement | "refine";
const HINT: Record<Action, string> = {
  auto: "Compare all three layouts and keep the best fit.",
  layered: "Follow the arrows in rows or columns.",
  "center-out": "Group branches around a central idea.",
  spring: "Pull connected concepts together and spread out crowded groups.",
  refine: "Start with the bubbles where you put them. Adjust spacing and try swapping neighbors.",
};

export function LayoutControls(props: { state: AppState }): JSX.Element {
  const state = props.state;
  const [busy, set_busy] = createSignal(false);
  const [message, set_message] = createSignal("");
  const [hint, set_hint] = createSignal("");
  type Snapshot = { positions: CmapDocument["overrides"]; wrapped: boolean };
  const [history, set_history] = createSignal<Snapshot[]>([]);
  // A manual move or graph edit starts a new experiment. Never undo across
  // document replacements, even if the two projects use the same labels.
  const [last, set_last] = createSignal({
    graph: state.concepts(),
    positions: state.doc.overrides,
  });
  const current = (): boolean =>
    last().graph === state.concepts() && last().positions === state.doc.overrides;
  const remember = (text: string): void => {
    set_last({ graph: state.concepts(), positions: state.doc.overrides });
    set_message(text);
  };

  function undo(): void {
    const prior = history().at(-1);
    if (!prior || !current()) return;
    state.set_arrangement(prior.positions, prior.wrapped);
    set_history(history().slice(0, -1));
    remember("Restored the previous layout.");
  }

  let timer: number | undefined;
  onSettled(() => (): void => window.clearTimeout(timer));
  function arrange(action: Action): void {
    if (busy()) return;
    set_busy(true);
    const graph = state.concepts();
    const positions = state.doc.overrides;
    // Let the browser paint the busy state before the synchronous search.
    timer = window.setTimeout(() => {
      try {
        if (graph !== state.concepts() || positions !== state.doc.overrides) return;
        if (!current()) set_history([]);
        const { triples, theme, wrapped } = state.doc;
        const result =
          action === "refine"
            ? refine_positions(triples, theme.shape, state.node_boxes())
            : letter_candidates(triples, theme.shape, action)[0];
        if (!result) {
          remember("This layout needs more room. Try a different arrangement.");
          return;
        }
        const nodes = result.layout.nodes;
        const unchanged =
          wrapped &&
          [...nodes].every(
            ([key, node]) => positions[key]?.x === node.x && positions[key]?.y === node.y,
          );
        if (!unchanged) {
          set_history([...(current() ? history() : []), { positions, wrapped: Boolean(wrapped) }]);
          state.set_arrangement(Object.fromEntries(nodes), true);
        }
        const name = result.method === "current" ? "Refined" : ARRANGEMENTS[result.method];
        const count = result.crossings;
        const summary = count === 1 ? "1 crossing pair" : `${count} crossing pairs`;
        remember(
          `${unchanged ? "No change" : name} / ${summary} / ${result.verb_pt.toFixed(1)} pt linking words on Letter`,
        );
      } catch (error) {
        remember(error instanceof Error ? error.message : "Could not arrange this map.");
      } finally {
        set_busy(false);
      }
    }, 25);
  }

  return (
    <div class="layout-tools" role="group" aria-label="Map layout">
      <div class="layout-actions">
        <span class="theme-picker-label">Layout</span>
        <For each={[...Object.keys(ARRANGEMENTS), "refine"] as Action[]}>
          {(action) => (
            <button
              type="button"
              class="toolbar-btn"
              disabled={busy()}
              onFocus={() => set_hint(HINT[action])}
              onBlur={() => set_hint("")}
              onPointerEnter={() => set_hint(HINT[action])}
              onPointerLeave={() => set_hint("")}
              onClick={() => {
                set_hint("");
                arrange(action);
              }}
            >
              {action === "refine" ? "Refine" : ARRANGEMENTS[action]}
            </button>
          )}
        </For>
        <button
          type="button"
          class="toolbar-btn"
          aria-label="Undo layout"
          disabled={busy() || !current() || !history().length}
          onClick={undo}
        >
          Undo
        </button>
      </div>
      <div role="status">
        {busy()
          ? "Checking spacing and arrows..."
          : hint() ||
            (current() && message()) ||
            "Try a layout, or refine the bubbles where they are."}
      </div>
    </div>
  );
}
