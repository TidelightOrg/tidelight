import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Research Room shows streamed progress without inventing completed steps", async () => {
  const [css, component] = await Promise.all([
    readFile(new URL("../app/flow/flow.css", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/agent-flow-desk.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(component, /const shownStages = stages\.length \? stages : result\?\.trace/);
  assert.match(component, /const activeStage = .*\.find\(\(stage\) => stage\.status === "running"\)/);
  assert.match(component, /className="flow-room-progress" role="status"/);
  assert.match(component, /aria-expanded=\{activityOpen\} aria-controls="flow-room-checkpoints"/);
  assert.match(component, /id="flow-room-checkpoints" className="flow-trace" hidden=\{!activityOpen\}/);
  assert.match(component, /stage\.status === "running" && !busy \? "blocked" : stage\.status/);
  assert.match(css, /\.flow-room \[hidden\]\{display:none!important\}/);
  assert.match(css, /\.flow-room-progress\{[^}]*font:13px\/1\.5/);
});

test("Clearing a guest research result also clears the visible transcript and progress", async () => {
  const desk = await readFile(new URL("../app/ui/agent-flow-desk.tsx", import.meta.url), "utf8");
  const clear = desk.slice(desk.indexOf("function clearGuestResearch()"), desk.indexOf("function startNewResearch()"));
  for (const call of ['if (busy) return', 'clearJudgeResult()', 'setQuestion("")', 'setAskedQuestion("")', 'setStages([])', 'setActivityOpen(false)', 'setResult(null)', 'setClearError(!cleared)']) {
    assert.ok(clear.includes(call), `Guest clear is missing ${call}`);
  }
  assert.match(desk, /onClick=\{clearGuestResearch\} disabled=\{busy\}/);
});
