#!/bin/sh
# Dump what `lask` says about a module, for the site's module reference:
# the function list, each function's help, and the declared command words,
# as JSON, with the README and the module sources beside them.
#
# It runs on the host, not in the site's Node container, because it needs
# the lask binary: lask's own help is the reference, so nothing here parses
# Lask source.
#
#   sh scripts/module-help.sh <module checkout> <ref> <out dir>
set -eu

src=$1
ref=$2
out=$3

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

git -C "$src" archive "$ref" | tar -x -C "$tmp"

rm -rf "$out"
mkdir -p "$out/functions"
cp "$tmp/README.md" "$out/README.md"
mkdir -p "$out/lib"
cp "$tmp"/lib/*.lask "$out/lib/"

out=$(cd "$out" && pwd)

# Run from the module's root, so the help names its files relative to it
# (lib/python.lask), as they are in the repository. The JSON listing is
# the last line; the option help comes first.
cd "$tmp"

# A module with dependencies of its own (tools 0.11 imports types) loads
# only once they are fetched into its cache.
if [ -f lask.json ]; then
  lask sync </dev/null >/dev/null
fi

# A module this lask cannot load gives no listing, and the usage text the
# pipes below keep would only fail later, as JSON that does not parse.
# Fail here instead, with lask's own diagnostics.
lask check </dev/null

# lask 0.17 names the option --output; earlier releases call it --format.
if lask run --output json --help </dev/null >/dev/null 2>&1; then
  json="--output json"
else
  json="--format json"
fi

lask run $json --help </dev/null | tail -n 1 > "$out/functions.json"
lask cmd $json --help </dev/null | tail -n 1 > "$out/commands.json"

# One help document per function in the listing, a function of a
# namespace the module re-exports under its qualified name (python.env).
grep -o '"name":"[a-z_][a-z0-9_.]*"' "$out/functions.json" | cut -d'"' -f4 | while read -r fn; do
  lask run $json "$fn" --help </dev/null | tail -n 1 > "$out/functions/$fn.json"
done

printf '%s\n' "$ref" > "$out/ref"
echo "module-help: $(ls "$out/functions" | wc -l | tr -d ' ') functions at $ref"
