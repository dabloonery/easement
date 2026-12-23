// Serves the fixture pages over HTTPS for the hostnames Chrome maps to this machine (see run.sh).
// E2E_PAGES points at another folder with the same pages (the store screenshots use store/demo/); a
// stylesheet next to them is served too.
const tmp = Deno.env.get("E2E_TMP")!;
const dir = Deno.env.get("E2E_PAGES") || new URL("./fixtures", import.meta.url).pathname;
const pages: Record<string, string> = {
  "library.municode.com": `${dir}/municode.html`,
  "ecode360.com": `${dir}/ecode360.html`,
  "codelibrary.amlegal.com": `${dir}/amlegal.html`,
};
Deno.serve({
  port: 8443,
  hostname: "127.0.0.1",
  cert: await Deno.readTextFile(`${tmp}/cert.pem`),
  key: await Deno.readTextFile(`${tmp}/key.pem`),
  onListen: () => {},
}, async (req) => {
  const { hostname, pathname } = new URL(req.url);
  if (/^\/[\w-]+\.css$/.test(pathname)) {
    try { return new Response(await Deno.readTextFile(`${dir}${pathname}`), { headers: { "content-type": "text/css" } }); } catch { /* not there */ }
  }
  // American Legal: the IDO's table page has its own fixture.
  const file = hostname === "codelibrary.amlegal.com" && pathname.includes("/albuqido/") ? `${dir}/amlegal-ido.html` : pages[hostname];
  if (!file || pathname === "/favicon.ico") return new Response("not found", { status: 404 });
  return new Response(await Deno.readTextFile(file), { headers: { "content-type": "text/html; charset=utf-8" } });
});
