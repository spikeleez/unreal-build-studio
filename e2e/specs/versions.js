const fs = require("fs");
const { launch, seed, profile, sleep, steam, uat } = require("../lib"); const { createDrive } = require("../fakes/drive");
const step = (action, configuration, steamBranch = null) => ({ id: "", action, platform: "", configuration, steamBranch, steamDepotIds: [], source: null });
module.exports = async (check) => {
  const drive = createDrive({ tls: { key: fs.readFileSync("C:\\fake\\drive\\key.pem"), cert: fs.readFileSync("C:\\fake\\drive\\cert.pem") } }); await drive.start(); steam.set("approve"); uat.set("fail", null);
  const builds = drive.add({ id: "builds", name: "Builds", mimeType: drive.FOLDER }); const old = (day, n) => { const f = drive.add({ name: `${day}-0.1.0.${n}.dev`, mimeType: drive.FOLDER, parents: [builds.id] }); drive.add({ name: "EggSmash.zip", parents: [f.id], content: Buffer.from("PK") }); };
  old("07122026", 12); old("08122026", 14); old("26122026", 22);
  // A PC of the team: its own app data, connected to the same Drive folder, with whatever number its copy of the project had.
  const connect = async (machine, buildNumber, author) => {
    const a = await launch(machine); await sleep(4000); const account = await a.invoke("connect_google_drive_service_account", { label: "Estúdio", rawJson: drive.serviceAccount });
    const s = await a.invoke("get_global_settings"); await a.invoke("save_global_settings", { settings: { ...s, authorDisplayName: author } });
    const p = await seed(a, { steamConfig: { enabledInPipeline: false }, outputConfig: { createZip: true, cloudTarget: { mode: "google_drive", accountId: account.id, driveId: "root", driveName: "Meu Drive", isSharedDrive: false, folderId: "builds", folderName: "Builds", folderPathLabel: "Meu Drive / Builds", folderBreadcrumbs: [], deleteLocalAfterUpload: false, shareAnyoneWithLink: false } }, versionConfig: { major: 0, minor: 1, patch: 0, buildNumber, preRelease: "dev", versionTemplate: "{major}.{minor}.{patch}.{build}", smartIncrementMode: "build_only", versionLedger: null } });
    const id = p.id; const last = async (n = 0) => (await a.invoke("list_build_history"))[n]; const next = async (refresh = true) => { const o = await a.invoke("get_version_outlook", { profile: await profile(a, id), refresh }); return [o.next, o.shared.state, o.last?.version, o.shared.error]; };
    const build = async (configuration, version, steps) => { await a.invoke("run_build_steps", { profileId: id, name: "", steps: steps || [step("build", configuration)], overrides: version ? { version } : null }); await a.waitIdle(120); return last(); };
    return { ...a, id, last, next, build };
  };
  let a = await connect("pc-caua", 21, "Cauã");
  try {
    let o = await a.next(); check("next follows the builds on Drive", o[0] === "0.1.0.23-dev" && o[1] === "synced", o); await a.shot("versions-hub");
    let h = await a.build("Development"); check("first build takes 23", h.version === "0.1.0.23-dev" && h.status === "success", [h.version, h.status, h.errorMessage]); check("uploaded to Drive", h.cloudUploads.length > 0, h.cloudUploads);
    const zip23 = h.zipPath; const out23 = h.outputPath; o = await a.next(false); check("then suggests 24", o[0] === "0.1.0.24-dev", o);
    h = await a.build("Shipping", { kind: "repeat" }); check("same version again in Shipping", h.version === "0.1.0.23-dev" && h.configuration === "Shipping" && h.status === "success", [h.version, h.configuration, h.errorMessage]); check("the first package is kept", h.outputPath !== out23 && h.zipPath !== zip23 && fs.existsSync(zip23), [out23, h.outputPath, zip23, h.zipPath]); o = await a.next(false); check("repeating does not move the number", o[0] === "0.1.0.24-dev", o);
    await a.close();

    const b = await connect("pc-rafa", 5, "Rafa"); o = await b.next(); check("teammate with an old copy sees the right number", o[0] === "0.1.0.24-dev", o);
    h = await b.build("Development"); check("teammate builds 24", h.version === "0.1.0.24-dev" && h.status === "success", [h.version, h.errorMessage]); await b.close();

    a = await (async () => { const x = await launch("pc-caua"); await sleep(4000); const id = (await x.invoke("list_profiles")).find((p) => p.uprojectPath).id; const last = async () => (await x.invoke("list_build_history"))[0]; return { ...x, id, last, next: async (refresh = true) => { const v = await x.invoke("get_version_outlook", { profile: await profile(x, id), refresh }); return [v.next, v.shared.state, v.last?.version, v.shared.error]; }, build: async (configuration, version, steps) => { await x.invoke("run_build_steps", { profileId: id, name: "", steps: steps || [step("build", configuration)], overrides: version ? { version } : null }); await x.waitIdle(120); return last(); } }; })();
    h = await a.build("Development"); check("no refresh needed: the build itself skips the teammate's 24", h.version === "0.1.0.25-dev", [h.version, h.errorMessage]);
    uat.set("fail", "all"); h = await a.build("Development"); uat.set("fail", null); check("a build that failed in Unreal gives its number back", h.status === "failed" && (await a.next())[0] === "0.1.0.26-dev", [h.version, h.status, await a.next()]);
    drive.flags.rejectUploads = true; h = await a.build("Development"); drive.flags.rejectUploads = false; o = await a.next(); check("a package whose upload failed keeps its number", h.status === "failed" && h.version === "0.1.0.26-dev" && o[0] === "0.1.0.27-dev", [h.version, h.status, h.errorMessage, o]);
    uat.set("fail", "Shipping"); await a.build(null, null, [step("build", "Shipping"), step("build", "Development")]); uat.set("fail", null); const two = (await a.invoke("list_build_history")).slice(0, 2); check("first of two fails, second still builds the same number", two[0].status === "success" && two[1].status === "failed" && two[0].version === "0.1.0.27-dev" && two[1].version === "0.1.0.27-dev", two.map((x) => [x.configuration, x.version, x.status]));
    h = await a.build("Development", { kind: "exact", version: "0.1.0.40" }); o = await a.next(); check("typed version is used and the next continues from it", h.version.startsWith("0.1.0.40") && o[0].startsWith("0.1.0.41"), [h.version, o]);
    const bad = await a.invoke("preview_version_choice", { profile: await profile(a, a.id), choice: { kind: "exact", version: "quarenta" } }).then(() => null, (e) => e.message); check("a wrong format says how to write it", /Digite a versão no formato/.test(bad || ""), bad);
    const p = await profile(a, a.id); await a.invoke("save_profile", { profile: { ...p, versionConfig: { ...p.versionConfig, buildNumber: 3, versionLedger: null } } }); o = await a.next(false); check("an old copy saved over the project does not go back", o[0].startsWith("0.1.0.41"), o);
    await a.invoke("delete_history_entry", { id: h.id }).catch((e) => console.log(String(e))); o = await a.next(); check("deleting history does not go back", o[0].startsWith("0.1.0.41"), o);
    drive.flags.offline = true; o = await a.next(); check("without internet it says so and still suggests", o[1] === "offline" && o[0].startsWith("0.1.0.41"), o); const t = Date.now(); h = await a.build("Development"); console.log("offline build", h.status, h.version, h.errorMessage, Math.round((Date.now() - t) / 1000) + "s"); check("offline build uses the last known number", h.version.startsWith("0.1.0.41"), h.version); await a.shot("versions-offline"); await a.close();

    drive.flags.offline = false; const c = await connect("pc-rafa", 5, "Rafa").catch((e) => { console.log("reconnect", String(e)); return null; }); if (c) { o = await c.next(); console.log("teammate after the offline build sees", JSON.stringify(o)); h = await c.build("Development"); check("teammate builds after the offline one", h.status === "success", [h.version, h.errorMessage]); a = c; }
    console.log("drive files", JSON.stringify(drive.list().filter((f) => f.id !== "builds").map((f) => [f.name, f.properties.status || (f.mimeType === drive.FOLDER ? "folder" : "file"), f.parents[0]])));
  } finally { await a.close().catch(() => {}); drive.stop(); }
};
