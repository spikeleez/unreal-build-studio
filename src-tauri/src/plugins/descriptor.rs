use crate::config_variants::decode_text;
use serde_json::Value;
use std::fs;
use std::path::Path;

/// What the app needs from a `.uplugin`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PluginDescriptor {
    pub friendly_name: String,
    pub version: String,
    /// Integer Unreal compares, which grows even when the name of the version stays the same.
    pub version_number: i64,
    pub has_code: bool,
    /// Plugins this one does not compile without.
    pub required_plugins: Vec<String>,
}

pub fn file_stem(uplugin_path: &Path) -> String {
    uplugin_path
        .file_stem()
        .map(|stem| stem.to_string_lossy().to_string())
        .unwrap_or_default()
}

pub fn is_descriptor(path: &Path) -> bool {
    path.extension()
        .is_some_and(|extension| extension.eq_ignore_ascii_case("uplugin"))
}

/// Unreal ignores the case of the keys.
fn field<'a>(value: &'a Value, name: &str) -> Option<&'a Value> {
    value
        .as_object()?
        .iter()
        .find(|(key, _)| key.eq_ignore_ascii_case(name))
        .map(|(_, value)| value)
}

fn text_field(value: &Value, name: &str) -> Option<String> {
    let text = field(value, name)?.as_str()?.trim();
    (!text.is_empty()).then(|| text.to_string())
}

fn bool_field(value: &Value, name: &str, default: bool) -> bool {
    field(value, name).and_then(Value::as_bool).unwrap_or(default)
}

fn list_field<'a>(value: &'a Value, name: &str) -> &'a [Value] {
    field(value, name)
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or_default()
}

impl PluginDescriptor {
    pub fn read(uplugin_path: &Path) -> Result<Self, String> {
        let bytes = fs::read(uplugin_path)
            .map_err(|e| format!("Não foi possível ler {}: {e}", uplugin_path.display()))?;
        decode_text(&bytes)
            .and_then(|decoded| Self::parse(&decoded.text, &file_stem(uplugin_path)))
            .map_err(|e| format!("O arquivo {} é inválido: {e}", uplugin_path.display()))
    }

    fn parse(raw: &str, fallback_name: &str) -> Result<Self, String> {
        let json: Value = serde_json::from_str(raw).map_err(|e| e.to_string())?;
        if !json.is_object() {
            return Err("não é a descrição de um plugin".to_string());
        }
        let version_number = field(&json, "Version").and_then(Value::as_i64).unwrap_or(0);
        Ok(Self {
            friendly_name: text_field(&json, "FriendlyName").unwrap_or_else(|| fallback_name.to_string()),
            version: text_field(&json, "VersionName").unwrap_or_else(|| version_number.max(1).to_string()),
            version_number,
            has_code: !list_field(&json, "Modules").is_empty(),
            required_plugins: list_field(&json, "Plugins")
                .iter()
                .filter(|plugin| bool_field(plugin, "Enabled", true) && !bool_field(plugin, "Optional", false))
                .filter_map(|plugin| text_field(plugin, "Name"))
                .collect(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_what_a_package_needs() {
        let descriptor = PluginDescriptor::parse(
            r#"{
                "FileVersion": 3, "Version": 7, "VersionName": "1.2", "friendlyName": "Common Sessions",
                "Modules": [{ "Name": "CommonSessions", "Type": "Runtime" }],
                "Plugins": [
                    { "Name": "OnlineSubsystem", "Enabled": true },
                    { "Name": "Niagara", "Enabled": true, "Optional": true },
                    { "Name": "Chooser", "Enabled": false }
                ]
            }"#,
            "CommonSessions",
        )
        .unwrap();
        assert_eq!(descriptor.friendly_name, "Common Sessions");
        assert_eq!((descriptor.version.as_str(), descriptor.version_number), ("1.2", 7));
        assert!(descriptor.has_code);
        assert_eq!(descriptor.required_plugins, vec!["OnlineSubsystem"]);
    }

    #[test]
    fn falls_back_to_the_file_name_and_the_version_number() {
        let descriptor = PluginDescriptor::parse(r#"{ "Version": 3, "FriendlyName": " " }"#, "Dash").unwrap();
        assert_eq!(descriptor.friendly_name, "Dash");
        assert_eq!(descriptor.version, "3");
        assert!(!descriptor.has_code);
        assert_eq!(PluginDescriptor::parse("{}", "Dash").unwrap().version, "1");
        assert!(PluginDescriptor::parse("[]", "Dash").is_err());
    }
}
