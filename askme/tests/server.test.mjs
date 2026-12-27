// askme MCP 协议测试。
// 用真实 MCP 客户端验证工具、资源、校验和同回合去重。
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const pluginRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const serverPath = join(pluginRoot, "dist", "server.mjs");
const CARD_URI = "ui://askme/card.html";
const CARD_MIME = "text/html;profile=mcp-app";

let client;

before(async () => {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [serverPath],
    stderr: "pipe",
  });
  client = new Client(
    { name: "askme-tests", version: "0.0.0" },
    { capabilities: {} },
  );
  await client.connect(transport);
});

after(async () => {
  await client?.close();
});

const validForm = {
  title: "第 1 轮：触发与形态",
  description: "请选择后提交",
  questions: [
    {
      id: "q1",
      title: "触发入口",
      detail: "你希望怎么触发？",
      type: "single",
      options: [
        { label: "两者都要", description: "独立技能 + grilling 委托", recommended: true },
        { label: "只加独立技能" },
      ],
      allowOther: true,
      required: true,
    },
    {
      id: "q2",
      title: "需要哪些控件",
      type: "multi",
      options: [
        { label: "单选", recommended: true },
        { label: "多选", recommended: true },
        { label: "短文本" },
        { label: "长文本" },
      ],
      allowOther: true,
    },
    {
      id: "q3",
      title: "补充说明",
      type: "textarea",
      placeholder: "可以写你的想法",
      maxLength: 4000,
    },
  ],
};

test("tools/list exposes one model-visible inline tool with a valid schema", async () => {
  const { tools } = await client.listTools();
  assert.equal(tools.length, 1);

  const tool = tools[0];
  assert.equal(tool.name, "askme_form");
  assert.match(tool.description, /AskUserQuestion/);
  assert.match(tool.description, /last action/i);
  assert.match(tool.description, /UI layer/i);
  assert.match(tool.description, /does not decide/i);
  assert.match(tool.description, /up to 30/i);
  assert.match(tool.description, /at most once per turn/i);
  assert.doesNotMatch(tool.description, /entire frontier|4-5|do not shrink/i);
  assert.equal(tool._meta?.ui?.resourceUri, CARD_URI);
  assert.equal(tool._meta?.ui?.preferredDisplayMode, "inline");
  assert.equal(tool._meta?.ui?.showInline, true);
  assert.ok(tool._meta?.ui?.visibility?.includes("model"));
  assert.equal(tool._meta?.["anthropic/alwaysLoad"], true);

  assert.equal(tool.inputSchema.type, "object");
  assert.deepEqual(tool.inputSchema.required, ["title", "questions"]);
  assert.equal(tool.inputSchema.properties.questions.minItems, 1);
  assert.equal(tool.inputSchema.properties.questions.maxItems, 30);

  const questionProps = tool.inputSchema.properties.questions.items.properties;
  assert.equal(questionProps.suggestion, undefined);
  assert.match(questionProps.options.description, /Required for those types/i);
  assert.match(questionProps.options.description, /recommended: true/);
  assert.match(questionProps.placeholder.description, /Text types only/i);
  assert.match(tool.description, /require options/i);
});

test("resources/list advertises the card as an MCP App HTML resource", async () => {
  const { resources } = await client.listResources();
  const card = resources.find((resource) => resource.uri === CARD_URI);
  assert.ok(card, "card resource is listed");
  assert.equal(card.mimeType, CARD_MIME);
});

test("resources/read returns self-contained HTML as text", async () => {
  const { contents } = await client.readResource({ uri: CARD_URI });
  assert.equal(contents.length, 1);
  const content = contents[0];
  assert.equal(content.uri, CARD_URI);
  assert.equal(content.mimeType, CARD_MIME);
  assert.equal(typeof content.text, "string");
  assert.ok(content.text.length > 1000, "card HTML is present");
  assert.match(content.text, /window\.zcode/);
  assert.match(content.text, /sendFollowUpMessage/);
  assert.doesNotMatch(content.text, /https?:\/\//, "card must not reference external resources");
  assert.doesNotMatch(content.text, /\beval\s*\(/, "card must not call eval");
  assert.doesNotMatch(content.text, /\bnew Function\b/, "card must not build functions from strings");
});

test("card resource does not request background retention", async () => {
  const { resources } = await client.listResources();
  const card = resources.find((resource) => resource.uri === CARD_URI);
  assert.notEqual(card._meta?.ui?.backgroundRetention, true);

  const { contents } = await client.readResource({ uri: CARD_URI });
  assert.notEqual(contents[0]._meta?.ui?.backgroundRetention, true);
});

test("tools/call accepts a valid form and tells the model to end its turn", async () => {
  const result = await client.callTool({ name: "askme_form", arguments: validForm });
  assert.notEqual(result.isError, true);
  assert.equal(result.content[0].type, "text");
  assert.match(result.content[0].text, /Form displayed with 3 questions/i);
  assert.match(result.content[0].text, /end your turn/i);
  assert.match(result.content[0].text, /do not repeat this form/i);
  assert.match(result.content[0].text, /new turn/i);
  assert.equal(result.structuredContent.form.title, validForm.title);
  assert.equal(result.structuredContent.form.questions.length, 3);
  assert.equal(result.structuredContent.form.questions[2].placeholder, "可以写你的想法");
});

test("tools/call ignores an identical form repeated in the same turn", async () => {
  const meta = { session_id: "sess_dedupe", turn_id: "turn_dedupe_same" };
  const first = await client.callTool({ name: "askme_form", arguments: validForm, _meta: meta });
  assert.notEqual(first.isError, true);

  const second = await client.callTool({ name: "askme_form", arguments: validForm, _meta: meta });
  assert.equal(second.isError, true);
  assert.match(second.content[0].text, /重复表单已忽略/);
  assert.match(second.content[0].text, /不要再次发送同一张表单/);
  assert.equal(second.structuredContent?.form, undefined);
});

test("tools/call allows a different form in the same turn and the same form in a new turn", async () => {
  const meta = { session_id: "sess_dedupe", turn_id: "turn_dedupe_scope" };
  const first = await client.callTool({ name: "askme_form", arguments: validForm, _meta: meta });
  assert.notEqual(first.isError, true);

  const changedForm = { ...validForm, title: validForm.title + "（补充）" };
  const different = await client.callTool({ name: "askme_form", arguments: changedForm, _meta: meta });
  assert.notEqual(different.isError, true);

  const nextTurn = await client.callTool({
    name: "askme_form",
    arguments: validForm,
    _meta: { session_id: "sess_dedupe", turn_id: "turn_dedupe_next" },
  });
  assert.notEqual(nextTurn.isError, true);
});

test("tools/call does not deduplicate when the host sends no turn id", async () => {
  const first = await client.callTool({ name: "askme_form", arguments: validForm });
  assert.notEqual(first.isError, true);
  const second = await client.callTool({ name: "askme_form", arguments: validForm });
  assert.notEqual(second.isError, true);
});

test("tools/call reads the turn id from the nested ZCode request context", async () => {
  const meta = {
    "com.zcode/request-context": {
      session_id: "sess_nested",
      turn_id: "turn_nested",
    },
  };
  const first = await client.callTool({ name: "askme_form", arguments: validForm, _meta: meta });
  assert.notEqual(first.isError, true);
  const second = await client.callTool({ name: "askme_form", arguments: validForm, _meta: meta });
  assert.equal(second.isError, true);
  assert.match(second.content[0].text, /重复表单已忽略/);
});

test("tools/call rejects more than 30 questions and asks the model to split", async () => {
  const questions = Array.from({ length: 31 }, (_, index) => ({
    id: `q${index + 1}`,
    title: `问题 ${index + 1}`,
    type: "text",
  }));
  const result = await client.callTool({
    name: "askme_form",
    arguments: { title: "Too many", questions },
  });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /30/);
  assert.match(result.content[0].text, /split/i);
});

test("tools/call rejects duplicate question ids", async () => {
  const result = await client.callTool({
    name: "askme_form",
    arguments: {
      title: "Duplicate ids",
      questions: [
        { id: "same", title: "A", type: "text" },
        { id: "same", title: "B", type: "text" },
      ],
    },
  });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /duplicate/i);
  assert.ok(Array.isArray(result.structuredContent?.errors));
  assert.ok(result.structuredContent.errors.some((error) => /duplicate/i.test(error)));
});

test("tools/call rejects reserved question ids", async () => {
  for (const id of ["__proto__", "constructor", "prototype"]) {
    const result = await client.callTool({
      name: "askme_form",
      arguments: {
        title: "Reserved id",
        questions: [{ id, title: "Question", type: "text" }],
      },
    });
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /reserved/i);
  }
});

test("tools/call rejects the reserved __other__ option label", async () => {
  const result = await client.callTool({
    name: "askme_form",
    arguments: {
      title: "Reserved label",
      questions: [
        {
          id: "q1",
          title: "Pick one",
          type: "single",
          options: [{ label: "__other__" }, { label: "B" }],
        },
      ],
    },
  });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /__other__/);
});

test("tools/call rejects a choice question without options", async () => {
  const result = await client.callTool({
    name: "askme_form",
    arguments: {
      title: "Missing options",
      questions: [{ id: "q1", title: "Pick one", type: "single" }],
    },
  });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /options/i);
  assert.match(result.content[0].text, /Put every choice in options/);
  assert.match(result.content[0].text, /placeholder is only for text\/textarea/);
});

test("tools/call suppresses an identical invalid call repeated in the same turn", async () => {
  const meta = { session_id: "sess_invalid", turn_id: "turn_invalid_same" };
  const args = {
    title: "Missing options",
    questions: [{ id: "q1", title: "Pick one", type: "single", placeholder: "A" }],
  };

  const first = await client.callTool({ name: "askme_form", arguments: args, _meta: meta });
  assert.equal(first.isError, true);
  assert.match(first.content[0].text, /Invalid askme_form input/);
  assert.match(first.content[0].text, /requires options/);

  const second = await client.callTool({ name: "askme_form", arguments: args, _meta: meta });
  assert.equal(second.isError, true);
  assert.match(second.content[0].text, /重复的无效表单已忽略/);
  assert.match(second.content[0].text, /requires options/);
  assert.equal(second.structuredContent?.duplicate, true);

  const fixed = {
    title: "Missing options",
    questions: [
      {
        id: "q1",
        title: "Pick one",
        type: "single",
        options: [{ label: "A" }, { label: "B" }],
      },
    ],
  };
  const third = await client.callTool({ name: "askme_form", arguments: fixed, _meta: meta });
  assert.notEqual(third.isError, true);
});

test("tools/call rejects an unknown question type", async () => {
  const result = await client.callTool({
    name: "askme_form",
    arguments: {
      title: "Bad type",
      questions: [{ id: "q1", title: "Pick one", type: "slider" }],
    },
  });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /type/i);
});

test("tools/call normalizes multiple recommendations on a single-choice question", async () => {
  const form = {
    title: "Recommendations",
    questions: [
      {
        id: "q1",
        title: "Pick one",
        type: "single",
        options: [
          { label: "A", recommended: true },
          { label: "B", recommended: true },
        ],
      },
    ],
  };
  const result = await client.callTool({ name: "askme_form", arguments: form });
  assert.notEqual(result.isError, true);
  assert.match(result.content[0].text, /recommended/i);
  assert.match(result.content[0].text, /first/i);
});

test("tools/call rejects an unknown tool", async () => {
  await assert.rejects(
    () => client.callTool({ name: "not_a_tool", arguments: {} }),
    /not found|unknown|method/i,
  );
});
