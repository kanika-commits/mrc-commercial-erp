export function chatPreviewEnabled() {
  return process.env.SITEQUBE_CHAT_PREVIEW_ENABLED === "true";
}

export function chatClientEnabled() {
  return process.env.NEXT_PUBLIC_SITEQUBE_CHAT_PREVIEW_ENABLED === "true";
}
