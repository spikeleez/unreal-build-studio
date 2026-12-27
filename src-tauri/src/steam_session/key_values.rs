/// Section of Valve's KeyValues text format (`.vdf`). Keys are case-insensitive.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct KeyValues {
    entries: Vec<(String, KeyValue)>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum KeyValue {
    Text(String),
    Section(KeyValues),
}

enum Token {
    Text(String),
    Open,
    Close,
}

impl KeyValues {
    /// Reads as much as it can: a truncated file keeps the sections that were complete enough to use.
    pub fn parse(raw: &str) -> Self {
        let mut stack = vec![(String::new(), KeyValues::default())];
        let mut pending_key: Option<String> = None;
        for token in tokenize(raw) {
            match token {
                Token::Text(text) => match pending_key.take() {
                    Some(key) => push_entry(&mut stack, key, KeyValue::Text(text)),
                    None => pending_key = Some(text),
                },
                Token::Open => {
                    stack.push((pending_key.take().unwrap_or_default(), KeyValues::default()));
                }
                Token::Close => close_section(&mut stack),
            }
        }
        while stack.len() > 1 {
            close_section(&mut stack);
        }
        stack.pop().map(|(_, root)| root).unwrap_or_default()
    }

    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }

    pub fn section(&self, path: &[&str]) -> Option<&KeyValues> {
        path.iter().try_fold(self, |current, key| {
            current.entries.iter().find_map(|(name, value)| match value {
                KeyValue::Section(section) if name.eq_ignore_ascii_case(key) => Some(section),
                _ => None,
            })
        })
    }

    pub fn sections(&self) -> impl Iterator<Item = (&str, &KeyValues)> {
        self.entries.iter().filter_map(|(name, value)| match value {
            KeyValue::Section(section) => Some((name.as_str(), section)),
            KeyValue::Text(_) => None,
        })
    }

    pub fn text(&self, key: &str) -> Option<&str> {
        self.entries.iter().find_map(|(name, value)| match value {
            KeyValue::Text(text) if name.eq_ignore_ascii_case(key) => Some(text.as_str()),
            _ => None,
        })
    }
}

fn push_entry(stack: &mut [(String, KeyValues)], key: String, value: KeyValue) {
    if let Some((_, section)) = stack.last_mut() {
        section.entries.push((key, value));
    }
}

fn close_section(stack: &mut Vec<(String, KeyValues)>) {
    if stack.len() < 2 {
        return;
    }
    if let Some((name, section)) = stack.pop() {
        push_entry(stack, name, KeyValue::Section(section));
    }
}

fn tokenize(raw: &str) -> Vec<Token> {
    let mut tokens = Vec::new();
    let mut chars = raw.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '{' => tokens.push(Token::Open),
            '}' => tokens.push(Token::Close),
            '"' => {
                let mut text = String::new();
                while let Some(ch) = chars.next() {
                    match ch {
                        '"' => break,
                        '\\' => text.extend(chars.next().map(unescape)),
                        other => text.push(other),
                    }
                }
                tokens.push(Token::Text(text));
            }
            '/' if chars.peek() == Some(&'/') => {
                for ch in chars.by_ref() {
                    if ch == '\n' {
                        break;
                    }
                }
            }
            _ => {}
        }
    }
    tokens
}

fn unescape(c: char) -> char {
    match c {
        'n' => '\n',
        't' => '\t',
        other => other,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_nested_sections_with_case_insensitive_keys() {
        let root = KeyValues::parse(
            "\"InstallConfigStore\"\n{\n\t\"Software\"\n\t{\n\t\t\"valve\"\n\t\t{\n\t\t\t\"Path\"\t\t\"C:\\\\Steam \\\"x\\\"\"\n\t\t}\n\t}\n}\n",
        );
        let valve = root
            .section(&["InstallConfigStore", "software", "Valve"])
            .expect("nested section");
        assert_eq!(valve.text("path"), Some("C:\\Steam \"x\""));
        assert!(root.section(&["InstallConfigStore", "Missing"]).is_none());
    }

    #[test]
    fn keeps_what_was_read_from_a_truncated_or_unbalanced_file() {
        let truncated = KeyValues::parse("\"a\"\n{\n\t\"b\"\n\t{\n\t\t\"key\"\t\"value\"");
        assert_eq!(truncated.section(&["a", "b"]).and_then(|s| s.text("key")), Some("value"));

        let unbalanced = KeyValues::parse("}\n\"a\"\n{\n}\n}\n// comment { \"x\"\n\"k\" \"v\"");
        assert!(unbalanced.section(&["a"]).is_some_and(KeyValues::is_empty));
        assert_eq!(unbalanced.text("k"), Some("v"));
        assert!(KeyValues::parse("").is_empty());
    }
}
