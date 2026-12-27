const fs = require("fs"); const { execSync } = require("child_process");
const { launch, seed, sleep, steam, filesUnder, PASSWORD } = require("../lib");
module.exports = async (check) => {
  const a = await launch();
  try {
    await sleep(5000); let p = await seed(a); const id = p.id;
    for (const f of ["approve", "expired", "guard-code", "fail-commit"]) steam.set(f, false);
    fs.rmSync("C:\\fake\\sdk\\tools\\ContentBuilder\\builder\\config", { recursive: true, force: true }); fs.rmSync("C:\\fake\\steam\\guard-prompts.jsonl", { force: true });
    const state = async () => (await a.invoke("list_steam_sessions"))[id]?.state; const last = async () => (await a.invoke("list_build_history"))[0];
    const start = async (mode, dir = null) => { p = (await a.invoke("list_profiles")).find((x) => x.id === id); await a.invoke("start_pipeline", { profile: p, mode, existingOutputOverride: dir, source: dir ? { kind: "path", path: dir } : null, overrides: null }); };
    check("no session before connecting", (await state()) === "disconnected", await state());
    await start("steam_login_test"); const ev = await a.waitEvent("steam-guard-prompt"); check("connecting asks for the phone", ev.promptType === "mobile_confirm", ev);
    await sleep(1500); steam.set("approve"); await a.waitIdle(); check("connected after one approval", (await state()) === "connected" && steam.prompts() === 1, [await state(), steam.prompts()]);
    for (const n of [1, 2]) { await start("full_pipeline"); await a.waitIdle(); const h = await last(); check(`build + Steam ${n}`, h.status === "success" && h.steamUploaded, [h.status, h.errorMessage, h.steamBuildId]); }
    check("no other approval for two uploads", steam.prompts() === 1, steam.prompts());
    const dir = (await last()).outputPath;
    steam.set("expired"); await start("steam_only", dir); await a.waitIdle(); let h = await last(); check("expired session renews once and uploads", h.status === "success" && steam.prompts() === 2, [h.status, h.errorMessage, steam.prompts()]);
    steam.set("fail-commit"); await start("steam_only", dir); await a.waitIdle(); h = await last(); check("rejected commit is a failure", h.status === "failed", [h.status, h.errorMessage]); steam.set("fail-commit", false);
    steam.set("guard-code"); steam.set("expired"); const seen = (await a.events("steam-guard-prompt")).length; await start("steam_only", dir); const code = await a.waitEvent("steam-guard-prompt", seen + 1); check("code prompt", code.promptType === "code", code); await a.invoke("send_steam_guard_input", { code: "ABCDE" }); await a.waitIdle(); h = await last(); check("upload after typing the code", h.status === "success", [h.status, h.errorMessage]); steam.set("guard-code", false);
    steam.set("approve", false); steam.set("expired"); const seen2 = (await a.events("steam-guard-prompt")).length; await start("steam_only", dir); await a.waitEvent("steam-guard-prompt", seen2 + 1); await a.shot("steam-guard-waiting"); await a.invoke("cancel_pipeline"); await a.waitIdle(20); await sleep(1500); h = await last(); check("cancel while waiting for approval", h.status === "cancelled", [h.status, h.errorMessage]); check("no steamcmd left running", !/steamcmd/i.test(execSync("tasklist").toString()));
    await a.invoke("update_profile_secrets", { profileId: id, input: { steamPassword: "" } }); steam.set("expired"); await start("steam_only", dir).catch((e) => console.log(String(e))); await a.waitIdle(20); h = await last(); check("expired without password says what to do", h.status === "failed" && /conect/i.test(h.errorMessage || ""), h.errorMessage); steam.set("expired", false);
    check("password only on the short login", steam.calls().filter((c) => c.args.includes(PASSWORD)).every((c) => !c.args.includes("+run_app_build")));
    const leaks = [...filesUnder("C:\\fake\\appdata"), "C:\\fake\\out\\app.log"].filter((f) => fs.existsSync(f) && !/EBWebView/.test(f) && fs.readFileSync(f).includes(PASSWORD)); check("password in no log or JSON file", leaks.length === 0, leaks);
    console.log("steam calls", JSON.stringify(steam.calls().map((c) => c.args.map((x) => (x === PASSWORD ? "<pw>" : x)).join(" "))));
  } finally { await a.close(); }
};
