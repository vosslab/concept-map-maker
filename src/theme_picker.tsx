// Map-wide appearance controls share the canvas theme registries.
import {
  ARROWHEAD_CHOICES,
  ARROWHEADS,
  DEFAULT_ARROWHEAD,
  SHAFT_WIDTH,
  arrow_ink,
} from "./arrowheads";
import { map_is_dark } from "./ui_theme";
import { For } from "solid-js";
import type { JSX } from "@solidjs/web";

import { SHAPE_REGISTRY } from "./themes";
import { PALETTES } from "./palettes";
import type { AppState } from "./app_state";
import type { ThemeShape, ThemePalette } from "./types";

//============================================
// ThemePickerProps
//============================================
export interface ThemePickerProps {
  // The shared reactive app state (reads doc.theme, calls set_theme).
  state: AppState;
}

// Human-facing labels for each shape option; keys mirror SHAPE_REGISTRY.
const SHAPE_LABELS: Record<ThemeShape, string> = {
  rounded: "Rounded",
  rect: "Rectangle",
  oval: "Oval",
  capsule: "Capsule",
};

//============================================
// ThemePicker
//============================================
export function ThemePicker(props: ThemePickerProps): JSX.Element {
  // The option lists come straight from the registries so adding a shape or
  // palette to its registry surfaces here automatically.
  const shape_options = Object.keys(SHAPE_REGISTRY) as ThemeShape[];
  const palette_options = Object.keys(PALETTES) as ThemePalette[];

  // Commit a shape change to the document theme.
  function on_shape_change(e: Event): void {
    const value = (e.currentTarget as HTMLSelectElement).value as ThemeShape;
    props.state.set_theme({ shape: value });
  }

  // Commit a palette change to the document theme.
  function on_palette_change(e: Event): void {
    const value = (e.currentTarget as HTMLSelectElement).value as ThemePalette;
    props.state.set_theme({ palette: value });
  }

  return (
    <div class="theme-picker" role="group" aria-label="Map theme">
      <label class="theme-picker-field">
        <span class="theme-picker-label">Shape</span>
        <select
          class="theme-picker-select"
          aria-label="Bubble shape"
          value={props.state.doc.theme.shape}
          onChange={on_shape_change}
        >
          <For each={shape_options}>
            {(shape) => <option value={shape}>{SHAPE_LABELS[shape]}</option>}
          </For>
        </select>
      </label>

      <label class="theme-picker-field">
        <span class="theme-picker-label">Palette</span>
        <select
          class="theme-picker-select"
          aria-label="Color palette"
          value={props.state.doc.theme.palette}
          onChange={on_palette_change}
        >
          <For each={palette_options}>
            {(palette) => (
              <option value={palette}>{palette.charAt(0).toUpperCase() + palette.slice(1)}</option>
            )}
          </For>
        </select>
        <span class="palette-preview" aria-hidden="true">
          <For each={PALETTES[props.state.doc.theme.palette]}>
            {(fill) => <span style={{ "background-color": fill }} />}
          </For>
        </span>
      </label>
      <div role="radiogroup" aria-label="Arrowhead" class="theme-picker-field">
        <span class="theme-picker-label">Arrow</span>
        <For each={ARROWHEAD_CHOICES}>
          {(head) => (
            <label class="arrow-choice" title={ARROWHEADS[head].name}>
              <input
                type="radio"
                name="arrowhead"
                value={head}
                aria-label={ARROWHEADS[head].name}
                checked={(props.state.doc.theme.arrowhead ?? DEFAULT_ARROWHEAD) === head}
                onChange={() => props.state.set_theme({ arrowhead: head })}
              />
              <svg
                viewBox="-14 -2 32 18"
                aria-hidden="true"
                color={arrow_ink(props.state.doc.theme.palette, map_is_dark())}
              >
                <path d="M-13 7 H15" stroke="currentColor" stroke-width={SHAFT_WIDTH} />
                <path d={ARROWHEADS[head].path} fill="currentColor" />
              </svg>
            </label>
          )}
        </For>
      </div>
    </div>
  );
}
