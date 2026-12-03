# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Q, a solo developer and former graphic designer and photographer, who runs coding agents across many repos. After a session they run `/mimir:reflection` and decide which of 5 to 30 proposals become durable: a check, a review rule, a note, a decision record, a backlog item, or a wiki page. They read every item, at a desk on the main screen, by day or late at night.

## Product Purpose

mimir keeps what a session learned after the session ends. Two skills write durable knowledge: `wiki` keeps a cross-repo knowledge wiki in one home repo, and `reflection` reviews a session and proposes where each lesson goes. Success is that every line mimir writes is one Q approved, and that the next session avoids the same mistake.

## Positioning

The agent proposes; Q decides. Nothing reaches a rule file, a wiki page, or a check without Q's approval, item by item. Each proposal carries the session quote that justifies it, so a decision rests on evidence, not on the agent's summary.

## Operating Context

- Runs inside Claude Code, Codex, or OpenCode; the review page is a local Bun server on `127.0.0.1` opened in Q's default browser.
- One review every few sessions; 5 to 30 items; each item has a verbatim quote (often code, backticks, or a diff), an optional kind (mechanical or judgement), a reason, and one to three writes (path, action, text).
- Groups: Keep, Delete, Drop, Missed. Audit mode shows Delete only.

## Capabilities and Constraints

- Plain HTML, CSS, and JavaScript with no framework and no build step; no runtime npm dependencies.
- CSP `default-src 'self'`: no font host, no inline script or style; fonts are self-hosted OFL files or system stacks.
- All session text renders as literal text, never as HTML or Markdown.
- Light and dark both matter: Q reviews by day and late at night.

## Brand Commitments

- mimir has no visual identity yet, and it must not borrow monitor's Night Flight cockpit look.
- Avoid: a PR diff tool's dense grey review tables, and a to-do app's checkmarks, progress bars, and gamified inbox clearing.

## Product Principles

1. Evidence before verdict: the quote sits next to the proposal it justifies.
2. A decision is a judgement, not a chore: no streaks, no clearing animation, no "inbox zero".
3. Nothing lands unapproved: an undecided item blocks Apply, and the result of every write is shown back.
