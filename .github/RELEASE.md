# Cockpit releases

Push a `monitor-vX.Y.Z` tag on a commit already on `main` with matching plugin and Cargo versions. The maintainer can also rerun **Cockpit Linux assets** on `main` with an existing tag.

GitHub-hosted runners build Linux x86_64 and ARM64. The release service checks the tag, commit and artifact names before requesting an Apple Silicon build in a separate private repository. Only that repository can schedule the Mac release runner. Public PR checks stay on GitHub-hosted runners.

The service publishes all three binaries and `SHA256SUMS` together on the public release page. A successful Linux workflow means the Linux files are ready. Publication can take several more minutes while the Mac is online. The service skips existing releases.

Starting with monitor 9.0.0, Intel Macs require a local build. Run `cargo build --locked --release --manifest-path packages/monitor/cockpit-rs/Cargo.toml` and set `COCKPIT_BIN` to the absolute path of the resulting `target/release/cockpit` binary.
