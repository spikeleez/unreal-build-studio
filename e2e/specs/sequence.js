const fs = require("fs");
const { launch, seed, profile, sleep, steam, uat } = require("../lib");
const step = (action, configuration, steamBranch, more = {}) => ({ id: "", action, platform: "", configuration, steamBranch, steamDepotIds: [], source: null, ...more });
const contentOf = (upload) => upload.depots.map((d) => (typeof d.content === "string" ? d.content : `${d.content?.config}`));
module.exports = async (check) => {
  const a = await launch();
  try {
    await sleep(5000); const p = await seed(a); const id = p.id; steam.set("approve"); uat.set("fail", null);
    const history = async (n) => (await a.invoke("list_build_history")).slice(0, n).reverse(); const versionOf = async () => { const v = (await profile(a, id)).versionConfig; return JSON.stringify(v); };
    const click = async (steps, name = "Teste") => { const from = { uat: uat.calls().length, up: steam.uploads().length }; const receipt = await a.invoke("run_build_steps", { profileId: id, steps, name, overrides: null }); return { receipt, from, uat: () => uat.calls().slice(from.uat), up: () => steam.uploads().slice(from.up) }; };

    let r = await click([step("build_and_steam", "Shipping", "default"), step("build_and_steam", "Development", "rebirth")], "Lançar tudo"); check("one click starts two builds", r.receipt.total === 2 && !r.receipt.queued, r.receipt);
    await a.shot("sequence-running"); await a.waitIdle(180); let h = await history(2);
    check("both builds finish", h.every((e) => e.status === "success"), h.map((e) => [e.configuration, e.status, e.errorMessage]));
    check("each configuration compiled once", r.uat().map((c) => c.config).join() === "Shipping,Development", r.uat().map((c) => c.config));
    check("each upload carries its own files", r.up().map((u) => contentOf(u).join()).join("|") === "Shipping|Development", r.up());
    check("Development goes live on rebirth", r.up()[1]?.setLive === "rebirth", r.up().map((u) => u.setLive));
    check("default is never set live by the upload", !["default", "public"].includes(r.up()[0]?.setLive), r.up()[0]?.setLive);
    check("history says default still needs publishing", h[0].steamTargetBranch === "default" && h[0].steamLive === "manual", [h[0].steamTargetBranch, h[0].steamLive]);
    check("both share the version", h[0].version === h[1].version && h[0].buildNumber === h[1].buildNumber, h.map((e) => [e.version, e.buildNumber]));
    check("separate folders", h[0].outputPath !== h[1].outputPath && h.every((e) => fs.existsSync(e.outputPath)), h.map((e) => e.outputPath));
    const shipping = h[0];

    r = await click([step("build_and_steam", "Shipping", "rebirth"), step("build_and_steam", "Shipping", "beta")]); await a.waitIdle(180); h = await history(2);
    check("same package for two branches is compiled once", r.uat().length === 1 && r.up().map((u) => u.setLive).join() === "rebirth,beta", [r.uat().length, r.up().map((u) => u.setLive), h.map((e) => [e.status, e.errorMessage])]);
    check("next click advanced the version once", h[0].version !== shipping.version || h[0].buildNumber === shipping.buildNumber + 1, [shipping.version, shipping.buildNumber, h[0].version, h[0].buildNumber]);

    const packages = await a.invoke("list_packaged_builds", { profileId: id }); check("finished builds are listed to send", packages.length >= 3, packages.map((x) => [x.version, x.configuration, x.storage, x.uploads.length]));
    r = await click([step("steam_only", "Shipping", "beta", { source: { kind: "history", entryId: shipping.id } })]); await a.waitIdle(120); h = await history(1);
    check("an older version goes to Steam without compiling", r.uat().length === 0 && r.up()[0]?.setLive === "beta" && h[0].status === "success" && JSON.stringify(r.up()[0]).includes(shipping.version), [h[0].status, h[0].errorMessage, r.up()]);
    r = await click([step("steam_only", null, null)]); await a.waitIdle(120); h = await history(1); check("only Steam with nothing chosen sends the newest", h[0].status === "success" && r.uat().length === 0 && r.up().length === 1, [h[0].status, h[0].errorMessage, h[0].version, r.up().map((u) => u.setLive)]);

    let before = await versionOf(); uat.set("fail", "Shipping"); r = await click([step("build_and_steam", "Shipping", "rebirth"), step("build_and_steam", "Development", "rebirth")]); await a.waitIdle(180); uat.set("fail", null); h = await history(2);
    console.log("after a failed first build", JSON.stringify(h.map((e) => [e.configuration, e.status, e.version, e.errorMessage]))); check("a failed Shipping never reaches Steam", r.up().every((u) => !contentOf(u).includes("Shipping")), r.up()); console.log("version", before, await versionOf()); const left = await a.invoke("get_build_queue"); console.log("queue after the failure", left.paused, left.pausedReason, left.items.length); await a.shot("sequence-failed"); await a.invoke("clear_build_queue"); await a.invoke("set_build_queue_paused", { paused: false });

    before = await versionOf(); uat.set("slow-ms", "1200"); r = await click([step("build", "Shipping", null), step("build", "Development", null)]); await sleep(5000); await a.invoke("cancel_pipeline", { onlyCurrent: false }); await a.waitIdle(40); uat.set("slow-ms", null);
    const q = await a.invoke("get_build_queue"); h = await history(1); check("cancel stops the whole click", q.items.length === 0 && h[0].status === "cancelled" && r.uat().length === 1, [q.items.length, h[0].status, r.uat().length]); check("cancel keeps the version", (await versionOf()) === before, [before, await versionOf()]);

    uat.set("slow-ms", "500"); const first = await click([step("build", "Development", null)]); await sleep(1500); const second = await click([step("build", "Shipping", null)]); check("a click during a build waits its turn", second.receipt.queued && !first.receipt.queued, second.receipt); await a.shot("sequence-queued"); await a.waitIdle(120); uat.set("slow-ms", null); h = await history(2); check("the waiting one runs by itself", h.every((e) => e.status === "success") && h[1].configuration === "Shipping", h.map((e) => [e.configuration, e.status, e.errorMessage]));

    const noSteam = await profile(a, id); noSteam.steamConfig.appId = ""; await a.invoke("save_profile", { profile: noSteam }); const n = uat.calls().length; const error = await click([step("build_and_steam", "Development", "rebirth")]).then(() => null, (e) => String(e)); check("no App ID stops before compiling", /App ID/.test(error || "") && uat.calls().length === n, error);
  } finally { await a.close(); }
};
