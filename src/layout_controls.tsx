// Layout experiments change positions and curves. The graph and theme stay editable.
import { createSignal, flush, For, onSettled } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { AppState } from "./app_state";
import { ARRANGEMENTS, letter_candidates, refine_arrows, refine_positions } from "./letter_layout";
import type { Arrangement } from "./letter_layout";
import type { CmapDocument } from "./types";

type Action = Arrangement | "refine" | "arrows";
const HINT: Record<Action, string> = {
  auto: "Compare all three layouts and keep the best fit.",
  layered: "Follow the arrows in rows or columns.",
  "center-out": "Group branches around a central idea.",
  spring: "Pull connected concepts together and spread out crowded groups.",
  arrows: "Try gentler or steeper curves without moving any bubbles.",
  refine: "Start with the bubbles where you put them. Adjust spacing and try swapping neighbors.",
};

export function LayoutControls(props: { state: AppState }): JSX.Element {
  const state = props.state;
  const [busy, set_busy] = createSignal(false);
  const [message, set_message] = createSignal("");
  const [measured_shape, set_measured_shape] = createSignal(state.doc.theme.shape);
  const [hint, set_hint] = createSignal("");
  type Snapshot = {
    positions: CmapDocument["overrides"];
    wrapped: boolean;
    bends: CmapDocument["bends"];
  };
  const [history, set_history] = createSignal<Snapshot[]>([]);
  // A manual move or graph edit starts a new experiment. Never undo across
  // document replacements, even if the two projects use the same labels.
  const [last, set_last] = createSignal({
    graph: state.concepts(),
    positions: state.doc.overrides,
    shape: state.doc.theme.shape,
  });
  const current = (): boolean =>
    last().graph === state.concepts() &&
    last().positions === state.doc.overrides &&
    last().shape === state.doc.theme.shape;
  const remember = (text: string): void => {
    // Solid batches store updates. Capture the newly applied positions.
    flush();
    set_last({
      graph: state.concepts(),
      positions: state.doc.overrides,
      shape: state.doc.theme.shape,
    });
    set_measured_shape(state.doc.theme.shape);
    set_message(text);
  };

  function apply(
    positions: CmapDocument["overrides"],
    wrapped: boolean,
    bends?: CmapDocument["bends"],
  ): void {
    const before = {
      positions: state.doc.overrides,
      wrapped: Boolean(state.doc.wrapped),
      bends: state.doc.bends,
    };
    set_history([...(current() ? history() : []), before]);
    state.set_arrangement(positions, wrapped, bends);
  }

  function undo(): void {
    const prior = history().at(-1);
    if (!prior || !current()) return;
    state.set_arrangement(prior.positions, prior.wrapped, prior.bends);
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
        if (action === "arrows") {
          const layout = state.layout();
          const boxes = state.node_boxes();
          const nodes = new Map(
            [...layout.nodes].map(([key, node]) => [key, { ...node, ...boxes.get(key) }]),
          );
          const result = refine_arrows(
            { ...layout, nodes, bends: state.doc.bends },
            triples,
            theme.shape,
          );
          const bends = result.layout.bends;
          if (!Number.isFinite(result.score)) {
            remember("The bubbles need more space. Try Refine first.");
          } else if (JSON.stringify(bends) === JSON.stringify(state.doc.bends)) {
            remember("No better curves found. Bubbles stayed in place.");
          } else {
            apply(positions, Boolean(wrapped), bends);
            remember("Adjusted the arrows. Bubbles stayed in place.");
          }
          return;
        }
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
          JSON.stringify(result.layout.bends) === JSON.stringify(state.doc.bends) &&
          [...nodes].every(
            ([key, node]) => positions[key]?.x === node.x && positions[key]?.y === node.y,
          );
        if (!unchanged) {
          apply(Object.fromEntries(nodes), true, result.layout.bends);
        }
        const name = result.method === "current" ? "Refined" : ARRANGEMENTS[result.method];
        const count = result.crossings;
        const summary = count === 1 ? "1 pair of arrows crosses" : `${count} crossing pairs`;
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
        <For each={[...Object.keys(ARRANGEMENTS), "refine", "arrows"] as Action[]}>
          {(action) => (
            <button
              type="button"
              class="toolbar-btn"
              aria-disabled={busy() ? "true" : "false"}
              onFocus={() => set_hint(HINT[action])}
              onBlur={() => set_hint("")}
              onPointerEnter={() => set_hint(HINT[action])}
              onPointerLeave={() => set_hint("")}
              onClick={() => {
                set_hint("");
                arrange(action);
              }}
            >
              {action === "arrows"
                ? "Arrows"
                : action === "refine"
                  ? "Refine"
                  : ARRANGEMENTS[action]}
            </button>
          )}
        </For>
        <button
          type="button"
          class="toolbar-btn"
          disabled={
            busy() ||
            (!state.doc.wrapped &&
              !state.doc.bends &&
              Object.keys(state.doc.overrides).length === 0)
          }
          aria-label="Reset layout"
          onClick={() => {
            apply({}, false);
            remember("Restored the default layout.");
          }}
        >
          Reset
        </button>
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
            (current() && measured_shape() === state.doc.theme.shape && message()) ||
            "Try a layout, or refine the bubbles where they are."}
      </div>
    </div>
  );
}
