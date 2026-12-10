use rmcp::model::{GetPromptResult, JsonObject, Prompt, PromptArgument, PromptMessage, Role};
use serde_json::Value;

const DEFAULT_OPTIMIZE_RUNS: &str = "5";

struct PromptArgSpec {
    name: &'static str,
    description: &'static str,
    required: bool,
}

struct PromptSpec {
    name: &'static str,
    title: &'static str,
    description: &'static str,
    arguments: &'static [PromptArgSpec],
    render: fn(&PromptValues) -> String,
}

/// Argument values of one prompt request, with blanks treated as missing.
pub(crate) struct PromptValues(JsonObject);

impl PromptValues {
    fn get(&self, name: &str) -> Option<String> {
        let value = match self.0.get(name)? {
            Value::String(text) => text.trim().to_string(),
            Value::Null => return None,
            other => other.to_string(),
        };
        Some(value).filter(|v| !v.is_empty())
    }

    fn get_or(&self, name: &str, fallback: &str) -> String {
        self.get(name).unwrap_or_else(|| fallback.to_string())
    }
}

pub(crate) struct PromptCatalog {
    prompts: Vec<PromptSpec>,
}

impl Default for PromptCatalog {
    fn default() -> Self {
        Self {
            prompts: vec![
                PromptSpec {
                    name: "configurar_projeto_novo",
                    title: "Configurar projeto novo",
                    description: "Inspects a .uproject, creates a profile, proposes outputs and Steam, and runs the preflight.",
                    arguments: &[PromptArgSpec {
                        name: "uprojectPath",
                        description: "Full path of the .uproject file.",
                        required: true,
                    }],
                    render: render_new_project,
                },
                PromptSpec {
                    name: "otimizar_builds",
                    title: "Otimizar builds",
                    description: "Analyzes the latest builds of a profile and proposes changes backed by numbers, showing the diff before applying.",
                    arguments: &[
                        PromptArgSpec {
                            name: "profileId",
                            description: "Profile to analyze.",
                            required: true,
                        },
                        PromptArgSpec {
                            name: "runs",
                            description: "How many recent builds to analyze (default 5).",
                            required: false,
                        },
                    ],
                    render: render_optimize,
                },
                PromptSpec {
                    name: "organizar_saidas",
                    title: "Organizar saídas",
                    description: "Proposes and applies an output folder layout and storage targets (other disks, synced cloud folders).",
                    arguments: &[PromptArgSpec {
                        name: "profileId",
                        description: "Profile to organize. Without it, every profile is reviewed.",
                        required: false,
                    }],
                    render: render_organize_outputs,
                },
                PromptSpec {
                    name: "preparar_release_steam",
                    title: "Preparar release na Steam",
                    description: "Preflight, command and depot preview and a release checklist, ending with an upload that waits for approval in the app.",
                    arguments: &[
                        PromptArgSpec {
                            name: "profileId",
                            description: "Profile that uploads to Steam.",
                            required: true,
                        },
                        PromptArgSpec {
                            name: "steamBranch",
                            description: "Steam branch to set live, if different from the profile's.",
                            required: false,
                        },
                    ],
                    render: render_steam_release,
                },
                PromptSpec {
                    name: "auditar_perfis",
                    title: "Auditar perfis",
                    description: "Points out inconsistent or duplicated profiles and paths that no longer exist.",
                    arguments: &[],
                    render: render_audit_profiles,
                },
            ],
        }
    }
}

impl PromptCatalog {
    pub(crate) fn list(&self) -> Vec<Prompt> {
        self.prompts
            .iter()
            .map(|spec| {
                let arguments = spec
                    .arguments
                    .iter()
                    .map(|arg| {
                        PromptArgument::new(arg.name)
                            .with_description(arg.description)
                            .with_required(arg.required)
                    })
                    .collect();
                let mut prompt = Prompt::new(spec.name, Some(spec.description), Some(arguments));
                prompt.title = Some(spec.title.to_string());
                prompt
            })
            .collect()
    }

    pub(crate) fn render(
        &self,
        name: &str,
        arguments: Option<JsonObject>,
    ) -> Result<GetPromptResult, String> {
        let spec = self
            .prompts
            .iter()
            .find(|spec| spec.name == name)
            .ok_or_else(|| format!("Prompt desconhecido: {name}"))?;
        let values = PromptValues(arguments.unwrap_or_default());
        if let Some(missing) = spec
            .arguments
            .iter()
            .find(|arg| arg.required && values.get(arg.name).is_none())
        {
            return Err(format!("Argumento obrigatório ausente: {}", missing.name));
        }
        let text = (spec.render)(&values);
        Ok(
            GetPromptResult::new(vec![PromptMessage::new_text(Role::User, text)])
                .with_description(spec.description),
        )
    }
}

const SHARED_RULES: &str = "Rules: reply in the language I write in. Read before you write, and show me what will change before saving. \
Actions that need approval wait for me in the Unreal Build Studio window; if I deny one, stop and tell me instead of retrying.";

fn render_new_project(values: &PromptValues) -> String {
    let uproject = values.get_or("uprojectPath", "");
    format!(
        "Set up Unreal Build Studio for the project at `{uproject}`.\n\n\
1. Call env_get_overview and project_inspect to learn the engine, platforms, maps and whether the project already has a profile (profiles_list).\n\
2. If no profile uses this .uproject, create one with profiles_create, filling uprojectPath and sensible Unreal defaults for a first Development build. Use profiles_template to see the available fields.\n\
3. Propose an output layout: outputs_list_presets and outputs_preview_layout, then apply the one I pick with outputs_apply_preset.\n\
4. Ask whether the game ships on Steam. If it does, fill the Steam fields I give you (never ask for or show passwords; the app keeps them).\n\
5. Run pipeline_preflight and explain every blocking issue with the fix.\n\
6. Finish with a short summary of the profile and the command preview from pipeline_preview_commands. Do not start a build unless I ask.\n\n{SHARED_RULES}"
    )
}

fn render_optimize(values: &PromptValues) -> String {
    let profile_id = values.get_or("profileId", "");
    let runs = values.get_or("runs", DEFAULT_OPTIMIZE_RUNS);
    format!(
        "Help me make the builds of profile `{profile_id}` faster and lighter.\n\n\
1. profiles_get for the current settings and history_list (profileId, limit {runs}) for the latest builds.\n\
2. For the newest builds, call history_compare_runs to get time per stage, output size and new warnings. Use history_get_log when a stage or warning needs a closer look.\n\
3. Find where time and space go: slow stages, cook or compile flags, maps cooked but not needed, zipping, retention, Config Variant differences.\n\
4. Propose concrete changes, each with the expected gain and the evidence from the numbers. Rank them by impact.\n\
5. For the changes I accept, show the profiles_patch with dryRun first, then save it. Remind me that profiles_undo_last_change reverts it.\n\n{SHARED_RULES}"
    )
}

fn render_organize_outputs(values: &PromptValues) -> String {
    let scope = match values.get("profileId") {
        Some(profile_id) => format!("the outputs of profile `{profile_id}`"),
        None => "the outputs of all my profiles".to_string(),
    };
    format!(
        "Organize {scope} across my disks and cloud folders.\n\n\
1. outputs_get_disk_usage and outputs_cleanup_plan to see where builds are and how much space they take.\n\
2. outputs_list_presets and outputs_preview_layout to compare folder layouts; explain the tokens ({{Channel}}, {{Platform}}, {{Variant}}, {{Version}}...) the layout uses.\n\
3. storage_targets_list and storage_targets_detect to find other disks and Dropbox, Google Drive or OneDrive folders. Suggest which builds go where (fast SSD for testing, cloud for sharing) and the retention of each.\n\
4. Apply what I accept: outputs_apply_preset, storage_targets_save and profiles_patch for outputConfig.storageTargetIds and channel.\n\
5. Only then offer outputs_cleanup for old builds, listing exactly what would be deleted.\n\n{SHARED_RULES}"
    )
}

fn render_steam_release(values: &PromptValues) -> String {
    let profile_id = values.get_or("profileId", "");
    let branch = match values.get("steamBranch") {
        Some(branch) => format!(" Set the build live on Steam branch `{branch}`."),
        None => String::new(),
    };
    format!(
        "Prepare a Steam release with profile `{profile_id}`.{branch}\n\n\
1. profiles_get and pipeline_preflight; stop and explain if anything blocks the upload.\n\
2. pipeline_preview_commands to show the build and SteamCMD steps and the depot settings that will be used.\n\
3. history_list for the last successful build of this profile and history_compare_runs against it, so I see what changed since the last release.\n\
4. Give me a checklist: version and build number, Steam app and branch, Config Variant, maps, what changed, warnings worth fixing first.\n\
5. When I confirm, call pipeline_start for the full pipeline. The upload waits for my approval in the app. Follow it with pipeline_wait and report the Steam build id at the end.\n\n{SHARED_RULES}"
    )
}

fn render_audit_profiles(_values: &PromptValues) -> String {
    format!(
        "Audit my Unreal Build Studio profiles.\n\n\
1. profiles_list, then profiles_get for each profile, and env_get_overview for installed engines and tools.\n\
2. Point out: .uproject or output paths that no longer exist, engines not installed, duplicated profiles (profiles_diff helps), Steam settings without a depot, Config Variants that are selected but missing (variants_list), schedules pointing at removed profiles (schedules_list).\n\
3. For each finding give the severity and the fix. Apply fixes only after I agree, one profile at a time, with profiles_patch dryRun first.\n\n{SHARED_RULES}"
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn args(value: Value) -> Option<JsonObject> {
        value.as_object().cloned()
    }

    #[test]
    fn prompt_names_are_unique_and_listed_with_arguments() {
        let catalog = PromptCatalog::default();
        let prompts = catalog.list();
        let mut names: Vec<&str> = prompts.iter().map(|p| p.name.as_str()).collect();
        names.sort();
        names.dedup();
        assert_eq!(names.len(), prompts.len());
        let optimize = prompts.iter().find(|p| p.name == "otimizar_builds").unwrap();
        assert_eq!(optimize.arguments.as_ref().map(Vec::len), Some(2));
    }

    #[test]
    fn render_fills_arguments_and_requires_the_mandatory_ones() {
        let catalog = PromptCatalog::default();
        let result = catalog
            .render("otimizar_builds", args(json!({ "profileId": "abc", "runs": 8 })))
            .unwrap();
        let text = serde_json::to_string(&result.messages).unwrap();
        assert!(text.contains("`abc`"));
        assert!(text.contains("limit 8"));

        assert!(catalog
            .render("otimizar_builds", args(json!({ "profileId": "  " })))
            .is_err());
        assert!(catalog.render("auditar_perfis", None).is_ok());
        assert!(catalog.render("missing", None).is_err());
    }
}
