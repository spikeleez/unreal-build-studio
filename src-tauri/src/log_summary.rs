use crate::models::{BuildLogSummary, LogIssue};
use std::collections::HashMap;

const MAX_ISSUES_PER_LEVEL: usize = 60;

struct ParsedLine<'a> {
    timestamp: &'a str,
    stage: &'a str,
    level: &'a str,
    text: &'a str,
}

fn take_bracket(input: &str) -> Option<(&str, &str)> {
    let rest = input.strip_prefix('[')?;
    let end = rest.find(']')?;
    Some((&rest[..end], rest[end + 1..].trim_start()))
}

fn parse_line(line: &str) -> Option<ParsedLine<'_>> {
    let (timestamp, rest) = take_bracket(line)?;
    let (stage, rest) = take_bracket(rest)?;
    let (level, text) = take_bracket(rest)?;
    Some(ParsedLine {
        timestamp,
        stage,
        level,
        text,
    })
}

fn strip_unreal_prefixes(text: &str) -> &str {
    let mut current = text.trim();
    while let Some((inner, rest)) = take_bracket(current) {
        let looks_like_meta = inner
            .chars()
            .all(|c| c.is_ascii_digit() || matches!(c, '.' | '-' | ':' | ' '));
        if !looks_like_meta {
            break;
        }
        current = rest;
    }
    current
}

#[derive(Default)]
struct IssueBucket {
    order: Vec<String>,
    issues: HashMap<String, LogIssue>,
    total: usize,
}

impl IssueBucket {
    fn record(&mut self, parsed: &ParsedLine, normalized: &str) {
        self.total += 1;
        if let Some(existing) = self.issues.get_mut(normalized) {
            existing.occurrences += 1;
            return;
        }
        if self.order.len() >= MAX_ISSUES_PER_LEVEL {
            return;
        }
        self.order.push(normalized.to_string());
        self.issues.insert(
            normalized.to_string(),
            LogIssue {
                stage: parsed.stage.to_string(),
                level: parsed.level.to_string(),
                text: normalized.to_string(),
                occurrences: 1,
                first_seen_at: parsed.timestamp.to_string(),
            },
        );
    }

    fn into_sorted(mut self) -> (Vec<LogIssue>, usize) {
        let issues = self
            .order
            .iter()
            .filter_map(|key| self.issues.remove(key))
            .collect();
        (issues, self.total)
    }
}

pub fn summarize_log(content: &str) -> BuildLogSummary {
    let mut errors = IssueBucket::default();
    let mut warnings = IssueBucket::default();
    let mut total_lines = 0usize;

    for line in content.lines() {
        total_lines += 1;
        let Some(parsed) = parse_line(line) else {
            continue;
        };
        let normalized = strip_unreal_prefixes(parsed.text);
        if normalized.is_empty() {
            continue;
        }
        match parsed.level {
            "error" => errors.record(&parsed, normalized),
            "warn" => warnings.record(&parsed, normalized),
            _ => {}
        }
    }

    let (error_list, error_count) = errors.into_sorted();
    let (warning_list, warning_count) = warnings.into_sorted();
    BuildLogSummary {
        total_lines,
        error_count,
        warning_count,
        errors: error_list,
        warnings: warning_list,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn groups_repeated_errors_and_strips_unreal_timestamps() {
        let log = "\
[10:00:00] [unreal] [info] Starting
[10:00:01] [unreal] [error] [2026.01.01-10.00.01:000][  0]LogCook: Error: Missing asset /Game/A
[10:00:02] [unreal] [error] [2026.01.01-10.00.02:000][  1]LogCook: Error: Missing asset /Game/A
[10:00:03] [unreal] [warn] LogLinker: Warning: Something odd
[10:00:04] [steam] [error] ERROR! Failed to commit build
garbage line";
        let summary = summarize_log(log);
        assert_eq!(summary.total_lines, 6);
        assert_eq!(summary.error_count, 3);
        assert_eq!(summary.errors.len(), 2);
        assert_eq!(summary.errors[0].occurrences, 2);
        assert_eq!(summary.errors[0].text, "LogCook: Error: Missing asset /Game/A");
        assert_eq!(summary.errors[1].stage, "steam");
        assert_eq!(summary.warning_count, 1);
    }
}
