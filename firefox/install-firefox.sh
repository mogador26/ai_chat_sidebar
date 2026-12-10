#!/bin/sh
# Installe Firefox et geckodriver (paquets conda-forge, sans droits administrateur ni snap) dans $1
# (par défaut .firefox/), puis affiche les variables à exporter pour « npm run test:firefox ».
# Utile en local et sur les CI sans Firefox préinstallé (GitLab). Nécessite curl, tar et bzip2.
set -eu
PREFIX="$(cd "$(dirname "${1:-.firefox}")" && pwd)/$(basename "${1:-.firefox}")"
MM_VERSION="2.10.0-0"
mkdir -p "$PREFIX/mm"
if [ ! -x "$PREFIX/mm/bin/micromamba" ]; then
  curl -fsSL "https://conda.anaconda.org/conda-forge/linux-64/micromamba-${MM_VERSION}.tar.bz2" | tar -xj -C "$PREFIX/mm" bin/micromamba
fi
MAMBA_ROOT_PREFIX="$PREFIX/mm/root" "$PREFIX/mm/bin/micromamba" create -y -q -p "$PREFIX/env" -c conda-forge firefox geckodriver
"$PREFIX/env/bin/firefox" --version
"$PREFIX/env/bin/geckodriver" --version | head -1
echo "export FIREFOX_BIN=$PREFIX/env/bin/firefox"
echo "export GECKODRIVER=$PREFIX/env/bin/geckodriver"
