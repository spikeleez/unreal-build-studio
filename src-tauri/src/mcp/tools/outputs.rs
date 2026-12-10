use super::super::args::ToolArgs;
use super::super::registry::{object_schema, ToolContext, ToolRegistry, ToolRisk, ToolSpec};
use super::{load_profile, to_value};
use crate::models::BuildProfile;
use crate::services::{previews, run_blocking, SourceContext};
use crate::{discovery, git_ops};
use serde_json::{json, Value};
use std::path::Path;

const LOCAL_SOURCE: &str = "local";

pub(super) fn register(registry: &mut ToolRegistry) {
    registry.register(
        ToolSpec {
            name: "outputs_preview_layout",
            title: "Prévia das pastas de saída",
            description: "Resolves where a profile's build folder and zip will be written, using the current git branch/commit unless overridden. Also returns the naming patterns in use.",
            input_schema: object_schema(
                json!({
                    "profileId": { "type": "string" },
                    "branch": { "type": "string", "description": "Override the branch used in {Branch}." },
                    "shortCommit": { "type": "string", "description": "Override the commit used in {ShortCommit}." }
                }),
                &["profileId"],
            ),
            risk: ToolRisk::Read,
        },
        |ctx, args| async move { preview_layout(&ctx, args).await },
    );
    registry.register(
        ToolSpec {
            name: "outputs_get_disk_usage",
            title: "Uso de disco das builds",
            description: "Free/total space of the volume holding a profile's output root (or a given folder) and the size of every tracked build stored there.",
            input_schema: object_schema(
                json!({
                    "profileId": { "type": "string" },
                    "rootPath": { "type": "string", "description": "Folder to inspect instead of the profile output root." }
                }),
                &[],
            ),
            risk: ToolRisk::Read,
        },
        |ctx, args| async move { disk_usage(&ctx, args).await },
    );
}

pub(super) struct ResolvedSource {
    pub(super) project_name: String,
    pub(super) branch: String,
    pub(super) short_commit: String,
}

impl ResolvedSource {
    pub(super) fn context(&self) -> SourceContext<'_> {
        SourceContext {
            project_name: &self.project_name,
            branch: &self.branch,
            short_commit: &self.short_commit,
        }
    }
}

pub(super) fn resolve_source(
    profile: &BuildProfile,
    branch: Option<String>,
    short_commit: Option<String>,
) -> ResolvedSource {
    let uproject = Path::new(&profile.uproject_path);
    let project_name = discovery::inspect_uproject(&profile.uproject_path)
        .map(|i| i.project_name)
        .unwrap_or_else(|_| {
            uproject
                .file_stem()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_default()
        });
    let needs_git = branch.is_none() || short_commit.is_none();
    let git = needs_git
        .then(|| {
            uproject
                .parent()
                .and_then(|dir| git_ops::inspect_git_repo(dir).ok())
        })
        .flatten();
    let git_branch = git.as_ref().and_then(|g| g.current_branch.clone());
    let git_commit = git.as_ref().and_then(|g| g.current_short_commit.clone());
    ResolvedSource {
        project_name,
        branch: branch
            .or(git_branch)
            .unwrap_or_else(|| LOCAL_SOURCE.to_string()),
        short_commit: short_commit
            .or(git_commit)
            .unwrap_or_else(|| LOCAL_SOURCE.to_string()),
    }
}

async fn preview_layout(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let profile = load_profile(ctx, args.required_str("profileId")?).await?;
    let branch = args.optional_str("branch");
    let short_commit = args.optional_str("shortCommit");
    run_blocking(move || {
        let source = resolve_source(&profile, branch, short_commit);
        let layout = previews::output_layout_preview(&profile, source.context());
        Ok(json!({
            "layout": to_value(&layout)?,
            "source": {
                "projectName": source.project_name,
                "branch": source.branch,
                "shortCommit": source.short_commit,
            },
            "outputConfig": to_value(&profile.output_config)?,
        }))
    })
    .await
}

async fn disk_usage(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let root_path = match (
        args.optional_str("rootPath"),
        args.optional_str("profileId"),
    ) {
        (Some(path), _) => path,
        (None, Some(profile_id)) => {
            load_profile(ctx, profile_id)
                .await?
                .output_config
                .output_root_dir
        }
        (None, None) => return Err("Informe profileId ou rootPath.".to_string()),
    };
    let history = ctx.state().history();
    let info = run_blocking(move || Ok(history.disk_volume_info(&root_path))).await?;
    to_value(&info)
}
