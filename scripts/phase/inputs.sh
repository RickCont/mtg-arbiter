#!/bin/sh
# Impronta dei nostri file che entrano nella build di phase.rs. La calcolano sia GitHub Actions sia
# update.ts, per sapere se una build corrisponde ai file del repository.
# Uso: inputs.sh [commit o ramo]. Senza argomenti usa HEAD, e si ferma se ci sono modifiche in sospeso.
set -eu
cd "$(dirname "$0")/../.."
paths=".github/workflows/phase-build.yml patches src/adapters/phase/simulator"
if [ $# -eq 0 ] && [ -n "$(git status --porcelain -- $paths)" ]; then
  echo "Ci sono modifiche in sospeso ai file della build: $paths" >&2
  echo "Serve prima un commit, pubblicato con git push." >&2
  exit 1
fi
git ls-tree -r "${1:-HEAD}" -- $paths | grep -v '\.md$' | git hash-object --stdin | cut -c1-8
