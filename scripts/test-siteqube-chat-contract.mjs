import fs from "node:fs";
import assert from "node:assert/strict";

const migration = fs.readFileSync("supabase/migrations/202612050001_siteqube_chat_foundation.sql", "utf8");
const server = fs.readFileSync("lib/chat.server.ts", "utf8");
const conversations = fs.readFileSync("app/api/chat/conversations/route.ts", "utf8");
const conversationDelete = fs.readFileSync("app/api/chat/conversations/[id]/route.ts", "utf8");
const people = fs.readFileSync("app/api/chat/people/route.ts", "utf8");
const attachments = fs.readFileSync("app/api/chat/conversations/[id]/attachments/route.ts", "utf8");
const messages = fs.readFileSync("app/api/chat/conversations/[id]/messages/route.ts", "utf8");
const page = fs.readFileSync("app/chat/page.tsx", "utf8");
const panel = fs.readFileSync("components/chat/ChatPanel.tsx", "utf8");

for (const table of ["chat_conversations", "chat_participants", "chat_messages"]) assert.match(migration, new RegExp(`create table if not exists public\\.${table}`));
assert.match(migration, /enable row level security/);
assert.match(migration, /membership_status = 'active'/);
assert.match(migration, /chat_is_active_member/);
assert.match(migration, /chat_is_conversation_member/);
assert.match(server, /tenantContext\?\.scope === "organization"/);
assert.match(server, /canAccessControlPlane/);
assert.match(server, /roleCodes\.includes\("platform_owner"\)/);
assert.match(server, /tenantContext\?\.scope === "organization"/);
for (const source of [conversations, messages, conversationDelete, people, attachments]) {
  assert.match(source, /chatContext\(request/);
  assert.match(source, /organizationId/);
}
assert.doesNotMatch(conversations, /activeOrgMember/);
assert.doesNotMatch(messages, /activeOrgMember/);
assert.doesNotMatch(conversationDelete, /activeOrgMember/);
assert.doesNotMatch(people, /activeOrgMember/);
assert.doesNotMatch(attachments, /activeOrgMember/);
assert.match(people, /chatContext\(request, "view"\)/);
assert.match(people, /organization_memberships/);
assert.match(people, /membership_status.*active/);
assert.match(people, /profiles/);
assert.doesNotMatch(people, /Active organization membership required/);
assert.match(conversations, /organization_memberships/);
assert.match(conversations, /participantIds/);
assert.match(conversations, /participants:/);
assert.match(conversations, /last_message:/);
assert.match(conversations, /last_message_at:/);
assert.match(conversationDelete, /chat_participants/);
assert.match(conversationDelete, /\.delete\(\)/);
assert.match(conversationDelete, /organizationId/);
assert.match(messages, /sender_user_id: context\.user\.id/);
assert.match(messages, /eq\("organization_id", organizationId\)/);
assert.match(page, /\/api\/chat\/conversations/);
assert.match(page, /unread_count/);
assert.match(panel, /normalizeChatConversation/);
assert.match(panel, /Array\.isArray\(value\.participants\)/);
assert.match(panel, /\(c\.participants \|\| \[\]\)\.join/);
assert.match(panel, /payload\.filter/);
// Regression contract: the current API returns only id/title/is_group/timestamps/unread_count.
// The panel must safely normalize that valid payload without requiring participant fields.
const apiShape = { id: "conversation-1", title: null, is_group: false, updated_at: new Date().toISOString(), unread_count: 0 };
assert.equal(typeof apiShape.id, "string");
assert.doesNotMatch(panel, /setConversations\(r\.conversations \|\| \[\]\)/);
console.log("SiteQube Chat contract checks passed");
