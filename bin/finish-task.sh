#!/usr/bin/env bash
# Task authoring: fill the expected test names, pin the digests, self-check the oracle.
#   bin/finish-task.sh tasks/<id>
set -euo pipefail
d="${1%/}"
node bin/test-names.mjs "$d" existing --write >/dev/null
node bin/test-names.mjs "$d" hidden --write >/dev/null
node bin/pin-task.mjs "$d" --write >/dev/null
node bin/check-oracle.mjs --task "$(basename "$d")"
