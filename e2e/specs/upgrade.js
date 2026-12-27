// The published v2.7.3 leaves its data behind; the new version opens on top of it, and back.
const fs = require("fs"); const { spawnSync } = require("child_process");
const { launch, seed, profile, sleep, steam, uat } = require("../lib");
const RELEASE = "https://github.com/spikeleez/unreal-build-studio/releases/download/v2.7.3/Unreal.Build.Studio_2.7.3_x64-setup.exe";
const install = async () => { const setup = "C:\\fake\\setup-2.7.3.exe"; fs.writeFileSync(setup, Buffer.from(await (await fetch(RELEASE)).arrayBuffer())); spawnSync(setup, ["/S", "/D=C:\\fake\\v273"], { timeout: 120000 }); const exe = fs.readdirSync("C:\\fake\\v273").find((f) => /\.exe$/i.test(f) && !/unins/i.test(f)); return "C:\\fake\\v273\\" + exe; };
const run = async (a, p, mode) => { await a.invoke("start_pipeline", { profile: p, mode, existingOutputOverride: null, overrides: null }); await a.waitIdle(); return (await a.invoke("list_build_history"))[0]; };
module.exports = async (check) => {
  const old = await install(); steam.set("approve"); uat.set("fail", null);
  let a = await launch("pc-upgrade", old); let id, before;
  try {
    await sleep(5000); const status = await a.invoke("get_app_update_status"); check("the published version runs", status.currentVersion === "2.7.3", status.currentVersion);
    let p = await seed(a, { unrealConfig: { configurations: ["Shipping", "Development"] } }); id = p.id; const h = await run(a, p, "full_pipeline"); check("v2.7.3 builds and sends", h.status === "success", [h.version, h.errorMessage]);
    p = await profile(a, id); await a.invoke("save_build_schedule", { schedule: { id: "", name: "Noite", enabled: true, profileIds: [id], mode: "full_pipeline", trigger: { kind: "daily", time: "03:00", weekdays: [1, 2, 3, 4, 5] }, overrides: {} } });
    await a.shot("upgrade-1-old"); before = { p: await profile(a, id), history: (await a.invoke("list_build_history")).length, schedules: await a.invoke("list_build_schedules"), prompts: steam.prompts() }; console.log("before", before.history, before.p.versionConfig.buildNumber);
  } finally { await a.close(); }
  a = await launch("pc-upgrade");
  try {
    await sleep(6000); await a.shot("upgrade-2-new"); const news = await a.page.locator('[role="dialog"]').allInnerTexts(); console.log("news", JSON.stringify(news).slice(0, 700)); check("the news open once after the update", news.length === 1 && /Tudo em uma tela só|v?3\.0\.0/.test(news[0]) && !/não puderam/.test(news[0]) && news[0].split("Tudo em uma tela só").length === 2, news.map((x) => x.slice(0, 160)));
    await a.page.keyboard.press("Escape"); await sleep(700); check("Escape goes to the Hub", (await a.page.locator('[role="dialog"]').count()) === 0); await a.shot("upgrade-2-hub"); const p = await profile(a, id); check("the project is there", !!p && p.uprojectPath === before.p.uprojectPath, p?.name);
    check("version kept", p.versionConfig.buildNumber === before.p.versionConfig.buildNumber, [before.p.versionConfig.buildNumber, p.versionConfig.buildNumber]); check("Steam kept", p.steamConfig.appId === "4601710" && p.steamConfig.setLiveBranch === "rebirth" && p.steamConfig.depots[0].depotId === "4601711", p.steamConfig);
    check("history kept", (await a.invoke("list_build_history")).length === before.history); const schedules = await a.invoke("list_build_schedules"); check("schedule kept", schedules.length === 1 && schedules[0].trigger.time === "03:00" && schedules[0].enabled, schedules);
    check("two configurations became one click", p.runConfig?.sequences?.length === 1 && p.runConfig.sequences[0].steps.length === 2, p.runConfig); const saved = (await a.invoke("list_steam_sessions"))[id]; console.log("steam session after the update", JSON.stringify(saved));
    const card = a.page.locator("[aria-label='Egg Smash']").first(); console.log("card", (await card.innerText()).replace(/\n/g, " | "), "| dialogs", await a.page.locator('[role="dialog"]').count());
    await a.invoke("run_build_sequence", { profileId: id, sequenceId: p.runConfig.sequences[0].id, overrides: null }); await a.waitIdle(180); const h = (await a.invoke("list_build_history")).slice(0, 2); check("the first click after the update works", h.every((x) => x.status === "success"), h.map((x) => [x.configuration, x.version, x.status, x.errorMessage]));
    check("at most one approval after the update", steam.prompts() - before.prompts <= 1, [before.prompts, steam.prompts()]); await a.shot("upgrade-3-built");
    const errors = await a.page.evaluate(() => window.__E2E_ERRORS); check("no JavaScript error", errors.length === 0, errors);
  } finally { await a.close(); }
  a = await launch("pc-upgrade");
  try { await sleep(6000); check("the news do not open again", (await a.page.locator('[role="dialog"]').count()) === 0, await a.page.locator('[role="dialog"]').allInnerTexts()); } finally { await a.close(); }
  a = await launch("pc-upgrade", old);
  try { await sleep(5000); const p = await profile(a, id); check("going back to v2.7.3 still opens the project", p?.steamConfig.appId === "4601710", p?.name); check("and the history", (await a.invoke("list_build_history")).length === before.history + 2, (await a.invoke("list_build_history")).length); await a.shot("upgrade-4-back"); } finally { await a.close(); }
};
