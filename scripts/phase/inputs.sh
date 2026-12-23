#!/bin/sh
# Impronta dei nostri file che entrano nella build di phase.rs. La calcolano sia GitHub Actions sia
# gli script locali, per sapere se una build corrisponde ai file del repository.
# Uso: inputs.sh [commit o ramo], di default HEAD.
set -eu
cd "$(dirname "$0")/../.."
git ls-tree -r "${1:-HEAD}" -- .github/workflows/phase-build.yml patches src/adapters/phase/simulator |
  grep -v '\.md$' | git hash-object --stdin | cut -c1-8
