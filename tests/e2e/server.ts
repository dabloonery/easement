// Serves the fixture pages over HTTPS for the hostnames Chrome maps to this machine (see run.sh).
const tmp = Deno.env.get("E2E_TMP")!;
const pages: Record<string, string> = {
  "library.municode.com": new URL("./fixtures/municode.html", import.meta.url).pathname,
  "ecode360.com": new URL("./fixtures/ecode360.html", import.meta.url).pathname,
};
Deno.serve({
  port: 8443,
  hostname: "127.0.0.1",
  cert: await Deno.readTextFile(`${tmp}/cert.pem`),
  key: await Deno.readTextFile(`${tmp}/key.pem`),
  onListen: () => {},
}, async (req) => {
  const host = new URL(req.url).hostname;
  const file = pages[host];
  if (!file || new URL(req.url).pathname === "/favicon.ico") return new Response("not found", { status: 404 });
  return new Response(await Deno.readTextFile(file), { headers: { "content-type": "text/html; charset=utf-8" } });
});
