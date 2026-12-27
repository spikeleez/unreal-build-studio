use super::approval::{ApprovalRequest, APPROVAL_TIMEOUT};
use super::args::ToolArgs;
use super::audit::{AuditEntry, AuditLog};
use super::host::McpHost;
use super::policy;
use super::prompts::PromptCatalog;
use super::registry::{ProgressReporter, ToolContext, ToolInvocation, ToolRegistry};
use super::resources;
use rmcp::model::{
    CallToolRequestParams, CallToolResponse, CallToolResult, ContentBlock, GetPromptRequestParams,
    GetPromptResponse, Implementation, ListPromptsResult, ListResourceTemplatesResult,
    ListResourcesResult, ListToolsResult, PaginatedRequestParams, ReadResourceRequestParams,
    ReadResourceResponse, ServerCapabilities, ServerConfig,
};
use rmcp::service::RequestContext;
use rmcp::{ErrorData as McpError, RoleServer, ServerHandler};
use serde_json::Value;
use std::sync::Arc;
use std::time::Instant;
use tauri::{AppHandle, Manager};

const SERVER_NAME: &str = "unreal-build-studio";
const DISABLED_MESSAGE: &str = "O servidor MCP do Unreal Build Studio está desativado. Ative em Ajustes > Assistentes de IA (MCP) e tente de novo.";
const STALE_APPROVAL_MESSAGE: &str = "O alvo da ação mudou enquanto a aprovação estava aberta. Nada foi executado; leia o estado de novo e peça outra vez.";
const INSTRUCTIONS: &str = "Unreal Build Studio builds, packages and ships Unreal Engine games (including Steam uploads) from build profiles. \
Start with profiles_list and env_get_overview. Use profiles_get for the full profile JSON, history_list/history_get_log to diagnose builds and history_compare_runs to measure what changed between two builds (time per stage, size, new warnings), \
outputs_preview_layout to see where builds land (outputs_list_presets/outputs_apply_preset for ready-made layouts, outputs_cleanup_plan before freeing disk), variants_list/variants_preview for project Config Variants and pipeline_preflight before suggesting a run. \
profiles_patch edits a profile with a JSON Merge Patch (send expectedUpdatedAt from profiles_get); every change can be rolled back with profiles_undo_last_change. \
pipeline_start runs one build or a saved sequence of builds (sequenceId) and returns a runId right away; follow it with pipeline_wait (sends progress notifications when you pass a progressToken) or pipeline_status. \
outputs_list_packages lists the builds that mode steam_only can send to Steam without building again. \
queue_* manages the build queue and schedules_* the automatic schedules. \
variants_create/variants_set_entry/variants_remove_entry write Config Variants (only inside the project's Build/Variants) and variants_select picks the one a profile applies. \
storage_targets_* registers other disks and Dropbox/Google Drive/OneDrive folders that profiles copy builds to (outputConfig.storageTargetIds); copying to a cloud folder counts as publishing. \
Starting builds, uploads to Steam, schedules, deleting profiles and changing global settings wait for the user to approve in the app window; if they deny or do not answer, report it and do not retry in a loop. \
Secrets (Steam password and publisher key, GitHub PAT, webhook URLs) are never exposed.";

#[derive(Clone)]
pub(crate) struct StudioMcpServer {
    app: AppHandle,
    registry: Arc<ToolRegistry>,
    prompts: Arc<PromptCatalog>,
    audit: AuditLog,
}

impl StudioMcpServer {
    pub(crate) fn new(app: AppHandle, registry: Arc<ToolRegistry>, audit: AuditLog) -> Self {
        Self {
            app,
            registry,
            prompts: Arc::new(PromptCatalog::default()),
            audit,
        }
    }

    async fn run_invocation(
        &self,
        tool: &str,
        client: &str,
        invocation: ToolInvocation,
    ) -> Result<Value, String> {
        if let Some(describe) = invocation.approval {
            let draft = describe().await?;
            let grant = draft.grant.clone().filter(|_| !invocation.destructive);
            let preapproved = match &grant {
                Some(grant) => policy::is_granted(&self.app, grant).await?,
                None => false,
            };
            if preapproved {
                return (invocation.run)().await;
            }
            let request = ApprovalRequest {
                id: uuid::Uuid::new_v4().to_string(),
                client: client.to_string(),
                tool: tool.to_string(),
                title: draft.title.clone(),
                summary: draft.summary.clone(),
                details: draft.details.clone(),
                destructive: invocation.destructive,
                expires_at: (chrono::Utc::now()
                    + chrono::Duration::from_std(APPROVAL_TIMEOUT).unwrap_or_default())
                .to_rfc3339(),
                offered_grant: grant.clone(),
            };
            let remember = self
                .app
                .state::<McpHost>()
                .approvals()
                .request(&self.app, request)
                .await
                .into_result()?;
            if describe().await? != draft {
                return Err(STALE_APPROVAL_MESSAGE.to_string());
            }
            if let (true, Some(grant)) = (remember, &grant) {
                let _ = policy::remember(&self.app, grant).await;
            }
        }
        (invocation.run)().await
    }

    fn ensure_enabled(&self) -> Result<(), McpError> {
        if self.app.state::<McpHost>().is_enabled() {
            Ok(())
        } else {
            Err(McpError::invalid_request(DISABLED_MESSAGE, None))
        }
    }
}

fn client_name(context: &RequestContext<RoleServer>) -> String {
    context
        .peer
        .peer_info()
        .map(|info| info.client_info.name.clone())
        .unwrap_or_else(|| "desconhecido".to_string())
}

impl ServerHandler for StudioMcpServer {
    fn get_info(&self) -> ServerConfig {
        ServerConfig::new(
            ServerCapabilities::builder()
                .enable_tools()
                .enable_resources()
                .enable_prompts()
                .build(),
        )
        .with_server_info(Implementation::new(
            SERVER_NAME,
            self.app.package_info().version.to_string(),
        ))
        .with_instructions(INSTRUCTIONS)
    }

    async fn list_tools(
        &self,
        _request: Option<PaginatedRequestParams>,
        _context: RequestContext<RoleServer>,
    ) -> Result<ListToolsResult, McpError> {
        self.ensure_enabled()?;
        Ok(ListToolsResult::with_all_items(self.registry.tools()))
    }

    async fn call_tool(
        &self,
        request: CallToolRequestParams,
        context: RequestContext<RoleServer>,
    ) -> Result<CallToolResponse, McpError> {
        self.ensure_enabled()?;
        let args = ToolArgs::new(request.arguments);
        let arguments = args.as_value();
        let client = client_name(&context);
        let progress = context
            .meta
            .get_progress_token()
            .map(|token| ProgressReporter::new(context.peer.clone(), token));
        let ctx = ToolContext::new(self.app.clone(), client.clone()).with_progress(progress);
        let invocation = self
            .registry
            .prepare(&request.name, ctx, args)
            .ok_or_else(|| {
                McpError::invalid_params(format!("Ferramenta desconhecida: {}", request.name), None)
            })?;

        let started = Instant::now();
        let outcome = self
            .run_invocation(&request.name, &client, invocation)
            .await;
        let _ = self.audit.append(&AuditEntry {
            at: chrono::Utc::now().to_rfc3339(),
            client,
            tool: request.name.to_string(),
            arguments,
            ok: outcome.is_ok(),
            duration_ms: u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX),
            error: outcome.as_ref().err().cloned(),
        });

        let result = match outcome {
            Ok(value) => CallToolResult::structured(value),
            Err(message) => CallToolResult::error(vec![ContentBlock::text(message)]),
        };
        Ok(result.into())
    }

    async fn list_prompts(
        &self,
        _request: Option<PaginatedRequestParams>,
        _context: RequestContext<RoleServer>,
    ) -> Result<ListPromptsResult, McpError> {
        self.ensure_enabled()?;
        Ok(ListPromptsResult::with_all_items(self.prompts.list()))
    }

    async fn get_prompt(
        &self,
        request: GetPromptRequestParams,
        _context: RequestContext<RoleServer>,
    ) -> Result<GetPromptResponse, McpError> {
        self.ensure_enabled()?;
        self.prompts
            .render(&request.name, request.arguments)
            .map(Into::into)
            .map_err(|e| McpError::invalid_params(e, None))
    }

    async fn list_resources(
        &self,
        _request: Option<PaginatedRequestParams>,
        _context: RequestContext<RoleServer>,
    ) -> Result<ListResourcesResult, McpError> {
        self.ensure_enabled()?;
        let ctx = ToolContext::new(self.app.clone(), client_name(&_context));
        resources::list(&ctx)
            .await
            .map(ListResourcesResult::with_all_items)
            .map_err(|e| McpError::internal_error(e, None))
    }

    async fn list_resource_templates(
        &self,
        _request: Option<PaginatedRequestParams>,
        _context: RequestContext<RoleServer>,
    ) -> Result<ListResourceTemplatesResult, McpError> {
        self.ensure_enabled()?;
        Ok(ListResourceTemplatesResult::with_all_items(
            resources::templates(),
        ))
    }

    async fn read_resource(
        &self,
        request: ReadResourceRequestParams,
        context: RequestContext<RoleServer>,
    ) -> Result<ReadResourceResponse, McpError> {
        self.ensure_enabled()?;
        let ctx = ToolContext::new(self.app.clone(), client_name(&context));
        resources::read(&ctx, &request.uri)
            .await
            .map(Into::into)
            .map_err(|e| McpError::resource_not_found(e, None))
    }
}
