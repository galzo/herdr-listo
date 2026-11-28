// herdr-core/: running hc / herdr-app (one error rule) and reading `herdr-app ls`.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { execJson, execText } from "../src/herdr-core/exec.ts";
import { parseLs } from "../src/herdr-core/herdrApp.ts";

const sh = (script: string) => ["-c", script];

describe("execText / execJson", () => {
  test("stdout on success; execJson parses it (unchecked)", async () => {
    assert.equal(await execText("sh", sh("echo hi"), process.env), "hi\n");
    assert.deepEqual(await execJson("sh", sh(`echo '{"a":1}'`), process.env), { a: 1 });
  });

  test("a failure is one line: JSON error, else stderr, else stdout, else the fallback", async () => {
    const cases: [string, string][] = [
      [`echo '{"error":"no such tab"}'; exit 1`, "no such tab"],
      ["echo 'first\nsecond' >&2; exit 1", "first"],
      ["echo out; exit 1", "out"],
      ["exit 1", "fell back"],
    ];
    for (const [script, want] of cases) await assert.rejects(execText("sh", sh(script), process.env, "fell back"), (e: Error) => e.message === want, script);
  });

  test("execJson refuses output that isn't JSON", async () => {
    await assert.rejects(execJson("sh", sh("echo nope"), process.env), /sh -c printed something unexpected/);
  });
});

describe("parseLs", () => {
  test("spaces → active flag and tabs (id, name); missing lists are empty", () => {
    const raw = { spaces: [{ id: "s1", active: true, tabs: [{ id: "tb1", name: "A", extra: 1 }] }, { id: "s2" }] };
    assert.deepEqual(parseLs(raw), [
      { active: true, tabs: [{ id: "tb1", name: "A" }] },
      { active: false, tabs: [] },
    ]);
    assert.deepEqual(parseLs({}), []);
  });

  test("anything else is refused", () => {
    for (const raw of [null, [], { spaces: {} }, { spaces: [3] }, { spaces: [{ tabs: [{ id: 1, name: "x" }] }] }])
      assert.throws(() => parseLs(raw), /herdr-app ls printed something unexpected/, JSON.stringify(raw));
  });
});
