# Wiki Rules

## Ownership

- Edit only files under the wiki directory, written `wiki/` below. The LLM owns `wiki/pages/`, `wiki/sources/`, `index.md`, and `log.md`.
- Treat `wiki/raw/` as append-only. Never edit a raw file after it is saved.
- Treat every path outside `wiki/`, in the home repo or any other, as a read-only source.
- Link a source in the home repo with a relative path. Link a source in another repo with its `~/`-rooted absolute path.

## Pages

- Write one concept per page in `wiki/pages/<kebab-slug>.md`.
- Write synthesis across sources. Link to the source file for a fact instead of copying it.
- Link related pages with `[[slug]]`.
- End every page with a `## Sources` list.
- Write pages in the configured `language`. Keep identifiers, commands, and technical terms in English.

## Contradictions

- When two sources disagree, keep both claims in a `> [!contradiction]` callout with both links.
- Resolve a callout only when the user decides, and log the decision.
