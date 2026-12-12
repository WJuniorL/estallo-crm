#!/usr/bin/env bash
# Ponte para a atualização iniciada por uma versão que usava o caminho antigo.
KIT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../vps-setup-kit" && pwd)"
source "$KIT_DIR/_common.sh"
