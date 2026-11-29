#!/usr/bin/env bash
# Crée specs/NNN-nom-court/ à partir des modèles de .specify/templates/ (Spec-Driven Development).
# Usage : .specify/scripts/bash/create-new-feature.sh [--no-branch] "Titre de la fonctionnalité"
# Crée aussi la branche git NNN-nom-court si le dépôt est un dépôt git sans modifications en cours.
set -euo pipefail

branch=1
if [ "${1:-}" = "--no-branch" ]; then branch=0; shift; fi
title="${*:-}"
if [ -z "$title" ]; then
  echo "Usage : $0 [--no-branch] \"Titre de la fonctionnalité\"" >&2
  exit 1
fi

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
cd "$root"

# Nom court : minuscules, sans accents, mots séparés par des tirets, 5 mots au plus
slug="$(printf '%s' "$title" | LC_ALL=C.UTF-8 sed -e 's/[œŒ]/oe/g; s/[æÆ]/ae/g' \
  -e 'y/àâäáãåéèêëíìîïóòôöõúùûüýÿçñÀÂÄÁÃÅÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÝÇÑ/aaaaaaeeeeiiiiooooouuuuyycnAAAAAAEEEEIIIIOOOOOUUUUYCN/')"
slug="$(printf '%s' "$slug" | tr '[:upper:]' '[:lower:]' | LC_ALL=C sed -E 's/[^a-z0-9]+/-/g; s/^-+|-+$//g' | cut -d- -f1-5)"
[ -n "$slug" ] || { echo "Titre invalide." >&2; exit 1; }

last="$(find specs -maxdepth 1 -mindepth 1 -type d -name '[0-9][0-9][0-9]-*' 2>/dev/null | sed -E 's#^specs/([0-9]{3}).*#\1#' | sort | tail -1)"
num="$(printf '%03d' $((10#${last:-0} + 1)))"
name="${num}-${slug}"
dir="specs/${name}"
[ ! -e "$dir" ] || { echo "$dir existe déjà." >&2; exit 1; }

mkdir -p "$dir"
today="$(date +%Y-%m-%d)"
for t in spec plan tasks; do
  sed -e "s/\[NNN-nom-court\]/${name}/g" -e "s/\[AAAA-MM-JJ\]/${today}/g" -e "s/\[TITRE DE LA FONCTIONNALITÉ\]/${title//\//\\/}/g" \
    ".specify/templates/${t}-template.md" > "${dir}/${t}.md"
done

if [ "$branch" = 1 ] && git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  if [ -z "$(git status --porcelain)" ]; then
    git checkout -b "$name" >/dev/null 2>&1 && echo "Branche : $name"
  else
    echo "Modifications en cours : branche non créée (git checkout -b $name)."
  fi
fi

echo "Feature : $dir"
echo "Étape suivante : rédiger $dir/spec.md (quoi / pourquoi, sans technologie), voir AGENTS.md §4."
