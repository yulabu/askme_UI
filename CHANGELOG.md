# Changelog

All notable changes to this project are recorded here. Versions follow the plugin
manifest version in `askme/.zcode-plugin/plugin.json`.

## 0.3.6 — 2026-12-28 — stop retaining hidden form pages

- Removed `_meta.ui.backgroundRetention: true` from the card resource. The host
  kept every hidden or submitted inline form page alive as its own webview
  renderer process (~85-110 MB each), and repeated visibility changes made it
  toggle background execution, acquire the screenshot-activity lease, and pump
  captures; one session logged 31,491 toggles in five minutes and held the main
  renderer near 43% CPU.
- Hidden cards are now suspended and reclaimed by the host like ordinary inline
  pages. Draft and submitted state still restore from widget state when the card
  is shown again; returning after a recycle can briefly show the loading label.
- Replaced the retention metadata test with a guard that the card never requests
  background retention; 18 server + 24 UI tests.

## 0.3.5 — 2026-12-27 — clearer tool schema, options required for choices

- The tool schema now documents every field and states that `single` and `multi`
  require `options` (2-12 choices), with `recommended: true` placed inside the
  chosen option. The redundant `suggestion` field was removed; text hints use
  `placeholder`.
- Validation errors for missing options now show the expected `options` shape and
  explain that `placeholder` is only for text questions. Repeating the exact
  same invalid call within one turn returns a duplicate-invalid error instead of
  repeating the full detail; a corrected call still succeeds.
- Server tests: 18 (schema fields and duplicate-invalid guard); UI tests: 24.

## 0.3.4 — 2026-12-02 — retained inline card

- The card resource now sets `_meta.ui.backgroundRetention: true` on both
  `resources/list` and `resources/read`. ZCode keeps the inline sandbox parked
  when the comment feature or a session/view switch hides it, so returning to
  the form reuses the live card instead of rebuilding it behind a loading page.
- Added a server test for the resource metadata; 17 server + 24 UI tests.

## 0.3.3 — 2026-11-30 — same-turn duplicate form suppression

- The server reads the host's `turn_id` from the tool-call metadata and remembers
  which form signatures were already shown in that turn.
- An identical `askme_form` call in the same turn now returns `isError` without
  `structuredContent.form`, so the host does not mount a second card. Different
  forms, new turns, and calls without a `turn_id` are still allowed.
- The success result and the plugin skill now tell the model not to repeat the
  form in the same turn. If the user reports that the form did not load, the
  model re-asks in the next turn instead of falling back to plain text.
- Server tests: 16 (same-turn duplicate, new-turn and different-form allow,
  missing turn id, nested request context); UI tests: 24.

## 0.3.2 — 2026-11-27 — UI-only, third-party grilling restored

- Reverted the third-party `grilling` skill to its original content; askme no
  longer edits another plugin's skill.
- askme is now explicitly a UI layer: it renders the questions the agent already
  decided to ask and does not decide which questions or how many.
- Removed the "entire frontier / do not shrink to 4-5 / recommendations are not
  answers" policy text from the tool description and plugin skill.
- Raised the form capacity from 8 to 30 questions so a large grilling round fits
  in one card; the grilling skill and the user's global rule decide the actual
  question set.

## 0.3.1 — 2026-11-27 — grilling round sizing

- The form's 1-8 limit and the "one form per round / split larger rounds" wording
  made the model pre-trim grilling rounds to 4-5 questions. The tool description,
  the plugin skill, and the grilling delegation now require the entire frontier:
  one question per decision, up to 8; do not merge decisions or shrink to 4-5;
  split only when the frontier exceeds 8. Recommendations are not answers.

## 0.3.0 — 2026-11-24 — user-message mode

- Return to the original grill-me cadence: `askme_form` returns immediately, the
  agent ends its turn, and the card stays in the conversation.
- Submitting calls `window.zcode.sendFollowUpMessage`; after the host's editable
  confirmation dialog, the answers become a **new user message** and start the
  next turn.
- Removed `askme_wait` and `askme_submit`; the async model no longer needs a
  blocking app-only tool.
- Kept the 0.2.2 focus fix (widget-state notifications no longer re-render the
  whole card while typing), the late-tool-input fallback, theme handling, and
  the 16 KiB draft budget.
- No global `~/.zcode/AGENTS.md` preference is written; the plugin works through
  its own tool description, skill, and the `/grill-me` delegation.
- The host confirmation dialog is unavoidable for true user-message semantics;
  it is a host safety check, not a plugin bug.

## 0.2.2 — 2026-11-24 — no-dialog tool-result mode (tagged `v0.2.2-tool-result`)

- Kept the form + wait architecture but stopped re-rendering the whole card on
  widget-state saves, so typing keeps focus and content.
- Added a regression test that pauses longer than the draft-save debounce while
  typing.
- Preserved as the no-confirmation alternative; answers are tool results in the
  same turn, not user messages.

## 0.2.1 — 2026-11-24 — form + wait split

- Split form rendering from waiting: `askme_form` returns immediately with a
  `formId`, then `askme_wait` blocks until the card calls `askme_submit`.
- Fixed the "正在加载插件界面" deadlock caused by a self-blocking `askme_form`.
- Added a 10-minute MCP timeout and progress heartbeat for the wait.

## 0.2.0 — 2026-11-24 — blocking submission (experimental)

- Replaced `sendFollowUpMessage` with an app-only `askme_submit` and a blocking
  `askme_form`, to avoid the host confirmation dialog.
- This exposed the host's UI-loading order: the card is not loaded until the
  tool call returns, so a self-blocking form deadlocks.

## 0.1.1 — 2026-11-24 — late tool input fix

- Subscribe to host updates before reading `toolInput`; wait for the async
  `ui/notifications/tool-input` instead of failing immediately.
- Fall back to `toolOutput.form`; show an error only after a timeout.

## 0.1.0 — 2026-11-24 — initial release

- Inline MCP App form card with single choice, multi choice, short text and long
  text, "Other" input, recommended answers, accept-all, required hints, partial
  submission, read-only collapse, draft persistence, theme support.
- `sendFollowUpMessage` submission, formatting contract, local marketplace
  packaging, server protocol tests, and Playwright UI tests.
