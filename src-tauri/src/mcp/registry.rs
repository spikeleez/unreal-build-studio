use super::args::ToolArgs;
use super::policy::ApprovalGrant;
use crate::AppState;
use rmcp::model::{JsonObject, ProgressNotificationParam, ProgressToken, Tool, ToolAnnotations};
use rmcp::{Peer, RoleServer};
use serde_json::Value;
use std::collections::BTreeMap;
use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;
use tauri::{AppHandle, Manager, State};

pub(crate) type ToolFuture = Pin<Box<dyn Future<Output = Result<Value, String>> + Send>>;
pub(crate) type ApprovalFuture =
    Pin<Box<dyn Future<Output = Result<ApprovalDraft, String>> + Send>>;
type ToolHandler = Arc<dyn Fn(ToolContext, ToolArgs) -> ToolFuture + Send + Sync>;
type ApprovalDescriber = Arc<dyn Fn(ToolContext, ToolArgs) -> ApprovalFuture + Send + Sync>;
pub(crate) type ApprovalCheck = Box<dyn Fn() -> ApprovalFuture + Send + Sync>;

/// How much a tool can change. Drives the MCP annotations and whether the user must
/// approve the call in the app before it runs.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum ToolRisk {
    Read,
    Write,
    Sensitive,
    Destructive,
}

impl ToolRisk {
    pub(crate) fn requires_approval(self) -> bool {
        matches!(self, ToolRisk::Sensitive | ToolRisk::Destructive)
    }

    fn annotations(self, title: &str) -> ToolAnnotations {
        let base = ToolAnnotations::with_title(title).open_world(false);
        match self {
            ToolRisk::Read => base.read_only(true).destructive(false).idempotent(true),
            ToolRisk::Write | ToolRisk::Sensitive => {
                base.read_only(false).destructive(false).idempotent(false)
            }
            ToolRisk::Destructive => base.read_only(false).destructive(true).idempotent(false),
        }
    }
}

/// What the approval dialog shows before a sensitive or destructive tool runs.
/// `grant` offers a standing permission; when the user already gave it the call runs without asking.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct ApprovalDraft {
    pub(crate) title: String,
    pub(crate) summary: String,
    pub(crate) details: Vec<String>,
    pub(crate) grant: Option<ApprovalGrant>,
}

pub(crate) struct ToolSpec {
    pub(crate) name: &'static str,
    pub(crate) title: &'static str,
    pub(crate) description: &'static str,
    pub(crate) input_schema: Value,
    pub(crate) risk: ToolRisk,
}

impl ToolSpec {
    fn to_tool(&self) -> Tool {
        let schema: JsonObject = self.input_schema.as_object().cloned().unwrap_or_default();
        Tool::new(self.name, self.description, Arc::new(schema))
            .with_title(self.title)
            .with_annotations(self.risk.annotations(self.title))
    }
}

/// Sends MCP progress notifications for the request that asked for them.
#[derive(Clone)]
pub(crate) struct ProgressReporter {
    peer: Peer<RoleServer>,
    token: ProgressToken,
}

impl ProgressReporter {
    pub(crate) fn new(peer: Peer<RoleServer>, token: ProgressToken) -> Self {
        Self { peer, token }
    }

    pub(crate) async fn report(&self, progress: f64, total: Option<f64>, message: &str) {
        let mut param = ProgressNotificationParam::new(self.token.clone(), progress)
            .with_message(message);
        param.total = total;
        let _ = self.peer.notify_progress(param).await;
    }
}

/// Everything a tool handler may reach. Cheap to clone; handlers own their copy.
#[derive(Clone)]
pub(crate) struct ToolContext {
    app: AppHandle,
    client: String,
    progress: Option<ProgressReporter>,
}

impl ToolContext {
    pub(crate) fn new(app: AppHandle, client: String) -> Self {
        Self {
            app,
            client,
            progress: None,
        }
    }

    pub(crate) fn with_progress(mut self, progress: Option<ProgressReporter>) -> Self {
        self.progress = progress;
        self
    }

    pub(crate) fn progress(&self) -> Option<&ProgressReporter> {
        self.progress.as_ref()
    }

    pub(crate) fn app(&self) -> &AppHandle {
        &self.app
    }

    pub(crate) fn client(&self) -> &str {
        &self.client
    }

    pub(crate) fn state(&self) -> State<'_, AppState> {
        self.app.state::<AppState>()
    }
}

struct RegisteredTool {
    spec: ToolSpec,
    handler: ToolHandler,
    describe_approval: Option<ApprovalDescriber>,
}

/// A prepared call. When `approval` is present the caller must get the user's consent
/// for the described action before invoking `run`. The description can be rebuilt to
/// confirm nothing changed while the user was deciding.
pub(crate) struct ToolInvocation {
    pub(crate) approval: Option<ApprovalCheck>,
    pub(crate) destructive: bool,
    pub(crate) run: Box<dyn FnOnce() -> ToolFuture + Send>,
}

#[derive(Default)]
pub(crate) struct ToolRegistry {
    tools: BTreeMap<&'static str, RegisteredTool>,
}

impl ToolRegistry {
    pub(crate) fn register<F, Fut>(&mut self, spec: ToolSpec, handler: F)
    where
        F: Fn(ToolContext, ToolArgs) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = Result<Value, String>> + Send + 'static,
    {
        debug_assert!(
            !spec.risk.requires_approval(),
            "{} needs register_with_approval",
            spec.name
        );
        self.insert(spec, handler, None);
    }

    pub(crate) fn register_with_approval<D, DFut, F, Fut>(
        &mut self,
        spec: ToolSpec,
        describe: D,
        handler: F,
    ) where
        D: Fn(ToolContext, ToolArgs) -> DFut + Send + Sync + 'static,
        DFut: Future<Output = Result<ApprovalDraft, String>> + Send + 'static,
        F: Fn(ToolContext, ToolArgs) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = Result<Value, String>> + Send + 'static,
    {
        let describe: ApprovalDescriber = Arc::new(move |ctx, args| Box::pin(describe(ctx, args)));
        self.insert(spec, handler, Some(describe));
    }

    fn insert<F, Fut>(
        &mut self,
        spec: ToolSpec,
        handler: F,
        describe_approval: Option<ApprovalDescriber>,
    ) where
        F: Fn(ToolContext, ToolArgs) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = Result<Value, String>> + Send + 'static,
    {
        let name = spec.name;
        let handler: ToolHandler = Arc::new(move |ctx, args| Box::pin(handler(ctx, args)));
        let previous = self.tools.insert(
            name,
            RegisteredTool {
                spec,
                handler,
                describe_approval,
            },
        );
        debug_assert!(previous.is_none(), "duplicate MCP tool: {name}");
    }

    pub(crate) fn tools(&self) -> Vec<Tool> {
        self.tools.values().map(|t| t.spec.to_tool()).collect()
    }

    pub(crate) fn prepare(
        &self,
        name: &str,
        ctx: ToolContext,
        args: ToolArgs,
    ) -> Option<ToolInvocation> {
        let tool = self.tools.get(name)?;
        let approval: Option<ApprovalCheck> = if tool.spec.risk.requires_approval() {
            let describe = tool.describe_approval.clone();
            let (describe_ctx, describe_args) = (ctx.clone(), args.clone());
            Some(Box::new(move || -> ApprovalFuture {
                match describe.as_ref() {
                    Some(describe) => describe(describe_ctx.clone(), describe_args.clone()),
                    None => Box::pin(async {
                        Err("Ferramenta sem descrição de aprovação.".to_string())
                    }),
                }
            }))
        } else {
            None
        };
        let handler = Arc::clone(&tool.handler);
        Some(ToolInvocation {
            approval,
            destructive: tool.spec.risk == ToolRisk::Destructive,
            run: Box::new(move || handler(ctx, args)),
        })
    }
}

pub(crate) fn object_schema(properties: Value, required: &[&str]) -> Value {
    serde_json::json!({
        "type": "object",
        "properties": properties,
        "required": required,
        "additionalProperties": false,
    })
}

pub(crate) fn empty_schema() -> Value {
    object_schema(serde_json::json!({}), &[])
}
