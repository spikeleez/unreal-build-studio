use serde::Serialize;
use serde_json::{Map, Value};

const MAX_DIFF_VALUE_CHARS: usize = 160;

/// RFC 7396 JSON Merge Patch: objects merge recursively, `null` removes a key,
/// anything else replaces the target value.
pub(crate) fn merge_patch(target: &mut Value, patch: &Value) {
    let Value::Object(patch_map) = patch else {
        *target = patch.clone();
        return;
    };
    if !target.is_object() {
        *target = Value::Object(Map::new());
    }
    if let Value::Object(target_map) = target {
        for (key, patch_value) in patch_map {
            if patch_value.is_null() {
                target_map.remove(key);
            } else {
                merge_patch(
                    target_map.entry(key.clone()).or_insert(Value::Null),
                    patch_value,
                );
            }
        }
    }
}

/// Top-level keys of `patch` that appear in `protected`.
pub(crate) fn touched_protected_keys<'a>(patch: &Value, protected: &[&'a str]) -> Vec<&'a str> {
    let Some(map) = patch.as_object() else {
        return Vec::new();
    };
    protected
        .iter()
        .copied()
        .filter(|key| map.contains_key(*key))
        .collect()
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct FieldChange {
    pub(crate) path: String,
    pub(crate) before: Option<Value>,
    pub(crate) after: Option<Value>,
}

impl FieldChange {
    pub(crate) fn describe(&self) -> String {
        format!(
            "{}: {} → {}",
            self.path,
            short(self.before.as_ref()),
            short(self.after.as_ref())
        )
    }
}

fn short(value: Option<&Value>) -> String {
    let Some(value) = value else {
        return "∅".to_string();
    };
    let text = value.to_string();
    if text.chars().count() <= MAX_DIFF_VALUE_CHARS {
        text
    } else {
        let cut: String = text.chars().take(MAX_DIFF_VALUE_CHARS).collect();
        format!("{cut}…")
    }
}

/// Leaf-level differences between two JSON documents, with dotted paths (`a.b[2].c`).
pub(crate) fn diff(before: &Value, after: &Value, ignored_keys: &[&str]) -> Vec<FieldChange> {
    let mut changes = Vec::new();
    diff_into(
        String::new(),
        Some(before),
        Some(after),
        ignored_keys,
        &mut changes,
    );
    changes
}

fn join(path: &str, key: &str) -> String {
    if path.is_empty() {
        key.to_string()
    } else {
        format!("{path}.{key}")
    }
}

fn diff_into(
    path: String,
    before: Option<&Value>,
    after: Option<&Value>,
    ignored_keys: &[&str],
    out: &mut Vec<FieldChange>,
) {
    match (before, after) {
        (Some(Value::Object(a)), Some(Value::Object(b))) => {
            let mut keys: Vec<&String> = a.keys().chain(b.keys()).collect();
            keys.sort();
            keys.dedup();
            for key in keys {
                if path.is_empty() && ignored_keys.contains(&key.as_str()) {
                    continue;
                }
                diff_into(join(&path, key), a.get(key), b.get(key), ignored_keys, out);
            }
        }
        (Some(Value::Array(a)), Some(Value::Array(b))) if a.len() == b.len() => {
            for (index, (x, y)) in a.iter().zip(b.iter()).enumerate() {
                diff_into(
                    format!("{path}[{index}]"),
                    Some(x),
                    Some(y),
                    ignored_keys,
                    out,
                );
            }
        }
        (a, b) if a != b => out.push(FieldChange {
            path,
            before: a.cloned(),
            after: b.cloned(),
        }),
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn merge_patch_follows_rfc_7396() {
        let mut doc = json!({ "a": "b", "c": { "d": "e", "f": "g" }, "list": [1, 2] });
        merge_patch(
            &mut doc,
            &json!({ "a": "z", "c": { "f": null, "h": 1 }, "list": [3] }),
        );
        assert_eq!(
            doc,
            json!({ "a": "z", "c": { "d": "e", "h": 1 }, "list": [3] })
        );

        let mut scalar = json!({ "a": 1 });
        merge_patch(&mut scalar, &json!(["x"]));
        assert_eq!(scalar, json!(["x"]));
    }

    #[test]
    fn protected_keys_are_detected_at_top_level_only() {
        let patch = json!({ "id": "x", "name": "n", "nested": { "createdAt": 1 } });
        assert_eq!(
            touched_protected_keys(&patch, &["id", "createdAt"]),
            vec!["id"]
        );
        assert!(touched_protected_keys(&json!(3), &["id"]).is_empty());
    }

    #[test]
    fn diff_reports_leaf_paths_and_skips_ignored_keys() {
        let before = json!({ "name": "A", "updatedAt": "1", "cfg": { "x": 1, "list": [1, 2] }, "gone": true });
        let after =
            json!({ "name": "B", "updatedAt": "2", "cfg": { "x": 1, "list": [1, 3], "new": "y" } });
        let changes = diff(&before, &after, &["updatedAt"]);
        let paths: Vec<&str> = changes.iter().map(|c| c.path.as_str()).collect();
        assert_eq!(paths, vec!["cfg.list[1]", "cfg.new", "gone", "name"]);
        assert_eq!(changes[2].after, None);
        assert_eq!(changes[3].describe(), "name: \"A\" → \"B\"");
    }

    #[test]
    fn diff_of_resized_arrays_is_one_change() {
        let changes = diff(&json!({ "l": [1] }), &json!({ "l": [1, 2] }), &[]);
        assert_eq!(changes.len(), 1);
        assert_eq!(changes[0].path, "l");
    }
}
