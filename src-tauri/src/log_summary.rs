use crate::models::{BuildLogSummary, LogIssue};
use serde::Serialize;
use std::collections::HashMap;

const SECONDS_PER_DAY: u64 = 24 * 60 * 60;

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

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StageTiming {
    pub stage: String,
    pub duration_secs: u64,
    pub lines: usize,
}

fn clock_seconds(timestamp: &str) -> Option<u64> {
    let mut parts = timestamp.split(':');
    let hours: u64 = parts.next()?.trim().parse().ok()?;
    let minutes: u64 = parts.next()?.trim().parse().ok()?;
    let seconds: u64 = parts.next()?.trim().parse().ok()?;
    if parts.next().is_some() || hours > 23 || minutes > 59 || seconds > 59 {
        return None;
    }
    Some(hours * 3600 + minutes * 60 + seconds)
}

/// Time spent per stage, from the wall-clock stamps of the log lines, in order of first appearance.
/// Log stamps carry no date, so a stamp earlier than the previous one is taken as the next day.
pub fn stage_timings(content: &str) -> Vec<StageTiming> {
    let mut timings: Vec<StageTiming> = Vec::new();
    let mut current: Option<(usize, u64)> = None;
    let mut day_offset = 0u64;
    let mut last_clock: Option<u64> = None;
    let mut last_elapsed = 0u64;

    for line in content.lines() {
        let Some(parsed) = parse_line(line) else {
            continue;
        };
        let Some(clock) = clock_seconds(parsed.timestamp) else {
            continue;
        };
        if last_clock.is_some_and(|previous| clock < previous) {
            day_offset += SECONDS_PER_DAY;
        }
        last_clock = Some(clock);
        let elapsed = clock + day_offset;
        last_elapsed = elapsed;

        let index = match timings.iter().position(|t| t.stage == parsed.stage) {
            Some(index) => index,
            None => {
                timings.push(StageTiming {
                    stage: parsed.stage.to_string(),
                    duration_secs: 0,
                    lines: 0,
                });
                timings.len() - 1
            }
        };
        timings[index].lines += 1;
        match current {
            Some((current_index, _)) if current_index == index => {}
            Some((current_index, started)) => {
                timings[current_index].duration_secs += elapsed.saturating_sub(started);
                current = Some((index, elapsed));
            }
            None => current = Some((index, elapsed)),
        }
    }
    if let Some((index, started)) = current {
        timings[index].duration_secs += last_elapsed.saturating_sub(started);
    }
    timings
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

    #[test]
    fn stage_timings_follow_stage_changes_and_midnight() {
        let log = "\
[23:59:00] [git] [info] fetch
[23:59:30] [git] [info] done
[23:59:50] [unreal] [info] cook
[00:01:50] [unreal] [warn] slow
[00:02:00] [git] [info] tag
[00:02:05] [zip] [info] zip
not a log line
[00:02:35] [zip] [info] done";
        let timings = stage_timings(log);
        assert_eq!(
            timings,
            vec![
                StageTiming { stage: "git".to_string(), duration_secs: 55, lines: 3 },
                StageTiming { stage: "unreal".to_string(), duration_secs: 130, lines: 2 },
                StageTiming { stage: "zip".to_string(), duration_secs: 30, lines: 2 },
            ]
        );
        assert!(stage_timings("").is_empty());
    }
}
