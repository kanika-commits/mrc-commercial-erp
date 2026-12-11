import fs from "node:fs";
import assert from "node:assert/strict";

const migration = fs.readFileSync("supabase/migrations/202612050001_siteqube_chat_foundation.sql", "utf8");
const server = fs.readFileSync("lib/chat.server.ts", "utf8");
const conversations = fs.readFileSync("app/api/chat/conversations/route.ts", "utf8");
const messages = fs.readFileSync("app/api/chat/conversations/[id]/messages/route.ts", "utf8");
const page = fs.readFileSync("app/chat/page.tsx", "utf8");

for (const table of ["chat_conversations", "chat_participants", "chat_messages"]) assert.match(migration, new RegExp(`create table if not exists public\\.${table}`));
assert.match(migration, /enable row level security/);
assert.match(migration, /membership_status = 'active'/);
assert.match(migration, /chat_is_active_member/);
assert.match(migration, /chat_is_conversation_member/);
assert.match(server, /tenantContext\?\.scope === "organization"/);
assert.match(server, /module_code === CHAT_PERMISSION/);
assert.match(conversations, /organization_memberships/);
assert.match(conversations, /participantIds/);
assert.match(messages, /sender_user_id: context\.user\.id/);
assert.match(messages, /eq\("organization_id", organizationId\)/);
assert.match(page, /\/api\/chat\/conversations/);
assert.match(page, /unread_count/);
console.log("SiteQube Chat contract checks passed");
