export function workspaceUrl(hostname: string, localPort = "3000") {
  const local = /^(localhost|127(?:\.\d{1,3}){3}|.+\.localhost)$/i.test(hostname);
  return local ? `http://${hostname}:${localPort}` : `https://${hostname}`;
}
