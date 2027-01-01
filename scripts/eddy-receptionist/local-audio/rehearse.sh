#!/bin/sh
# Invoke with sh. Keep the compiled worker and the lab outside the website.
set -eu
cd "$(dirname "$0")"
[ "$(uname -s)" = Darwin ] && [ -x /usr/bin/sandbox-exec ] || {
  echo 'Requires macOS with local isolation. Stay in silent practice.' >&2
  exit 1
}
[ "$#" = 1 ] && [ "$1" = --fictional-only ] || {
  echo 'Use --fictional-only to run without a device or recording.' >&2
  exit 1
}
node_bin=$(command -v node)
work=$(mktemp -d /private/tmp/eddy-rehearsal.XXXXXXXX)
trap 'unlink "$work/render" 2>/dev/null || true; rmdir "$work"' EXIT
/usr/bin/clang -fobjc-arc -Wall -Werror -framework Foundation -framework AVFoundation render.m -o "$work/render"
policy='(version 1)(allow default)(deny network*)(deny mach-lookup)(deny file-write*)(deny device-microphone)'
/usr/bin/env -i PATH=/usr/bin:/bin /usr/bin/sandbox-exec -p "$policy" "$node_bin" --disable-warning=MODULE_TYPELESS_PACKAGE_JSON run.mjs "$work/render"
