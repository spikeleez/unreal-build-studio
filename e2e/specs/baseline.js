const { launch, seed, sleep, steam, uat } = require("../lib");
module.exports = async (check) => {
  const a = await launch();
  try {
    await sleep(6000); await a.shot("baseline-1-boot");
    const engines = await a.invoke("discover_engines"); check("fake engine found", engines.some((e) => e.version === "5.9.0"), engines.map((e) => e.installDir));
    let p = await seed(a);
    steam.set("approve");
    for (const n of [1, 2]) {
      await a.invoke("start_pipeline", { profile: p, mode: "full_pipeline", existingOutputOverride: null, overrides: null }); await a.waitIdle();
      const h = (await a.invoke("list_build_history"))[0]; check(`run ${n} succeeded`, h?.status === "success", { status: h?.status, error: h?.errorMessage, version: h?.version, steam: h?.steamBuildId });
      p = (await a.invoke("list_profiles")).find((x) => x.id === p.id);
    }
    check("Steam Guard asked once for two uploads", steam.prompts() === 1, steam.prompts());
    check("password never on the upload command line", !steam.calls().some((c) => c.args.includes("s3nha-falsa!") && c.args.includes("+run_app_build")), steam.calls().length);
    console.log("uat", JSON.stringify(uat.calls())); console.log("uploads", JSON.stringify(steam.uploads()));
    await a.shot("baseline-2-after");
  } finally { await a.close(); }
};
