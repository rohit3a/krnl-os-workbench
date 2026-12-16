#!/usr/bin/env bash
# The default job: the verify skill's dogfood journey. A job branch replaces this folder.
set -euo pipefail
. "$WB_HOME/lib/wb.sh"
wb_verify_setup
node "$V" dogfood
