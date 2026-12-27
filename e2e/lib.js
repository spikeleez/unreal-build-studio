const { chromium } = require("playwright-core");
const { spawn, spawnSync } = require("child_process");
const fs = require("fs");
const OUT = "C:\\fake\\out";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lines = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const steam = { root: "C:\\fake\\steam\\", calls: () => lines("C:\\fake\\steam\\calls.jsonl"), uploads: () => lines("C:\\fake\\steam\\uploads.jsonl"), prompts: () => lines("C:\\fake\\steam\\guard-prompts.jsonl").length, set: (f, on = true, v = "1") => (on ? fs.writeFileSync("C:\\fake\\steam\\" + f, v) : fs.rmSync("C:\\fake\\steam\\" + f, { force: true })) };
const uat = { calls: () => lines("C:\\fake\\uat\\calls.jsonl"), set: (f, v) => (v === null ? fs.rmSync("C:\\fake\\uat\\" + f, { force: true }) : fs.writeFileSync("C:\\fake\\uat\\" + f, v)) };
const PASSWORD = "s3nha-falsa!";
/** Artifacts can't be downloaded from every place that reads the results, so pictures also travel in the job log. */
const printPicture = (name) => { const f = `${OUT}\\${name}.jpg`; if (!fs.existsSync(f)) return; const b = fs.readFileSync(f).toString("base64"); for (let i = 0; i * 8000 < b.length; i++) console.log(`@@PIC ${name} ${i} ${b.slice(i * 8000, (i + 1) * 8000)}`); };
const diagnose = () => { console.log(spawnSync("pwsh", ["-NoProfile", "-File", __dirname + "\\diag.ps1"], { encoding: "utf8" }).stdout); printPicture("desktop"); };
/** First-run state: SDK, one project with Steam, credentials in the vault. */
async function seed(a, patch = {}) {
  const s = await a.invoke("get_global_settings");
  await a.invoke("save_global_settings", { settings: { ...s, defaultSteamSdkPath: "C:\\fake\\sdk", hasCompletedWelcome: true, hasCompletedAutoDiscovery: true, defaultBuildsRoot: "C:\\fake\\builds", lastSeenAppVersion: (await a.invoke("get_app_update_status")).currentVersion } });
  const known = (await a.invoke("list_profiles")).find((x) => x.uprojectPath);
  const p = known || (await a.invoke("create_profile", { name: "Egg Smash" }));
  p.uprojectPath = "C:\\fake\\EggSmash\\EggSmash.uproject"; p.outputConfig.outputRootDir = "C:\\fake\\builds"; p.unrealConfig.targetName = "EggSmashGame";
  Object.assign(p.steamConfig, { enabledInPipeline: true, appId: "4601710", setLiveBranch: "rebirth" }); p.steamConfig.depots[0].depotId = "4601711";
  Object.assign(p.gitConfig, { targetMode: "branch", targetBranch: "develop", dirtyPolicy: "auto_stash" });
  for (const k in patch) Object.assign(p[k], patch[k]);
  const saved = await a.invoke("save_profile", { profile: p });
  await a.invoke("update_profile_secrets", { profileId: saved.id, input: { steamUsername: "layoffstudio", steamPassword: PASSWORD } });
  return saved;
}
const profile = async (a, id) => (await a.invoke("list_profiles")).find((x) => x.id === id);
const filesUnder = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => (f.parentPath || f.path) + "\\" + f.name) : []);
async function launch(machine = "appdata", exe = process.env.UBS_EXE) {
  const app = spawn(exe, [], { env: { ...process.env, APPDATA: "C:\\fake\\" + machine, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--remote-debugging-port=9222" }, stdio: ["ignore", fs.openSync(OUT + "\\app.log", "a"), fs.openSync(OUT + "\\app.log", "a")] });
  let browser = null;
  for (let i = 0; i < 40 && !browser; i++) { await sleep(1000); browser = await chromium.connectOverCDP("http://127.0.0.1:9222").catch(() => null); }
  if (!browser) { diagnose(); app.kill(); throw new Error("WebView2 did not open the debugging port"); }
  let page = null;
  for (let i = 0; i < 60 && !page; i++) { page = browser.contexts().flatMap((c) => c.pages()).find((p) => /tauri\.localhost\/?(index\.html)?$/.test(p.url())) || null; if (!page) await sleep(500); }
  if (!page) throw new Error("main window not found: " + browser.contexts().flatMap((c) => c.pages()).map((p) => p.url()));
  const invoke = (cmd, args) => page.evaluate(([c, a]) => window.__TAURI_INTERNALS__.invoke(c, a).then((v) => ({ v }), (e) => ({ e: String(e) })), [cmd, args || {}]).then((r) => { if (r.e !== undefined) throw new Error(`${cmd}: ${r.e}`); return r.v; });
  await page.evaluate(() => { window.__EV = []; window.__E2E_ERRORS = []; addEventListener("error", (e) => window.__E2E_ERRORS.push(String(e.message))); addEventListener("unhandledrejection", (e) => window.__E2E_ERRORS.push(String(e.reason))); for (const n of ["steam-guard-prompt", "steam-guard-resolved", "steam-session-changed", "pipeline-started", "pipeline-finished", "build-queue-dispatch-failed", "version-conflict"]) { const id = window.__TAURI_INTERNALS__.transformCallback((e) => window.__EV.push({ n, p: e.payload })); window.__TAURI_INTERNALS__.invoke("plugin:event|listen", { event: n, target: { kind: "Any" }, handler: id }); } });
  const events = (n) => page.evaluate((n) => window.__EV.filter((e) => e.n === n).map((e) => e.p), n);
  const waitEvent = async (n, count = 1, max = 60) => { for (let i = 0; i < max * 4; i++) { const e = await events(n); if (e.length >= count) return e[e.length - 1]; await sleep(250); } throw new Error("event not seen: " + n); };
  const shot = (n) => page.screenshot({ path: `${OUT}\\${n}.jpg`, type: "jpeg", quality: 60 }).then(() => printPicture(n)).catch((e) => console.log("screenshot failed", n, e.message));
  const waitIdle = async (max = 120) => { await sleep(700); for (let i = 0; i < max * 2; i++) { const q = await invoke("get_build_queue"); if (!(await invoke("is_pipeline_running")) && !(q.items.length && !q.paused)) return; await sleep(500); } throw new Error("run did not finish"); };
  return { app, browser, page, invoke, events, waitEvent, shot, waitIdle, close: async () => { await browser.close().catch(() => {}); app.kill(); await sleep(1500); } };
}
module.exports = { launch, seed, profile, filesUnder, PASSWORD, sleep, steam, uat, OUT };
