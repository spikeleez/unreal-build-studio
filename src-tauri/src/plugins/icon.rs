use crate::git_ops::base64_encode;
use ring::digest::{digest, SHA256};
use std::fs;
use std::path::Path;

const MAX_ICON_BYTES: u64 = 2 * 1024 * 1024;

/// Icons Unreal copies into every new plugin, which say nothing about it.
const TEMPLATE_ICON_HASHES: [&str; 2] = [
    "f7239efaeefbd82de33ebe18518e50de075ea4188a468a9e4991396433d2275f",
    "d23ec0ac61d3c2cf4a400867be998533b33445113717e8bfb9169a913bf19ca8",
];

fn sha256_hex(bytes: &[u8]) -> String {
    digest(&SHA256, bytes)
        .as_ref()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

/// The icon of the plugin, unless it has none or still uses the one of the template.
pub fn read_custom_icon(uplugin_path: &Path) -> Option<String> {
    let path = uplugin_path.parent()?.join("Resources").join("Icon128.png");
    if fs::metadata(&path).ok()?.len() > MAX_ICON_BYTES {
        return None;
    }
    let bytes = fs::read(&path).ok()?;
    if bytes.is_empty() || TEMPLATE_ICON_HASHES.contains(&sha256_hex(&bytes).as_str()) {
        return None;
    }
    Some(format!("data:image/png;base64,{}", base64_encode(&bytes)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hashes_match_the_usual_notation() {
        assert_eq!(
            sha256_hex(b"abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }

    #[test]
    fn a_plugin_without_an_icon_has_none() {
        let dir = std::env::temp_dir().join(format!("ubs_icon_{}", uuid::Uuid::new_v4()));
        let uplugin = dir.join("Dash.uplugin");
        assert_eq!(read_custom_icon(&uplugin), None);
        fs::create_dir_all(dir.join("Resources")).unwrap();
        fs::write(dir.join("Resources").join("Icon128.png"), b"abc").unwrap();
        assert_eq!(read_custom_icon(&uplugin).as_deref(), Some("data:image/png;base64,YWJj"));
        let _ = fs::remove_dir_all(&dir);
    }
}
