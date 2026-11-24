#!/usr/bin/env bash
set -euo pipefail

here="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
build="$(mktemp -d)"
trap 'rm -r -- "$build"' EXIT
main=practice.navigation.NavigationDemo
sources=("$here"/src/practice/navigation/*.java)

if [[ "${1:-}" == "--test" ]]; then
    main=practice.navigation.NavigationChecks
    sources+=("$here"/tests/practice/navigation/*.java)
    shift
fi
python3 "$here/export_plan.py" "$here/../data/mall.json" "$build/mall.tsv"
javac --release 21 -encoding UTF-8 -Xlint:all -d "$build/classes" "${sources[@]}"
java -cp "$build/classes" "$main" "$build/mall.tsv" "$@"
