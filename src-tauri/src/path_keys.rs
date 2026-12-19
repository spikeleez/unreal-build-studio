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
    fn keys_ignore_case_separators_and_trailing_slash() {
        assert_eq!(
            normalize_path_key("D:/Projects/Game/Game.uproject"),
            normalize_path_key(" d:\\projects\\game\\GAME.uproject ")
        );
        assert_eq!(normalize_path_key("C:\\UE_5.4\\"), "c:\\ue_5.4");
    }
}
