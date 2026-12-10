use super::args::ToolArgs;
use crate::AppState;
use rmcp::model::{JsonObject, Tool, ToolAnnotations};
use serde_json::Value;
use std::collections::BTreeMap;
use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;
use tauri::{AppHandle, Manager, State};

pub(crate) type ToolFuture = Pin<Box<dyn Future<Output = Result<Value, String>> + Send>>;
type ToolHandler = Arc<dyn Fn(ToolContext, ToolArgs) -> ToolFuture + Send + Sync>;

/// How much a tool can change. Drives the MCP annotations advertised to clients.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum ToolRisk {
    Read,
}

impl ToolRisk {
    fn annotations(self, title: &str) -> ToolAnnotations {
        match self {
            ToolRisk::Read => ToolAnnotations::with_title(title)
                .read_only(true)
                .destructive(false)
                .idempotent(true)
                .open_world(false),
        }
    }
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

/// Everything a tool handler may reach. Cheap to clone; handlers own their copy.
#[derive(Clone)]
pub(crate) struct ToolContext {
    app: AppHandle,
}

impl ToolContext {
    pub(crate) fn new(app: AppHandle) -> Self {
        Self { app }
    }

    pub(crate) fn app(&self) -> &AppHandle {
        &self.app
    }

    pub(crate) fn state(&self) -> State<'_, AppState> {
        self.app.state::<AppState>()
    }
}

struct RegisteredTool {
    spec: ToolSpec,
    handler: ToolHandler,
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
        let name = spec.name;
        let handler: ToolHandler = Arc::new(move |ctx, args| Box::pin(handler(ctx, args)));
        let previous = self.tools.insert(name, RegisteredTool { spec, handler });
        debug_assert!(previous.is_none(), "duplicate MCP tool: {name}");
    }

    pub(crate) fn tools(&self) -> Vec<Tool> {
        self.tools.values().map(|t| t.spec.to_tool()).collect()
    }

    pub(crate) fn invoke(
        &self,
        name: &str,
        ctx: ToolContext,
        args: ToolArgs,
    ) -> Option<ToolFuture> {
        self.tools.get(name).map(|t| (t.handler)(ctx, args))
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
