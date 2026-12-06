use crate::models::{HookStage, PipelineHook};
use crate::runner::{run_streaming_cmd_line_with_env, ActiveRunControl, LogSink};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Default)]
pub struct HookContext {
    values: BTreeMap<&'static str, String>,
}

impl HookContext {
    pub fn set(&mut self, key: &'static str, value: impl Into<String>) {
        self.values.insert(key, value.into());
    }

    pub fn to_env(&self, stage: HookStage) -> Vec<(String, String)> {
        let mut env: Vec<(String, String)> = self
            .values
            .iter()
            .map(|(k, v)| (format!("UBS_{k}"), v.clone()))
            .collect();
        env.push(("UBS_HOOK_STAGE".to_string(), stage.as_str().to_string()));
        env
    }

    pub fn project_dir(&self) -> Option<PathBuf> {
        self.values
            .get("PROJECT_DIR")
            .filter(|v| !v.trim().is_empty())
            .map(PathBuf::from)
    }
}

pub struct HookRunner<'a> {
    hooks: &'a [PipelineHook],
    sink: &'a LogSink,
    control: &'a ActiveRunControl,
}

impl<'a> HookRunner<'a> {
    pub fn new(hooks: &'a [PipelineHook], sink: &'a LogSink, control: &'a ActiveRunControl) -> Self {
        Self { hooks, sink, control }
    }

    fn hooks_for(&self, stage: HookStage) -> impl Iterator<Item = &'a PipelineHook> {
        self.hooks
            .iter()
            .filter(move |h| h.enabled && h.stage == stage && !h.command.trim().is_empty())
    }

    pub fn run(&self, stage: HookStage, context: &HookContext) -> Result<(), String> {
        let env = context.to_env(stage);
        for hook in self.hooks_for(stage) {
            let label = if hook.label.trim().is_empty() {
                hook.command.trim()
            } else {
                hook.label.trim()
            };
            self.sink
                .emit("hook", "stage", &format!("Hook [{}]: {label}", stage.as_str()));

            let working_dir = resolve_working_dir(hook, context);
            let outcome = run_streaming_cmd_line_with_env(
                hook.command.trim(),
                working_dir.as_deref(),
                "hook",
                self.sink,
                self.control,
                &env,
            );

            let failure = match outcome {
                Ok(0) => None,
                Ok(code) => Some(format!("Hook '{label}' terminou com código {code}.")),
                Err(err) => Some(format!("Hook '{label}' falhou: {err}")),
            };

            match failure {
                None => self.sink.emit("hook", "success", &format!("Hook '{label}' concluído.")),
                Some(message) if hook.continue_on_error && !self.is_cancelled() => {
                    self.sink.emit("hook", "warn", &format!("{message} Continuando (ignorar falha ativo)."));
                }
                Some(message) => return Err(message),
            }
        }
        Ok(())
    }

    fn is_cancelled(&self) -> bool {
        self.control
            .cancelled
            .load(std::sync::atomic::Ordering::SeqCst)
    }
}

fn resolve_working_dir(hook: &PipelineHook, context: &HookContext) -> Option<PathBuf> {
    let configured = hook.working_dir.trim();
    if configured.is_empty() {
        return context.project_dir();
    }
    let path = Path::new(configured);
    if path.is_absolute() {
        return Some(path.to_path_buf());
    }
    context
        .project_dir()
        .map(|base| base.join(path))
        .or_else(|| Some(path.to_path_buf()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hook_context_exports_prefixed_variables() {
        let mut ctx = HookContext::default();
        ctx.set("VERSION", "1.2.3");
        ctx.set("PROJECT_DIR", "C:\\Game");
        let env = ctx.to_env(HookStage::AfterUnreal);
        assert!(env.contains(&("UBS_VERSION".to_string(), "1.2.3".to_string())));
        assert!(env.contains(&("UBS_HOOK_STAGE".to_string(), "after_unreal".to_string())));
        assert_eq!(ctx.project_dir(), Some(PathBuf::from("C:\\Game")));
    }
}
