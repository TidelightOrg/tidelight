import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = await readFile(new URL("../app/ui/notifications-center.tsx", import.meta.url), "utf8");
const inbox = source.slice(source.indexOf("export default function NotificationsCenter"));

test("the guest branch mounts neither the private feed nor the delivery form", () => {
  const guest = inbox.slice(0, inbox.indexOf("function validNotice"));
  assert.ok(guest.includes("props.signedIn ? <PrivateInbox"));
  assert.ok(guest.includes("/login?next=%2Fnotifications%3Fview%3Dsettings"));
  assert.doesNotMatch(guest, /fetch\(|<NotificationPreferences|unread.length/);
});

test("empty and unread counts require a successful, validated inbox response", () => {
  assert.match(inbox, /response.status === 401[\s\S]*!response.ok[\s\S]*Array.isArray\(data\?\.notifications\)[\s\S]*every\(validNotice\)[\s\S]*setState\("ready"\)/);
  assert.equal(inbox.match(/state === "ready" && <b>/g)?.length, 2);
  assert.ok(inbox.includes('if (!signal.aborted) setState("failed")'));
  assert.ok(inbox.includes("setAttempt(value => value + 1)"));
  assert.match(inbox, /notices.length \? <div>[\s\S]*No unread notifications\.[\s\S]*View all activity[\s\S]*No recent notifications\./);
});
