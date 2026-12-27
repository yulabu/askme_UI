---
name: askme
description: Ask the user with an interactive inline form. Use this whenever you need one or more clarifying answers, especially for multi-question rounds, mixed option/text answers, or when you have recommended answers.
when_to_use: Before a decision that depends on the user's preference, during a grilling/interview round, or whenever the built-in AskUserQuestion would require more than one short question.
---

# askme

Use the `askme_form` MCP tool to render a form inline in the conversation. The user's submission arrives as a new user message starting with `表单回答 ·` and starts the next turn.

## Prefer this over AskUserQuestion

When `askme_form` is available, use it for every clarification round instead of `AskUserQuestion`. Keep the host's built-in flows for permission confirmations, plan approval, and other forced interactions.

## Rules

- This plugin is a UI layer: it renders the questions you provide and does not decide which questions to ask or how many. Follow the active interview skill (for grilling, the grilling skill) for question selection.
- Put the questions you want to ask in one form. The card can render up to 30 questions; split only if you have more than 30.
- The example below shows the shape, not a target question count.
- Put your prose and analysis in a normal message before the tool call. The form carries only the title, description, and questions.
- Call `askme_form` as the **last action** of your turn, then end your turn. Do not answer your own questions or guess the user's answers.
- Call `askme_form` at most once per turn for the same form. Repeating the same form in the same turn returns an error and does not render a second card. If the user reports that the form did not load, wait for their next message (a new turn) and call again with the same questions; do not fall back to plain text unless it fails a second time.
- Types:
  - `single`: one choice; `options` is required (2-12 choices).
  - `multi`: several choices; `options` is required (2-12 choices).
  - `text`: one-line answer; optional `placeholder` hint.
  - `textarea`: multi-line answer; optional `placeholder` hint.
- Set `allowOther: true` (the default) unless the option set is exhaustive and closed.
- Mark recommendations with `recommended: true` inside the chosen option. At most one recommended option on a `single` question; any number on a `multi` question. Never put choices or recommended labels in `placeholder`; for `text` / `textarea`, `placeholder` is only a hint and never prefills an answer.
- Set `required: true` only for questions that truly block progress. The user may still submit a partial form; unanswered questions are marked `（未回答）`.
- Keep `title` short and one-line; put context in `detail`. Question `id` values must be unique and match `[A-Za-z0-9_-]{1,32}`.
- Do not repeat the full question text in your prose; the form already shows it.
- If the user answers in prose instead of the form, use that answer and continue. Do not force them back to the form.

## Example

```json
{
  "title": "第 1 轮：触发与形态",
  "description": "请选择后提交",
  "questions": [
    {
      "id": "trigger",
      "title": "触发入口",
      "detail": "你希望 /grill-me 原样触发就出表单，还是接受一个新命令？",
      "type": "single",
      "options": [
        { "label": "两者都要", "description": "独立技能 + grilling 委托", "recommended": true },
        { "label": "只加独立技能" }
      ],
      "allowOther": true,
      "required": true
    },
    {
      "id": "controls",
      "title": "需要哪些控件",
      "type": "multi",
      "options": [
        { "label": "单选", "recommended": true },
        { "label": "多选", "recommended": true },
        { "label": "短文本" },
        { "label": "长文本" }
      ]
    },
    {
      "id": "notes",
      "title": "补充说明",
      "type": "textarea",
      "placeholder": "可以写你的想法",
      "maxLength": 4000
    }
  ]
}
```

## After submission

- The user message starts with `表单回答 · <form title>`.
- Each question is one line: `1. <question title> → <answer>`.
- Multi-choice answers are separated by `、`; an "Other" answer is written as `其他：<text>`.
- Long answers may continue on indented lines.
- `（未回答）` means the user skipped that question. Do not invent an answer.

## Failure handling

- If `askme_form` returns `isError: true`, read the validation message, fix that exact field and retry once. Do not resend the identical call and do not invent a form.
- If the user reports that the form did not render, call `askme_form` again with the same questions in the next turn. The new turn resets duplicate suppression. Use plain text only if the form fails again.
- If submission fails because the session is busy, read-only, or the user cancelled the host confirmation, the card stays editable and shows the error; ask the user to retry.
