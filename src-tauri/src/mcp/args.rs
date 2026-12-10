use rmcp::model::JsonObject;
use serde::de::DeserializeOwned;
use serde_json::Value;

/// Typed accessors over the raw `arguments` object of a tool call.
#[derive(Debug, Default, Clone)]
pub(crate) struct ToolArgs(JsonObject);

impl ToolArgs {
    pub(crate) fn new(raw: Option<JsonObject>) -> Self {
        Self(raw.unwrap_or_default())
    }

    pub(crate) fn as_value(&self) -> Value {
        Value::Object(self.0.clone())
    }

    pub(crate) fn optional_str(&self, key: &str) -> Option<String> {
        self.0
            .get(key)
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|v| !v.is_empty())
            .map(str::to_string)
    }

    pub(crate) fn required_str(&self, key: &str) -> Result<String, String> {
        self.optional_str(key)
            .ok_or_else(|| format!("Parâmetro obrigatório ausente: {key}"))
    }

    pub(crate) fn optional_usize(&self, key: &str) -> Option<usize> {
        self.0
            .get(key)
            .and_then(Value::as_u64)
            .and_then(|v| usize::try_from(v).ok())
    }

    pub(crate) fn optional_as<T: DeserializeOwned>(&self, key: &str) -> Result<Option<T>, String> {
        match self.0.get(key) {
            None | Some(Value::Null) => Ok(None),
            Some(value) => serde_json::from_value(value.clone())
                .map(Some)
                .map_err(|e| format!("Parâmetro inválido {key}: {e}")),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn args(value: Value) -> ToolArgs {
        ToolArgs::new(value.as_object().cloned())
    }

    #[test]
    fn strings_are_trimmed_and_blank_is_missing() {
        let a = args(json!({ "id": "  abc ", "blank": "   " }));
        assert_eq!(a.optional_str("id").as_deref(), Some("abc"));
        assert!(a.optional_str("blank").is_none());
        assert!(a.required_str("missing").unwrap_err().contains("missing"));
    }

    #[test]
    fn typed_values_report_bad_input() {
        let a = args(json!({ "limit": 5, "mode": "full_pipeline", "bad": 3 }));
        assert_eq!(a.optional_usize("limit"), Some(5));
        let mode: Option<crate::models::PipelineActionMode> = a.optional_as("mode").unwrap();
        assert_eq!(mode, Some(crate::models::PipelineActionMode::FullPipeline));
        let bad: Result<Option<String>, String> = a.optional_as("bad");
        assert!(bad.is_err());
    }
}
