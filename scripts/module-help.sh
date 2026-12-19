#!/bin/sh
# Dump what `lask` says about a module, for the site's module reference:
# the function list, each function's help, and the declared command words,
# as JSON, with the README and the module sources beside them.
#
# It runs on the host, not in the site's Node container, because it needs
# the lask binary: lask's own help is the reference, so nothing here parses
# Lask source.
#
#   sh scripts/module-help.sh <module checkout> <ref> <out dir> [<lask tag>]
#
# With a lask tag (v0.23.0), the help is asked of that release of lask,
# downloaded once into .module-help/bin/, not of the lask on PATH: a
# module version may need a newer lask than the one that builds the site
# (tools 0.11 writes Map<K, V>, which lask 0.23 reads first).
set -eu

src=$1
ref=$2
out=$3
lask_tag=${4:-}

if [ -n "$lask_tag" ]; then
  bin=$(pwd)/.module-help/bin/$lask_tag
  if [ ! -x "$bin/lask" ]; then
    case "$(uname -s)-$(uname -m)" in
      Linux-x86_64) target=linux-amd64 ;;
      Darwin-arm64) target=macos-arm64 ;;
      Darwin-x86_64) target=macos-amd64 ;;
      *) echo "module-help: no lask release for $(uname -s)-$(uname -m)" >&2; exit 1 ;;
    esac
    archive=lask-$lask_tag-$target.tar.gz
    url=https://github.com/lask-task-runner/lask/releases/download/$lask_tag
    dl=$(mktemp -d)
    curl -fsSL -o "$dl/$archive" "$url/$archive"
    # GitHub records each asset's sha256 as its digest. The API allows a
    # runner's shared address few calls without a token, so GITHUB_TOKEN,
    # when set, goes with the request (on curl's standard input, not its
    # command line).
    api=https://api.github.com/repos/lask-task-runner/lask/releases/tags/$lask_tag
    if [ -n "${GITHUB_TOKEN:-}" ]; then
      printf 'header = "Authorization: Bearer %s"\n' "$GITHUB_TOKEN" | curl -fsSL --retry 3 -K - -o "$dl/release.json" "$api"
    else
      curl -fsSL --retry 3 -o "$dl/release.json" "$api"
    fi
    sum=$(node -e 'const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); const a = r.assets.find((a) => a.name === process.argv[2]); console.log(a && a.digest ? a.digest.replace(/^sha256:/, "") : "")' "$dl/release.json" "$archive")
    if [ -z "$sum" ]; then
      echo "module-help: no digest for $archive" >&2
      exit 1
    fi
    (cd "$dl" && printf '%s  %s\n' "$sum" "$archive" > "$archive.sha256" && if command -v sha256sum >/dev/null; then sha256sum -c "$archive.sha256"; else shasum -a 256 -c "$archive.sha256"; fi) >/dev/null
    mkdir -p "$bin"
    tar -xzf "$dl/$archive" -C "$bin" lask
    rm -rf "$dl"
  fi
  PATH=$bin:$PATH
fi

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

# A module with dependencies of its own (tools 0.11 imports types and
# access) loads only once they are fetched into its cache. sync fetches
# the modules first and then pulls every image the module names, which
# the help does not need: an engine it cannot reach stops it after the
# modules. The lask check below says whether they loaded.
if [ -f lask.json ]; then
  DOCKER_HOST=unix:///nonexistent.sock LASK_CONTAINER_ENGINE=docker lask sync </dev/null >/dev/null 2>&1 || true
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
