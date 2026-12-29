use std::fs;
use std::path::{Path, PathBuf};

/// The path with links and short names resolved, written the way every program accepts.
pub fn real_path(path: &Path) -> Option<PathBuf> {
    let canonical = fs::canonicalize(path).ok()?;
    let plain = without_verbatim_prefix(&canonical.to_string_lossy());
    Some(plain.map_or(canonical, PathBuf::from))
}

/// Windows writes canonical paths as `\\?\C:\Game`, which Git and Unreal do not understand.
fn without_verbatim_prefix(path: &str) -> Option<String> {
    let plain = path.strip_prefix(r"\\?\")?;
    Some(plain.strip_prefix(r"UNC\").map_or_else(|| plain.to_string(), |share| format!(r"\\{share}")))
}

/// Case- and separator-insensitive key for comparing Windows paths.
pub fn normalize_path_key(path: &str) -> String {
    path.trim()
        .replace('/', "\\")
        .trim_end_matches('\\')
        .to_lowercase()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn verbatim_paths_are_written_plainly() {
        assert_eq!(without_verbatim_prefix(r"\\?\C:\Game").as_deref(), Some(r"C:\Game"));
        assert_eq!(without_verbatim_prefix(r"\\?\UNC\nas\Game").as_deref(), Some(r"\\nas\Game"));
        assert_eq!(without_verbatim_prefix(r"C:\Game"), None);
    }

    #[test]
    fn keys_ignore_case_separators_and_trailing_slash() {
        assert_eq!(
            normalize_path_key("D:/Projects/Game/Game.uproject"),
            normalize_path_key(" d:\\projects\\game\\GAME.uproject ")
        );
        assert_eq!(normalize_path_key("C:\\UE_5.4\\"), "c:\\ue_5.4");
    }
}
