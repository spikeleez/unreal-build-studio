const { chromium } = require("playwright-core");
const { spawn } = require("child_process");
const fs = require("fs");
const OUT = "C:\\fake\\out";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lines = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const steam = { root: "C:\\fake\\steam\\", calls: () => lines("C:\\fake\\steam\\calls.jsonl"), uploads: () => lines("C:\\fake\\steam\\uploads.jsonl"), prompts: () => lines("C:\\fake\\steam\\guard-prompts.jsonl").length, set: (f, on = true, v = "1") => (on ? fs.writeFileSync("C:\\fake\\steam\\" + f, v) : fs.rmSync("C:\\fake\\steam\\" + f, { force: true })) };
const uat = { calls: () => lines("C:\\fake\\uat\\calls.jsonl"), set: (f, v) => (v === null ? fs.rmSync("C:\\fake\\uat\\" + f, { force: true }) : fs.writeFileSync("C:\\fake\\uat\\" + f, v)) };
async function launch() {
  const app = spawn(process.env.UBS_EXE, [], { env: { ...process.env, APPDATA: "C:\\fake\\appdata", WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--remote-debugging-port=9222" }, stdio: ["ignore", fs.openSync(OUT + "\\app.log", "a"), fs.openSync(OUT + "\\app.log", "a")] });
  let browser = null;
  for (let i = 0; i < 90 && !browser; i++) { await sleep(1000); browser = await chromium.connectOverCDP("http://127.0.0.1:9222").catch(() => null); }
  if (!browser) throw new Error("WebView2 did not open the debugging port");
  let page = null;
  for (let i = 0; i < 60 && !page; i++) { page = browser.contexts().flatMap((c) => c.pages()).find((p) => /tauri\.localhost\/?(index\.html)?$/.test(p.url())) || null; if (!page) await sleep(500); }
  if (!page) throw new Error("main window not found: " + browser.contexts().flatMap((c) => c.pages()).map((p) => p.url()));
  const invoke = (cmd, args) => page.evaluate(([c, a]) => window.__TAURI_INTERNALS__.invoke(c, a).then((v) => ({ v }), (e) => ({ e: String(e) })), [cmd, args || {}]).then((r) => { if (r.e !== undefined) throw new Error(`${cmd}: ${r.e}`); return r.v; });
  const shot = (n) => page.screenshot({ path: `${OUT}\\${n}.png` }).catch((e) => console.log("screenshot failed", n, e.message));
  const waitIdle = async (max = 120) => { await sleep(700); for (let i = 0; i < max * 2; i++) { const q = await invoke("get_build_queue"); if (!(await invoke("is_pipeline_running")) && !(q.items.length && !q.paused)) return; await sleep(500); } throw new Error("run did not finish"); };
  return { app, browser, page, invoke, shot, waitIdle, close: async () => { await browser.close().catch(() => {}); app.kill(); await sleep(1500); } };
}
module.exports = { launch, sleep, steam, uat, OUT };
