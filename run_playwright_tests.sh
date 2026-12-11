#!/usr/bin/env bash
# Run the Playwright suite, building dist/ when needed.
set -euo pipefail

usage() {
	cat <<'USAGE'
Usage: run_playwright_tests.sh [-h|--help] [--build] [PLAYWRIGHT_ARGS...]

  -h, --help    Print this help and exit 0.
  --build       Force a dist/ rebuild before running tests.

Any remaining arguments are forwarded to './node_modules/.bin/playwright test'.
USAGE
}

force_build=0
playwright_args=()
while (($#)); do
	case "$1" in
		-h|--help) usage; exit 0 ;;
		--build) force_build=1; shift ;;
		*) playwright_args+=("$1"); shift ;;
	esac
done

cd "$(git rev-parse --show-toplevel)"
for tool in node npm; do
	if ! command -v "$tool" >/dev/null 2>&1; then
		echo "ERROR: $tool not found on PATH." >&2
		exit 1
	fi
done
if [[ ! -d node_modules ]]; then
	echo "ERROR: node_modules missing. Run 'npm install' first." >&2
	exit 1
fi
if [[ ! -x node_modules/.bin/playwright ]]; then
	echo "ERROR: local Playwright binary missing. Run 'npm install' first." >&2
	exit 1
fi
if [[ ! -f playwright.config.ts ]]; then
	echo "ERROR: playwright.config.ts not found. Is this the right repo root?" >&2
	exit 1
fi

if ((force_build)) || [[ ! -f dist/index.html || ! -f dist/main.js ]]; then
	if ((force_build)); then
		echo '==> --build flag set: rebuilding dist/...'
	else
		echo '==> dist files missing: running build_github_pages.sh...'
	fi
	bash build_github_pages.sh
fi

echo "==> ./node_modules/.bin/playwright test ${playwright_args[*]}"
playwright_exit=0
set +e
./node_modules/.bin/playwright test "${playwright_args[@]}"
playwright_exit=$?
set -e
if ((playwright_exit == 0)); then
	echo 'PASS: playwright tests passed.'
else
	echo "FAIL: playwright tests failed (exit code $playwright_exit)."
fi
exit "$playwright_exit"
