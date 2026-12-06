use crate::models::ReleaseKind;

pub const PENDING_HOTFIX_HEADING: &str = "## [Hotfix pendente]";

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub struct SemVer {
    pub major: u64,
    pub minor: u64,
    pub patch: u64,
}

impl SemVer {
    pub fn parse(raw: &str) -> Option<Self> {
        let trimmed = raw.trim().trim_start_matches(['v', 'V']);
        let core = trimmed.split(['-', '+']).next()?;
        let mut parts = core.split('.');
        let major = parts.next()?.parse().ok()?;
        let minor = parts.next()?.parse().ok()?;
        let patch = parts.next()?.parse().ok()?;
        if parts.next().is_some() {
            return None;
        }
        Some(Self {
            major,
            minor,
            patch,
        })
    }

    pub fn same_line(&self, other: &SemVer) -> bool {
        self.major == other.major && self.minor == other.minor
    }
}

impl std::fmt::Display for SemVer {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}.{}.{}", self.major, self.minor, self.patch)
    }
}

#[derive(Debug, Clone)]
pub struct ChangelogSection {
    pub version: Option<SemVer>,
    pub title: String,
    pub kind: ReleaseKind,
    pub markdown: String,
}

pub fn classify_release_kind(text: &str) -> ReleaseKind {
    let heading = text
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .unwrap_or_default();
    if heading.to_ascii_lowercase().contains("hotfix") && !is_pending_heading(heading) {
        ReleaseKind::Hotfix
    } else {
        ReleaseKind::Release
    }
}

fn is_pending_heading(line: &str) -> bool {
    line.trim_start().starts_with(PENDING_HOTFIX_HEADING)
}

fn version_in_heading(heading: &str) -> Option<SemVer> {
    heading
        .split(|c: char| !(c.is_ascii_alphanumeric() || c == '.'))
        .filter(|token| !token.is_empty())
        .find_map(SemVer::parse)
}

fn finish_section(heading: &str, body: &[&str]) -> ChangelogSection {
    let mut markdown = std::iter::once(heading)
        .chain(body.iter().copied())
        .collect::<Vec<&str>>()
        .join("\n")
        .trim()
        .to_string();
    if markdown.ends_with("---") {
        markdown = markdown.trim_end_matches("---").trim().to_string();
    }
    ChangelogSection {
        version: version_in_heading(heading),
        title: heading.trim_start_matches('#').trim().to_string(),
        kind: classify_release_kind(heading),
        markdown,
    }
}

pub fn parse_sections(markdown: &str) -> Vec<ChangelogSection> {
    let normalized = markdown.replace("\r\n", "\n");
    let mut sections = Vec::new();
    let mut heading: Option<&str> = None;
    let mut body: Vec<&str> = Vec::new();

    for line in normalized.lines() {
        if line.starts_with("## ") {
            if let Some(current) = heading.take() {
                if !is_pending_heading(current) {
                    sections.push(finish_section(current, &body));
                }
            }
            heading = Some(line);
            body.clear();
        } else if heading.is_some() {
            body.push(line);
        }
    }
    if let Some(current) = heading {
        if !is_pending_heading(current) {
            sections.push(finish_section(current, &body));
        }
    }
    sections
}

pub fn find_section<'a>(
    sections: &'a [ChangelogSection],
    version: &SemVer,
) -> Option<&'a ChangelogSection> {
    sections
        .iter()
        .find(|section| section.version.as_ref() == Some(version))
}

pub fn hotfixes_for_line<'a>(
    sections: &'a [ChangelogSection],
    up_to: &SemVer,
) -> Vec<&'a ChangelogSection> {
    let mut hotfixes: Vec<&ChangelogSection> = sections
        .iter()
        .filter(|section| section.kind == ReleaseKind::Hotfix)
        .filter(|section| {
            section
                .version
                .map(|v| v.same_line(up_to) && v <= *up_to)
                .unwrap_or(false)
        })
        .collect();
    hotfixes.sort_by_key(|section| std::cmp::Reverse(section.version));
    hotfixes
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = "# Changelog\n\n---\n\n## [Hotfix pendente]\n\n- ainda não publicado\n\n## [v2.0.2] — Hotfix · Ajustes\n\n### Correções\n\n- b\n\n---\n\n## [v2.0.1] — Hotfix\n\n- a\n\n---\n\n## [v2.0.0] — Grande versão\n\n- x\n\n---\n\n## [v1.1.1] — Hotfix\n\n- antigo\n";

    #[test]
    fn parse_skips_pending_and_classifies_kinds() {
        let sections = parse_sections(SAMPLE);
        assert_eq!(sections.len(), 4);
        assert_eq!(sections[0].version, SemVer::parse("2.0.2"));
        assert_eq!(sections[0].kind, ReleaseKind::Hotfix);
        assert_eq!(sections[2].kind, ReleaseKind::Release);
        assert!(!sections[0].markdown.ends_with("---"));
        assert!(sections[0].markdown.starts_with("## [v2.0.2]"));
    }

    #[test]
    fn hotfixes_are_limited_to_the_installed_line() {
        let sections = parse_sections(SAMPLE);
        let current = SemVer::parse("2.0.1").unwrap();
        let hotfixes = hotfixes_for_line(&sections, &current);
        assert_eq!(hotfixes.len(), 1);
        assert_eq!(hotfixes[0].version, Some(current));

        let newest = SemVer::parse("v2.0.2").unwrap();
        let all = hotfixes_for_line(&sections, &newest);
        assert_eq!(all.len(), 2);
        assert_eq!(all[0].version, Some(newest));
    }

    #[test]
    fn classify_release_kind_reads_first_heading() {
        assert_eq!(
            classify_release_kind("## [v2.0.1] — Hotfix\n- a"),
            ReleaseKind::Hotfix
        );
        assert_eq!(
            classify_release_kind("## [v2.0.0] — Big\n- hotfix mentioned later"),
            ReleaseKind::Release
        );
        assert_eq!(
            classify_release_kind(PENDING_HOTFIX_HEADING),
            ReleaseKind::Release
        );
    }

    #[test]
    fn semver_parse_rejects_garbage() {
        assert!(SemVer::parse("2.0").is_none());
        assert!(SemVer::parse("abc").is_none());
        assert_eq!(
            SemVer::parse("V2.1.0-beta.1").map(|v| v.to_string()),
            Some("2.1.0".to_string())
        );
    }
}
