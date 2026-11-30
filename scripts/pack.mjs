// Writes dist/easement-<version>.zip with only the files the extension needs.
// The store zip leaves out version_name, so the store shows the plain version number.
const manifest = JSON.parse(await Deno.readTextFile("manifest.json"));
delete manifest.version_name;
const out = `dist/easement-${manifest.version}.zip`;
const stage = await Deno.makeTempDir();
const files = ["background.js", "LICENSE", "NOTICE", "PRIVACY.md", "lib", "content", "popup", "styles", "fonts", "icons"];
for (const f of files) {
  const cmd = new Deno.Command("cp", { args: ["-r", f, `${stage}/`] });
  if (!(await cmd.output()).success) throw new Error(`couldn't copy ${f}`);
}
await Deno.writeTextFile(`${stage}/manifest.json`, JSON.stringify(manifest, null, 2) + "\n");
await Deno.mkdir("dist", { recursive: true });
try { await Deno.remove(out); } catch { /* first build */ }
const zip = new Deno.Command("zip", { args: ["-r", "-X", "-q", `${Deno.cwd()}/${out}`, "."], cwd: stage });
if (!(await zip.output()).success) throw new Error("zip failed");
await Deno.remove(stage, { recursive: true });
console.log(`wrote ${out}`);
