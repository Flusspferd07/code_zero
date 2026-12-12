#!/usr/bin/env bash
# Holt neue T3-Code-Versionen in Code Zero:
#   1. Branding zurückbauen (Texte wieder wie bei T3), damit der Merge keine Konflikte hat
#   2. upstream/main mergen
#   3. Branding wieder anwenden
# Jeder Schritt wird als eigener Commit festgehalten. Es wird nichts gepusht.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

if [ -n "$(git status --porcelain)" ]; then
  echo "Abbruch: Es gibt ungespeicherte Änderungen. Erst committen oder stashen." >&2
  exit 1
fi

git fetch upstream
if git merge-base --is-ancestor upstream/main HEAD; then
  echo "Schon auf dem neuesten Stand von T3."
  exit 0
fi

commit_if_changed() {
  if git diff --quiet; then return; fi
  git commit -q -am "$1"
}

echo "1/3 Branding zurückbauen …"
node scripts/code-zero/rebrand.ts --undo
commit_if_changed "Branding vor dem Upstream-Merge zurückgebaut"

echo "2/3 upstream/main mergen …"
if ! git merge --no-edit upstream/main; then
  cat >&2 <<'EOF'

Der Merge hat Konflikte. So geht es weiter:
  1. Konflikte lösen, dann: git add <dateien> && git commit --no-edit
  2. Branding wieder anwenden: node scripts/code-zero/rebrand.ts
  3. git commit -am "Branding nach dem Upstream-Merge angewendet"
EOF
  exit 1
fi

echo "3/3 Branding wieder anwenden …"
node scripts/code-zero/rebrand.ts
commit_if_changed "Branding nach dem Upstream-Merge angewendet"

echo "Fertig. Zum Prüfen: pnpm check"
