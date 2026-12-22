# Cockpit releases

Push a `monitor-vX.Y.Z` tag on a commit already on `main` with matching plugin and Cargo versions. The maintainer can also rerun **Cockpit Linux assets** on `main` with an existing tag.

GitHub sends no `push` event when one push carries more than three tags, so a coordinated release of four or more plugins does not start the workflow (seen on 8.2.0 and 8.2.1, 2026-10-19). After such a release, run `gh release view monitor-v<version>`. When the release is missing and no workflow run is in progress, run `gh workflow run cockpit-release.yml --ref main -f tag=monitor-v<version>`, then wait for the three `cockpit-*` binaries and `SHA256SUMS`. Until they are published, a user who updates has no working cockpit hooks.

GitHub-hosted runners build Linux x86_64 and ARM64. The release service checks the tag, commit and artifact names before requesting an Apple Silicon build in a separate private repository. Only that repository can schedule the Mac release runner. Public PR checks stay on GitHub-hosted runners.

The service publishes all three binaries and `SHA256SUMS` together on the public release page. A successful Linux workflow means the Linux files are ready. Publication can take several more minutes while the Mac is online. The service skips existing releases.

Starting with monitor 9.0.0, Intel Macs require a local build. Run `cargo build --locked --release --manifest-path packages/monitor/cockpit-rs/Cargo.toml` and set `COCKPIT_BIN` to the absolute path of the resulting `target/release/cockpit` binary.
