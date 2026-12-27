const fs = require("fs"); const { execSync } = require("child_process");
const { launch, seed, sleep, uat } = require("../lib");
const WC = "C:\\fake\\EggSmash"; const git = (cmd, cwd = WC) => execSync("git " + cmd, { cwd, encoding: "utf8" }).trim();
module.exports = async (check) => {
  const a = await launch();
  try {
    await sleep(5000); const s = await a.invoke("get_global_settings"); await a.invoke("save_global_settings", { settings: { ...s, defaultWorktreeRoot: "C:\\fake\\wt" } });
    const p0 = await seed(a, { steamConfig: { enabledInPipeline: false } }); const id = p0.id;
    git("fetch -q"); git("checkout -q develop"); git("reset -q --hard origin/develop~1"); fs.appendFileSync(WC + "\\Config\\DefaultEngine.ini", "\n; mudança local"); fs.writeFileSync(WC + "\\Content\\rascunho.txt", "arquivo local");
    const snap = () => [git("rev-parse --abbrev-ref HEAD"), git("rev-parse HEAD"), git("status --porcelain"), git("stash list")].join(" | ");
    const run = async (gitPatch, wait = true) => { const p = (await a.invoke("list_profiles")).find((x) => x.id === id); Object.assign(p.gitConfig, { targetMode: "branch", followCheckout: false }, gitPatch); const n = uat.calls().length; const saved = await a.invoke("save_profile", { profile: p }); await a.invoke("start_pipeline", { profile: saved, mode: "unreal_only", existingOutputOverride: null, overrides: null }); if (!wait) return null; await a.waitIdle(); const h = (await a.invoke("list_build_history"))[0]; return { h, call: uat.calls().slice(n)[0] }; };
    const before = snap();
    let r = await run({ targetBranch: "feature/new-arena", autoPull: true }); check("other branch builds its own files", r.h.status === "success" && r.call?.sources === "feature-1", [r.h.status, r.h.errorMessage, r.call]); check("working copy untouched", snap() === before, [before, snap()]); check("history has the branch", r.h.gitBranch === "feature/new-arena", r.h.gitBranch); const copy = r.call?.project;
    fs.writeFileSync("C:\\fake\\teammate\\x.txt", "1"); git("fetch -q", "C:\\fake\\teammate"); git("checkout -q feature/new-arena", "C:\\fake\\teammate"); fs.writeFileSync("C:\\fake\\teammate\\Content\\branch.txt", "feature-2\n"); git('commit -q -am "Arena 2"', "C:\\fake\\teammate"); git("push -q origin feature/new-arena", "C:\\fake\\teammate");
    r = await run({ targetBranch: "feature/new-arena", autoPull: false }); check("no pull keeps what this PC has", r.call?.sources === "feature-1" && r.call.project === copy, r.call);
    r = await run({ targetBranch: "feature/new-arena", autoPull: true }); check("pull brings the teammate's commit", r.call?.sources === "feature-2" && r.call.project === copy, r.call); check("working copy still untouched", snap() === before, snap());
    r = await run({ targetBranch: "develop", autoPull: false }); check("open branch builds in place with local changes", r.h.status === "success" && r.call?.sources === "develop-1" && r.call.project.toLowerCase().startsWith(WC.toLowerCase()), [r.h.errorMessage, r.call]); check("local files kept after building in place", snap() === before, [before, snap()]);
    r = await run({ targetBranch: "develop", autoPull: true }); check("open branch fast-forwards", r.h.status === "success" && r.call?.sources === "develop-2", [r.h.errorMessage, r.call]); check("local change survived the pull", git("status --porcelain").includes("DefaultEngine.ini") && fs.existsSync(WC + "\\Content\\rascunho.txt"), git("status --porcelain"));
    r = await run({ targetBranch: "nao-existe", autoPull: true }); check("missing branch fails with a clear message", r.h.status === "failed" && /nao-existe/.test(r.h.errorMessage), r.h.errorMessage);
    const b2 = snap(); uat.set("slow-ms", "1500"); await run({ targetBranch: "feature/new-arena", autoPull: false }, false); await sleep(5000); await a.invoke("cancel_pipeline"); await a.waitIdle(20); uat.set("slow-ms", null); const h = (await a.invoke("list_build_history"))[0]; check("cancel in the build copy", h.status === "cancelled" && snap() === b2, [h.status, snap()]);
    r = await run({ targetBranch: "feature/new-arena", autoPull: false }); check("next build after a cancel works", r.h.status === "success", r.h.errorMessage);
    const st = await a.invoke("git_build_copy_status", { profileId: id }); check("build copy size reported", st.exists && st.sizeBytes > 0, st); const gone = await a.invoke("git_remove_build_copy", { profileId: id }); check("build copy removed", !gone.exists && !fs.existsSync(st.path), gone);
    r = await run({ targetBranch: "feature/new-arena", autoPull: false }); check("build copy recreated", r.h.status === "success" && r.call?.sources === "feature-2", [r.h.errorMessage, r.call]);
  } finally { await a.close(); }
};
