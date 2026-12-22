export function supabaseServerFetch(input: RequestInfo | URL, init?: RequestInit) {
  return fetch(input, init);
}
