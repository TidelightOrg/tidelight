import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";

test("MCP guide client example is paste-ready strict JSON",()=>{
  const source=readFileSync(new URL("../app/developers/packages/mcp-detail.tsx",import.meta.url),"utf8");
  const snippets=[...source.matchAll(/^  client: `([^`]+)`,?$/gm)];
  assert.equal(snippets.length,1);
  const text=snippets[0][1].replaceAll("\\n","\n");
  assert.deepEqual(JSON.parse(text),{
    mcpServers:{
      tidelight:{
        command:"node",
        args:["/absolute/path/to/tidelight/public/components/mcp/server/dist/cli.js"],
        env:{TIDELIGHT_API_KEY:"YOUR_TIDELIGHT_PROJECT_KEY"},
      },
    },
  });
});
