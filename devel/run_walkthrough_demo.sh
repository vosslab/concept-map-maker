#!/usr/bin/env bash
# Build if needed, then run the Playwright walkthrough demo.

set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

if [ "${1:-}" = "-h" ] || [ "${1:-}" = "--help" ]; then
	cat <<'USAGE'
Usage: bash devel/run_walkthrough_demo.sh [--build] [--data <path>] [--speed <ms>] [--headed] [--no-video]

Runs tests/playwright/walkthrough_demo.mts. See its help-free usage comments for demo options.
USAGE
	exit 0
fi

if [ ! -d node_modules ]; then
	echo "ERROR: node_modules missing. Run npm ci first." >&2
	exit 1
fi
if [ ! -x node_modules/.bin/tsx ]; then
	echo "ERROR: local tsx binary missing. Run npm ci first." >&2
	exit 1
fi

if [ "${1:-}" = "--build" ]; then
	shift
	bash build_github_pages.sh
elif [ ! -f dist/index.html ]; then
	bash build_github_pages.sh
fi

mkdir -p output_smoke/walkthrough
exec ./node_modules/.bin/tsx tests/playwright/walkthrough_demo.mts "$@"
