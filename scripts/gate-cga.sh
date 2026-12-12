#!/bin/sh
# Optional independent replay, using a local CLI installation. No setup or agent invocation.
set -eu
test "$(rust-anything --version)" = "rust-anything 5.3.1"
root=$(git rev-parse --show-toplevel)
cd "$root"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
git archive 5b4f58536ff1f11740fb7a7e30dec83afa519537 src workers package.json tsconfig.json | tar -xf - -C "$tmp"
cd "$tmp"
rust-anything analyze . --lang ts --include 'src/**' --include 'workers/**'
rust-anything bridge . src/lib/apps/dialer/dither.ts --kind wasm --name palette-rs --force \
  --keep ditherToIndices --keep encodeIndexedPng --keep fitDimensions --keep bytesToBase64
rust-anything record rust/palette-rs --count 300
cd rust/palette-rs
printf '\n[dependencies.cga]\npath = "%s/crates/cga"\n' "$root" >> Cargo.toml
cat > src/port.rs <<'RS'
#![forbid(unsafe_code)]

pub fn nearest_cga(r: f64, g: f64, b: f64) -> Result<f64, String> {
    Ok(cga::nearest(r, g, b).into())
}
RS
cargo generate-lockfile
rust-anything gate .
