# Development

Use Node.js 26 and Python 3.12. From the repository root, install the locked dependencies and
start the local preview.

```bash
npm ci
bash run_web_server.sh
```

The preview builds the Pages artifact into `dist/` and serves it at the URL printed in the
terminal. Open the editor and choose **Start blank** to try it. Run `bash build_github_pages.sh`
to build the artifact on its own.

## Run the checks

```bash
bash check_codebase.sh
bash run_playwright_tests.sh --build --workers=2
source source_me.sh && python3 -m pytest tests/
```

The first command runs both TypeScript checks, typed Oxlint, Prettier, and Node unit tests.
The browser command limits concurrent tests so the local preview server can serve their assets.
See [INSTALL.md](INSTALL.md) for browser and Python test prerequisites and
[TROUBLESHOOTING.md](TROUBLESHOOTING.md) for common setup problems.

## Refresh the README visuals

With Playwright Chromium installed, run these commands from the repository root.

```bash
bash build_github_pages.sh
./node_modules/.bin/tsx tests/playwright/capture_readme_demo.mts
```

The capture script prints a temporary directory containing `concept_map_build.webm` and two PNGs.
Set `capture_dir` to that directory. Use FFmpeg with the animated WebP encoder to hold the final
frame for 30 seconds before each replay.

```bash
ffmpeg -i "$capture_dir/concept_map_build.webm" \
  -vf 'fps=12,scale=1100:-1:flags=lanczos,tpad=stop_mode=clone:stop_duration=30' \
  -c:v libwebp_anim -quality 90 -loop 0 -an "$capture_dir/concept_map_build_demo.webp"
cp "$capture_dir/concept_map_build_demo.webp" docs/screenshots/
```

Convert each PNG with `cwebp -q 90` and save it in `docs/screenshots/` with the same base name.

## Work in the repository

- [CODE_ARCHITECTURE.md](CODE_ARCHITECTURE.md) and [FILE_STRUCTURE.md](FILE_STRUCTURE.md) explain
  the components, data flow, and build pipeline.
- [GITHUB_PAGES_STYLE.md](GITHUB_PAGES_STYLE.md) describes the deployment contract.
- [REPO_STYLE.md](REPO_STYLE.md), [TYPESCRIPT_STYLE.md](TYPESCRIPT_STYLE.md), and
  [MARKDOWN_STYLE.md](MARKDOWN_STYLE.md) cover repository conventions.
- [PLAYWRIGHT_USAGE.md](PLAYWRIGHT_USAGE.md) and [PYTEST_STYLE.md](PYTEST_STYLE.md) cover tests.
- [CHANGELOG.md](CHANGELOG.md) records project changes.
