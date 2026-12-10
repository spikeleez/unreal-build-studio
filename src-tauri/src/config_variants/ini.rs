use super::types::{ConfigOverrideChange, ConfigOverrideOperation, OverlayMergeResult};
use std::collections::HashSet;

const DEFAULT_CLEAR_VALUE: &str = "ClearArray";

#[derive(Debug, Clone, PartialEq, Eq)]
struct IniEntry {
    operation: ConfigOverrideOperation,
    key: String,
    value: String,
}

impl IniEntry {
    fn parse(line: &str) -> Option<Self> {
        let trimmed = line.trim();
        let (raw_key, value) = trimmed.split_once('=')?;
        let raw_key = raw_key.trim();
        let mut chars = raw_key.chars();
        let first = chars.next()?;
        let (operation, key) = match operation_from_prefix(first) {
            Some(operation) => (operation, chars.as_str().trim()),
            None => (ConfigOverrideOperation::Set, raw_key),
        };
        if key.is_empty() {
            return None;
        }
        Some(Self {
            operation,
            key: key.to_string(),
            value: value.trim().to_string(),
        })
    }

    fn render(&self) -> String {
        format!(
            "{}{}={}",
            operation_prefix(self.operation),
            self.key,
            self.value
        )
    }

    fn has_key(&self, key: &str) -> bool {
        self.key.eq_ignore_ascii_case(key)
    }

    fn holds_value(&self, key: &str, value: &str) -> bool {
        self.has_key(key) && is_value_operation(self.operation) && self.value == value
    }
}

fn operation_from_prefix(prefix: char) -> Option<ConfigOverrideOperation> {
    match prefix {
        '+' => Some(ConfigOverrideOperation::AddUnique),
        '.' => Some(ConfigOverrideOperation::Add),
        '-' => Some(ConfigOverrideOperation::Remove),
        '!' => Some(ConfigOverrideOperation::Clear),
        _ => None,
    }
}

fn operation_prefix(operation: ConfigOverrideOperation) -> &'static str {
    match operation {
        ConfigOverrideOperation::Set => "",
        ConfigOverrideOperation::AddUnique => "+",
        ConfigOverrideOperation::Add => ".",
        ConfigOverrideOperation::Remove => "-",
        ConfigOverrideOperation::Clear => "!",
    }
}

fn is_value_operation(operation: ConfigOverrideOperation) -> bool {
    matches!(
        operation,
        ConfigOverrideOperation::Set
            | ConfigOverrideOperation::AddUnique
            | ConfigOverrideOperation::Add
    )
}

#[derive(Debug, Clone)]
enum IniLine {
    Entry { entry: IniEntry, raw: String },
    Other(String),
}

impl IniLine {
    fn parse(raw: &str) -> Self {
        let trimmed = raw.trim_start();
        if trimmed.is_empty() || trimmed.starts_with(';') || trimmed.starts_with('#') {
            return IniLine::Other(raw.to_string());
        }
        match IniEntry::parse(raw) {
            Some(entry) => IniLine::Entry {
                entry,
                raw: raw.to_string(),
            },
            None => IniLine::Other(raw.to_string()),
        }
    }

    fn from_entry(entry: IniEntry) -> Self {
        let raw = entry.render();
        IniLine::Entry { entry, raw }
    }

    fn entry(&self) -> Option<&IniEntry> {
        match self {
            IniLine::Entry { entry, .. } => Some(entry),
            IniLine::Other(_) => None,
        }
    }

    fn raw(&self) -> &str {
        match self {
            IniLine::Entry { raw, .. } => raw,
            IniLine::Other(raw) => raw,
        }
    }

    fn is_blank(&self) -> bool {
        matches!(self, IniLine::Other(raw) if raw.trim().is_empty())
    }
}

#[derive(Debug, Clone)]
struct IniSection {
    name: String,
    header: Option<String>,
    lines: Vec<IniLine>,
}

impl IniSection {
    fn new(name: &str) -> Self {
        Self {
            name: name.to_string(),
            header: Some(format!("[{name}]")),
            lines: Vec::new(),
        }
    }

    fn preamble() -> Self {
        Self {
            name: String::new(),
            header: None,
            lines: Vec::new(),
        }
    }

    fn is_named(&self, name: &str) -> bool {
        self.header.is_some() && self.name.eq_ignore_ascii_case(name)
    }

    fn entries(&self) -> impl Iterator<Item = (usize, &IniEntry)> {
        self.lines
            .iter()
            .enumerate()
            .filter_map(|(index, line)| line.entry().map(|entry| (index, entry)))
    }

    fn content_end(&self) -> usize {
        let mut end = self.lines.len();
        while end > 0 && self.lines[end - 1].is_blank() {
            end -= 1;
        }
        end
    }

    fn insertion_index_for(&self, key: &str) -> usize {
        self.entries()
            .filter(|(_, entry)| entry.has_key(key))
            .map(|(index, _)| index + 1)
            .last()
            .unwrap_or_else(|| self.content_end())
    }

    fn remove_where(&mut self, predicate: impl Fn(&IniEntry) -> bool) -> (usize, Option<usize>) {
        let mut removed = 0usize;
        let mut first_index = None;
        let mut index = 0usize;
        self.lines.retain(|line| {
            let current = index;
            index += 1;
            match line.entry() {
                Some(entry) if predicate(entry) => {
                    removed += 1;
                    first_index.get_or_insert(current);
                    false
                }
                _ => true,
            }
        });
        (removed, first_index)
    }

    fn insert_entry(&mut self, index: usize, entry: IniEntry) {
        let bounded = index.min(self.lines.len());
        self.lines.insert(bounded, IniLine::from_entry(entry));
    }

    fn ends_with_blank_line(&self) -> bool {
        self.lines.last().map(IniLine::is_blank).unwrap_or(false)
    }
}

#[derive(Debug, Clone)]
pub struct IniDocument {
    sections: Vec<IniSection>,
    line_ending: &'static str,
    trailing_newline: bool,
}

impl IniDocument {
    pub fn parse(raw: &str) -> Self {
        let line_ending = if raw.contains("\r\n") { "\r\n" } else { "\n" };
        let mut sections = vec![IniSection::preamble()];
        for raw_line in raw.lines() {
            let trimmed = raw_line.trim();
            if trimmed.starts_with('[') && trimmed.ends_with(']') && trimmed.len() >= 2 {
                let name = trimmed[1..trimmed.len() - 1].trim().to_string();
                sections.push(IniSection {
                    name,
                    header: Some(raw_line.to_string()),
                    lines: Vec::new(),
                });
                continue;
            }
            if let Some(current) = sections.last_mut() {
                current.lines.push(IniLine::parse(raw_line));
            }
        }
        Self {
            sections,
            line_ending,
            trailing_newline: raw.is_empty() || raw.ends_with('\n'),
        }
    }

    pub fn render(&self) -> String {
        let mut lines: Vec<&str> = Vec::new();
        for section in &self.sections {
            if let Some(header) = &section.header {
                lines.push(header);
            }
            lines.extend(section.lines.iter().map(IniLine::raw));
        }
        let mut out = lines.join(self.line_ending);
        if self.trailing_newline && !out.is_empty() {
            out.push_str(self.line_ending);
        }
        out
    }

    fn section_mut_or_insert(&mut self, name: &str) -> &mut IniSection {
        if let Some(index) = self.sections.iter().position(|s| s.is_named(name)) {
            return &mut self.sections[index];
        }
        if let Some(last) = self.sections.last_mut() {
            let has_content = last.header.is_some() || !last.lines.is_empty();
            if has_content && !last.ends_with_blank_line() {
                last.lines.push(IniLine::Other(String::new()));
            }
        }
        self.sections.push(IniSection::new(name));
        let last = self.sections.len() - 1;
        &mut self.sections[last]
    }

    /// Applies an Unreal-style overlay on top of this document, touching only the keys the overlay names.
    pub fn apply_overlay(
        &mut self,
        overlay: &IniDocument,
    ) -> (Vec<ConfigOverrideChange>, Vec<String>) {
        let mut changes = Vec::new();
        let mut warnings = Vec::new();
        for overlay_section in &overlay.sections {
            let entries: Vec<&IniEntry> =
                overlay_section.entries().map(|(_, entry)| entry).collect();
            if entries.is_empty() {
                continue;
            }
            if overlay_section.header.is_none() {
                warnings.push(format!(
                    "{} entrada(s) fora de qualquer [Seção] foram ignoradas.",
                    entries.len()
                ));
                continue;
            }
            let section = self.section_mut_or_insert(&overlay_section.name);
            let mut overridden_keys: HashSet<String> = HashSet::new();
            for entry in entries {
                changes.push(apply_entry(section, entry, &mut overridden_keys));
            }
        }
        (changes, warnings)
    }

    /// Writes one entry into an overlay file: a plain set replaces every line of the key,
    /// a clear replaces earlier clears and goes before the key's other lines, and the
    /// array operations are added once. Returns whether the document changed.
    pub fn upsert_entry(
        &mut self,
        section: &str,
        operation: ConfigOverrideOperation,
        key: &str,
        value: &str,
    ) -> bool {
        let before = self.render();
        let mut entry = IniEntry {
            operation,
            key: key.trim().to_string(),
            value: value.trim().to_string(),
        };
        if operation == ConfigOverrideOperation::Clear && entry.value.is_empty() {
            entry.value = DEFAULT_CLEAR_VALUE.to_string();
        }
        let target = self.section_mut_or_insert(section.trim());
        match operation {
            ConfigOverrideOperation::Set => {
                let (_, first_index) = target.remove_where(|e| e.has_key(&entry.key));
                let index = first_index.unwrap_or_else(|| target.content_end());
                target.insert_entry(index, entry);
            }
            ConfigOverrideOperation::Clear => {
                target.remove_where(|e| {
                    e.has_key(&entry.key) && e.operation == ConfigOverrideOperation::Clear
                });
                let index = target
                    .entries()
                    .find(|(_, e)| e.has_key(&entry.key))
                    .map(|(index, _)| index)
                    .unwrap_or_else(|| target.content_end());
                target.insert_entry(index, entry);
            }
            _ => {
                if !target.entries().any(|(_, e)| *e == entry) {
                    let index = target.insertion_index_for(&entry.key);
                    target.insert_entry(index, entry);
                }
            }
        }
        self.render() != before
    }

    /// Removes the entries of a key, optionally narrowed to one operation and value.
    /// A section left without any line is dropped. Returns how many entries were removed.
    pub fn remove_entries(
        &mut self,
        section: &str,
        key: &str,
        operation: Option<ConfigOverrideOperation>,
        value: Option<&str>,
    ) -> usize {
        let section_name = section.trim();
        let key = key.trim();
        let value = value.map(str::trim);
        let Some(index) = self.sections.iter().position(|s| s.is_named(section_name)) else {
            return 0;
        };
        let (removed, _) = self.sections[index].remove_where(|e| {
            e.has_key(key)
                && operation.map(|op| e.operation == op).unwrap_or(true)
                && value.map(|v| e.value == v).unwrap_or(true)
        });
        if removed > 0 && self.sections[index].content_end() == 0 {
            self.sections.remove(index);
            if index == self.sections.len() {
                if let Some(previous) = self.sections.last_mut() {
                    let end = previous.content_end();
                    previous.lines.truncate(end);
                }
            }
        }
        removed
    }
}

fn apply_entry(
    section: &mut IniSection,
    entry: &IniEntry,
    overridden_keys: &mut HashSet<String>,
) -> ConfigOverrideChange {
    let key = entry.key.as_str();
    let mut affected_entries = 0usize;
    let mut applied = true;

    match entry.operation {
        ConfigOverrideOperation::Set => {
            if overridden_keys.insert(key.to_ascii_lowercase()) {
                let (removed, first_index) = section.remove_where(|e| e.has_key(key));
                affected_entries = removed;
                let index = first_index.unwrap_or_else(|| section.content_end());
                section.insert_entry(index, entry.clone());
            } else {
                let index = section.insertion_index_for(key);
                section.insert_entry(index, entry.clone());
            }
        }
        ConfigOverrideOperation::AddUnique => {
            if section
                .entries()
                .any(|(_, e)| e.holds_value(key, &entry.value))
            {
                applied = false;
            } else {
                let index = section.insertion_index_for(key);
                section.insert_entry(index, entry.clone());
            }
        }
        ConfigOverrideOperation::Add => {
            let index = section.insertion_index_for(key);
            section.insert_entry(index, entry.clone());
        }
        ConfigOverrideOperation::Remove => {
            let (removed, _) = section.remove_where(|e| e.holds_value(key, &entry.value));
            affected_entries = removed;
            let already_present = section.entries().any(|(_, e)| e == entry);
            if !already_present {
                let index = section.insertion_index_for(key);
                section.insert_entry(index, entry.clone());
            }
        }
        ConfigOverrideOperation::Clear => {
            let (removed, first_index) = section.remove_where(|e| e.has_key(key));
            affected_entries = removed;
            let mut clear_entry = entry.clone();
            if clear_entry.value.is_empty() {
                clear_entry.value = DEFAULT_CLEAR_VALUE.to_string();
            }
            let index = first_index.unwrap_or_else(|| section.content_end());
            section.insert_entry(index, clear_entry);
            overridden_keys.insert(key.to_ascii_lowercase());
        }
    }

    ConfigOverrideChange {
        section: section.name.clone(),
        key: entry.key.clone(),
        operation: entry.operation,
        value: entry.value.clone(),
        affected_entries,
        applied,
    }
}

pub fn merge_ini_overlay(base: &str, overlay: &str) -> OverlayMergeResult {
    let mut document = IniDocument::parse(base);
    let overlay_document = IniDocument::parse(overlay);
    let (changes, warnings) = document.apply_overlay(&overlay_document);
    OverlayMergeResult {
        content: document.render(),
        changes,
        warnings,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const BASE: &str = "[/Script/Engine.GameEngine]\r\n+NetDriverDefinitions=(DefName=\"GameNetDriver\",DriverClassName=\"OnlineSubsystemSteam.SteamNetDriver\")\r\n\r\n[OnlineSubsystem]\r\nDefaultPlatformService=Steam\r\n\r\n[OnlineSubsystemSteam]\r\nbEnabled=true\r\nSteamDevAppId=2468100\r\n; keep this comment\r\nbInitServerOnClient=true\r\n";

    #[test]
    fn set_replaces_only_listed_keys_and_preserves_layout() {
        let overlay = "[OnlineSubsystem]\nDefaultPlatformService=Null\n\n[OnlineSubsystemSteam]\nbEnabled=false\n";
        let result = merge_ini_overlay(BASE, overlay);
        assert!(result.content.contains("DefaultPlatformService=Null\r\n"));
        assert!(result.content.contains("bEnabled=false\r\n"));
        assert!(result.content.contains("SteamDevAppId=2468100\r\n"));
        assert!(result.content.contains("; keep this comment\r\n"));
        assert!(!result.content.contains("DefaultPlatformService=Steam"));
        assert_eq!(
            result.content.matches("\r\n").count(),
            BASE.matches("\r\n").count()
        );
        assert!(result
            .changes
            .iter()
            .all(|c| c.applied && c.affected_entries == 1));
    }

    #[test]
    fn keys_and_sections_match_case_insensitively() {
        let overlay = "[onlinesubsystemsteam]\nsteamdevappid=480\n";
        let result = merge_ini_overlay(BASE, overlay);
        assert!(result.content.contains("steamdevappid=480"));
        assert!(!result.content.contains("SteamDevAppId=2468100"));
        assert_eq!(result.content.matches("[OnlineSubsystemSteam]").count(), 1);
    }

    #[test]
    fn missing_sections_are_appended_after_a_blank_line() {
        let overlay = "[/Script/Custom.Settings]\nbFlag=True\n";
        let result = merge_ini_overlay(BASE, overlay);
        assert!(result.content.ends_with(
            "bInitServerOnClient=true\r\n\r\n[/Script/Custom.Settings]\r\nbFlag=True\r\n"
        ));
    }

    #[test]
    fn array_operations_follow_unreal_semantics() {
        let base = "[Core.Log]\n+Paths=A\n+Paths=B\nOther=1\n";
        let overlay = "[Core.Log]\n+Paths=B\n+Paths=C\n-Paths=A\n.Paths=B\n";
        let result = merge_ini_overlay(base, overlay);
        assert_eq!(
            result.content,
            "[Core.Log]\n+Paths=B\n+Paths=C\n-Paths=A\n.Paths=B\nOther=1\n"
        );
        assert!(!result.changes[0].applied);
        assert_eq!(result.changes[2].affected_entries, 1);
    }

    #[test]
    fn clear_drops_existing_entries_before_new_additions() {
        let base = "[S]\n+Maps=/Game/A\n+Maps=/Game/B\nKeep=1\n";
        let overlay = "[S]\n!Maps=ClearArray\n+Maps=/Game/C\n";
        let result = merge_ini_overlay(base, overlay);
        assert_eq!(
            result.content,
            "[S]\n!Maps=ClearArray\n+Maps=/Game/C\nKeep=1\n"
        );
        assert_eq!(result.changes[0].affected_entries, 2);
    }

    #[test]
    fn repeated_plain_keys_in_overlay_are_all_kept() {
        let base = "[S]\nItem=Old\n";
        let overlay = "[S]\nItem=One\nItem=Two\n";
        let result = merge_ini_overlay(base, overlay);
        assert_eq!(result.content, "[S]\nItem=One\nItem=Two\n");
    }

    #[test]
    fn entries_outside_sections_are_reported_and_ignored() {
        let result = merge_ini_overlay("[S]\nA=1\n", "Loose=1\n[S]\nA=2\n");
        assert_eq!(result.content, "[S]\nA=2\n");
        assert_eq!(result.warnings.len(), 1);
    }

    #[test]
    fn upsert_set_replaces_every_line_of_the_key() {
        let mut doc = IniDocument::parse("[S]\r\nA=1\r\n+A=2\r\nB=3\r\n");
        assert!(doc.upsert_entry("s", ConfigOverrideOperation::Set, "a", "9"));
        assert_eq!(doc.render(), "[S]\r\na=9\r\nB=3\r\n");
        assert!(!doc.upsert_entry("S", ConfigOverrideOperation::Set, "a", "9"));
    }

    #[test]
    fn upsert_array_operations_are_added_once_and_clear_goes_first() {
        let mut doc = IniDocument::parse("[S]\n+Maps=/Game/A\n");
        assert!(doc.upsert_entry("S", ConfigOverrideOperation::AddUnique, "Maps", "/Game/B"));
        assert!(!doc.upsert_entry("S", ConfigOverrideOperation::AddUnique, "Maps", "/Game/B"));
        assert!(doc.upsert_entry("S", ConfigOverrideOperation::Clear, "Maps", ""));
        assert_eq!(
            doc.render(),
            "[S]\n!Maps=ClearArray\n+Maps=/Game/A\n+Maps=/Game/B\n"
        );
    }

    #[test]
    fn upsert_creates_missing_section_in_empty_file() {
        let mut doc = IniDocument::parse("");
        assert!(doc.upsert_entry("S", ConfigOverrideOperation::Set, "A", "1"));
        assert_eq!(doc.render(), "[S]\nA=1\n");
    }

    #[test]
    fn remove_entries_filters_and_drops_empty_sections() {
        let mut doc = IniDocument::parse("[A]\nX=1\n\n[S]\n+K=1\n+K=2\n");
        assert_eq!(doc.remove_entries("S", "k", None, Some("1")), 1);
        assert_eq!(doc.render(), "[A]\nX=1\n\n[S]\n+K=2\n");
        assert_eq!(
            doc.remove_entries("S", "K", Some(ConfigOverrideOperation::AddUnique), None),
            1
        );
        assert_eq!(doc.render(), "[A]\nX=1\n");
        assert_eq!(doc.remove_entries("Missing", "K", None, None), 0);
    }

    #[test]
    fn empty_base_produces_overlay_content() {
        let result = merge_ini_overlay("", "[S]\nA=1\n");
        assert_eq!(result.content, "[S]\nA=1\n");
    }
}
