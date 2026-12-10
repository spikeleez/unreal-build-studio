#!/usr/bin/env node
// Smoke test of the MCP bridge: node scripts/mcp-smoke.mjs <path-to-unreal-build-studio.exe> [--writes]
// --writes creates a scratch profile, edits it and reverts the edit; run it against a copy of the app data.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createInterface } from "node:readline";

const exe = process.argv[2];
const includeWrites = process.argv.includes("--writes");
if (!exe) {
  console.error("Uso: node scripts/mcp-smoke.mjs <caminho do unreal-build-studio.exe>");
  process.exit(2);
}

const REQUEST_TIMEOUT_MS = 60_000;
const child = spawn(exe, ["--mcp"], { stdio: ["pipe", "pipe", "inherit"] });
const pending = new Map();
let nextId = 1;

createInterface({ input: child.stdout }).on("line", (line) => {
  if (!line.trim()) return;
  const message = JSON.parse(line);
  const waiter = pending.get(message.id);
  if (waiter) {
    pending.delete(message.id);
    waiter.resolve(message);
  }
});

function failPending(reason) {
  for (const waiter of pending.values()) waiter.reject(new Error(reason));
  pending.clear();
}

child.on("error", (error) => failPending(`não foi possível iniciar a ponte: ${error.message}`));
child.on("exit", (code) => failPending(`a ponte encerrou com código ${code}`));

function send(method, params) {
  const id = nextId++;
  child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout em ${method}`)), REQUEST_TIMEOUT_MS);
    pending.set(id, {
      resolve: (message) => {
        clearTimeout(timer);
        resolve(message);
      },
      reject: (error) => {
        clearTimeout(timer);
        reject(error);
      },
    });
  });
}

function notify(method, params) {
  child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method, params })}\n`);
}

function summarize(message) {
  if (message.error) return `ERRO ${message.error.code}: ${message.error.message}`;
  const result = message.result ?? {};
  if (result.isError) return `ERRO da ferramenta: ${result.content?.[0]?.text}`;
  return JSON.stringify(result.structuredContent ?? result).slice(0, 400);
}

let failures = 0;
async function step(label, promise) {
  const message = await promise;
  const failed = Boolean(message.error || message.result?.isError);
  if (failed) failures++;
  console.log(`${failed ? "FAIL" : "ok  "} ${label}: ${summarize(message)}`);
  return message;
}

try {
  await step(
    "initialize",
    send("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "mcp-smoke", version: "1.0.0" },
    })
  );
  notify("notifications/initialized", {});

  const tools = await step("tools/list", send("tools/list", {}));
  console.log(`     ${tools.result?.tools?.length ?? 0} ferramentas: ${(tools.result?.tools ?? []).map((t) => t.name).join(", ")}`);

  const profiles = await step("profiles_list", send("tools/call", { name: "profiles_list", arguments: {} }));
  const profileList = profiles.result?.structuredContent?.profiles ?? [];
  const firstProfileId = (profileList.find((p) => p.uprojectPath && existsSync(p.uprojectPath)) ?? profileList[0])?.id;

  await step("env_get_overview", send("tools/call", { name: "env_get_overview", arguments: {} }));
  await step("history_list", send("tools/call", { name: "history_list", arguments: { limit: 3 } }));
  await step("pipeline_status", send("tools/call", { name: "pipeline_status", arguments: {} }));
  await step("queue_get", send("tools/call", { name: "queue_get", arguments: {} }));
  await step("schedules_list", send("tools/call", { name: "schedules_list", arguments: {} }));
  await step("outputs_list_presets", send("tools/call", { name: "outputs_list_presets", arguments: {} }));
  await step("outputs_cleanup_plan", send("tools/call", { name: "outputs_cleanup_plan", arguments: {} }));
  await step("storage_targets_list", send("tools/call", { name: "storage_targets_list", arguments: {} }));
  await step("storage_targets_detect", send("tools/call", { name: "storage_targets_detect", arguments: {} }));
  await step("resources/list", send("resources/list", {}));
  const prompts = await step("prompts/list", send("prompts/list", {}));
  console.log(`     ${prompts.result?.prompts?.length ?? 0} prompts: ${(prompts.result?.prompts ?? []).map((p) => p.name).join(", ")}`);
  await step("prompts/get", send("prompts/get", { name: "auditar_perfis", arguments: {} }));

  if (firstProfileId) {
    await step("profiles_get", send("tools/call", { name: "profiles_get", arguments: { profileId: firstProfileId } }));
    await step(
      "outputs_preview_layout",
      send("tools/call", { name: "outputs_preview_layout", arguments: { profileId: firstProfileId } })
    );
    await step(
      "pipeline_preflight",
      send("tools/call", { name: "pipeline_preflight", arguments: { profileId: firstProfileId } })
    );
    await step("variants_list", send("tools/call", { name: "variants_list", arguments: { profileId: firstProfileId } }));
    await step(
      "pipeline_preview_commands",
      send("tools/call", { name: "pipeline_preview_commands", arguments: { profileId: firstProfileId } })
    );
  }

  if (includeWrites) {
    const created = await step(
      "profiles_create",
      send("tools/call", { name: "profiles_create", arguments: { name: "MCP Smoke", patch: { description: "v1" } } })
    );
    const scratch = created.result?.structuredContent?.profile;
    if (scratch) {
      await step(
        "profiles_patch (dryRun)",
        send("tools/call", {
          name: "profiles_patch",
          arguments: { profileId: scratch.id, patch: { description: "v2" }, expectedUpdatedAt: scratch.updatedAt, dryRun: true },
        })
      );
      await step(
        "profiles_patch",
        send("tools/call", {
          name: "profiles_patch",
          arguments: { profileId: scratch.id, patch: { description: "v2" }, expectedUpdatedAt: scratch.updatedAt },
        })
      );
      const stale = await send("tools/call", {
        name: "profiles_patch",
        arguments: { profileId: scratch.id, patch: { description: "v3" }, expectedUpdatedAt: scratch.updatedAt },
      });
      console.log(`${stale.result?.isError ? "ok  " : "FAIL"} patch com updatedAt antigo é recusado`);
      if (!stale.result?.isError) failures++;
      const undone = await step(
        "profiles_undo_last_change",
        send("tools/call", { name: "profiles_undo_last_change", arguments: { profileId: scratch.id } })
      );
      const restored = undone.result?.structuredContent?.profile?.description;
      console.log(`${restored === "v1" ? "ok  " : "FAIL"} desfazer restaurou a descrição (${restored})`);
      if (restored !== "v1") failures++;
    }
  }

  const unknown = await send("tools/call", { name: "does_not_exist", arguments: {} });
  console.log(`${unknown.error ? "ok  " : "FAIL"} ferramenta desconhecida é rejeitada`);
  if (!unknown.error) failures++;
} catch (error) {
  failures++;
  console.error(`FAIL ${error.message}`);
} finally {
  child.stdin.end();
  child.kill();
}

console.log(failures === 0 ? "\nMCP smoke: tudo certo." : `\nMCP smoke: ${failures} falha(s).`);
process.exit(failures === 0 ? 0 : 1);
