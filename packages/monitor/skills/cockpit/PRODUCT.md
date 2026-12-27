# Product

## Register

product

## Users

People running several Claude Code, Codex and OpenCode agents across projects at once. The cockpit sits on a second screen. They look over to answer three questions: does anything need me, what is each agent doing, and what did it just do. The defining moment is `needs_your_call`, when an agent hands over a choice.

## Product Purpose

Cockpit looks forward; the usage dashboard looks back. Success means a person can tell in two seconds whether a session needs them, read a long transcript in a minute, open one step in detail without losing their place, and answer a call without leaving the page.

## Brand Personality

The view from an aircraft window above the clouds: calm, clear, in daylight or at night. The agents fly. The person looks up when something rises toward them.

## Anti-references

- **Cheap sci-fi.** No HUD frames, scanlines, neon, fake telemetry or uppercase stencil labels.
- **Generic dark SaaS.** No neutral near-black with one flat blue accent.
- **The terminal, again.** A transcript that prints every tool call at the same weight is what this page exists to replace.

## Design Principles

1. **Height is need.** The more a thing needs the person, the higher it sits.
2. **Orange is your turn.** No other state, button or decoration uses it.
3. **Gist first, detail on request.** The default view is the prompt, one line for the work, and the reply. Each deeper level is one action away.
4. **Say what happened.** "Edited 3 files, ran 6 commands" comes before a list of tool names.
5. **The sky stays behind the words.** Text sits on opaque surfaces, and the sky has a switch.

## Accessibility & Inclusion

Body and label text meets WCAG AA in both themes, which `scripts/style-contrast.test.ts` checks. State never relies on colour alone: it also has a mark shape, a word and a position. Keyboard focus has a 2px outline. Reduced motion holds the sky to one still frame and removes transitions. The typeface, Atkinson Hyperlegible, separates easily confused letters and digits.
