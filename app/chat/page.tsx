"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { chatClientEnabled } from "@/lib/chatAvailability";

type Conversation = { id: string; title: string | null; is_group: boolean; updated_at: string; unread_count: number };
type Person = { id: string; email: string | null; full_name: string | null };
type Message = { id: string; sender_user_id: string; body: string; created_at: string };

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);

async function api(path: string, init?: RequestInit) {
  const { data } = await supabase.auth.getSession();
  const response = await fetch(path, { ...init, headers: { "content-type": "application/json", ...(init?.headers || {}), ...(data.session?.access_token ? { authorization: `Bearer ${data.session.access_token}` } : {}) } });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Chat request failed");
  return payload;
}

export default function ChatPage() {
  if (!chatClientEnabled()) return <main className="mx-auto max-w-3xl p-8"><h1 className="text-2xl font-semibold">Chat is unavailable</h1><p className="mt-2 text-sm text-slate-600">Chat has not been enabled for this Preview.</p></main>;
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedPeople, setSelectedPeople] = useState<string[]>([]);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const selected = useMemo(() => conversations.find((conversation) => conversation.id === selectedId) || null, [conversations, selectedId]);
  const loadConversations = async () => {
    setError(null);
    try { const result = await api("/api/chat/conversations"); setConversations(result.conversations || []); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to load conversations."); }
    finally { setLoading(false); }
  };
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { const loadPeople = async () => { try { const result = await api("/api/chat/people"); setPeople(result.people || []); } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to load chat members."); } }; void Promise.all([loadConversations(), loadPeople()]); }, []);
  useEffect(() => { if (!selectedId) return; const loadMessages = async () => { try { const result = await api(`/api/chat/conversations/${selectedId}/messages`); setMessages(result.messages || []); setConversations((current) => current.map((conversation) => conversation.id === selectedId ? { ...conversation, unread_count: 0 } : conversation)); } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to load messages."); } }; void loadMessages(); }, [selectedId]);
  const createConversation = async (event: FormEvent) => { event.preventDefault(); if (!selectedPeople.length) return; try { const result = await api("/api/chat/conversations", { method: "POST", body: JSON.stringify({ participant_ids: selectedPeople }) }); setConversations((current) => [result.conversation, ...current]); setSelectedId(result.conversation.id); setSelectedPeople([]); } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to create conversation."); } };
  const send = async (event: FormEvent) => { event.preventDefault(); if (!selectedId || !body.trim()) return; try { const result = await api(`/api/chat/conversations/${selectedId}/messages`, { method: "POST", body: JSON.stringify({ body }) }); setMessages((current) => [...current, result.message]); setBody(""); void loadConversations(); } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to send message."); } };

  return <main className="mx-auto flex min-h-[calc(100vh-7rem)] max-w-6xl flex-col gap-4 p-4 sm:p-6">
    <header><h1 className="text-3xl font-semibold text-slate-950">Chat</h1><p className="mt-1 text-sm text-slate-500">Organization conversations for active members.</p></header>
    {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
    <section className="grid min-h-[32rem] flex-1 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:grid-cols-[20rem_1fr]">
      <aside className={`${selectedId ? "hidden md:block" : "block"} border-b border-slate-200 md:border-b-0 md:border-r`}>
        <div className="border-b border-slate-200 p-4"><h2 className="font-semibold">Conversations</h2><form onSubmit={createConversation} className="mt-3 space-y-2"><select multiple value={selectedPeople} onChange={(event) => setSelectedPeople(Array.from(event.target.selectedOptions, (option) => option.value))} className="h-20 w-full rounded-lg border border-slate-300 p-2 text-sm" aria-label="New conversation members"><option disabled value="">Select members</option>{people.map((person) => <option key={person.id} value={person.id}>{person.full_name || person.email || person.id}</option>)}</select><button disabled={!selectedPeople.length} className="w-full rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40">New conversation</button></form></div>
        <div>{loading ? <p className="p-4 text-sm text-slate-500">Loading…</p> : conversations.length ? conversations.map((conversation) => <button key={conversation.id} onClick={() => setSelectedId(conversation.id)} className={`flex w-full items-center justify-between border-b border-slate-100 p-4 text-left hover:bg-slate-50 ${selectedId === conversation.id ? "bg-emerald-50" : ""}`}><span className="min-w-0 truncate font-medium">{conversation.title || (conversation.is_group ? "Group conversation" : "Conversation")}</span>{conversation.unread_count > 0 && <span className="ml-2 rounded-full bg-emerald-700 px-2 py-0.5 text-xs font-semibold text-white">{conversation.unread_count}</span>}</button>) : <p className="p-4 text-sm text-slate-500">No conversations yet.</p>}</div>
      </aside>
      <div className={`${selectedId ? "block" : "hidden md:flex"} min-w-0 flex-col`}>
        {selected ? <><div className="flex items-center gap-3 border-b border-slate-200 p-4"><button className="md:hidden" onClick={() => setSelectedId(null)}>←</button><h2 className="font-semibold">{selected.title || (selected.is_group ? "Group conversation" : "Conversation")}</h2></div><div className="flex-1 space-y-3 overflow-y-auto p-4">{messages.length ? messages.map((message) => <div key={message.id} className="max-w-[85%] rounded-xl bg-slate-100 p-3 text-sm"><p className="whitespace-pre-wrap break-words">{message.body}</p><time className="mt-1 block text-xs text-slate-500">{new Date(message.created_at).toLocaleString()}</time></div>) : <p className="text-sm text-slate-500">No messages yet.</p>}</div><form onSubmit={send} className="flex gap-2 border-t border-slate-200 p-4"><input value={body} onChange={(event) => setBody(event.target.value)} placeholder="Write a message" className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2" /><button className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white">Send</button></form></> : <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-slate-500">Choose a conversation to read messages.</div>}
      </div>
    </section>
  </main>;
}
