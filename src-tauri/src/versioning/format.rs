use serde::{Deserialize, Serialize};
use std::cmp::Ordering;

const DEFAULT_TEMPLATE: &str = "{major}.{minor}.{patch}";

/// Numbers a template can show, from the most to the least significant.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum VersionPart {
    Major,
    Minor,
    Patch,
    Build,
}

impl VersionPart {
    const ALL: [(VersionPart, &'static str); 4] = [
        (VersionPart::Major, "{major}"),
        (VersionPart::Minor, "{minor}"),
        (VersionPart::Patch, "{patch}"),
        (VersionPart::Build, "{build}"),
    ];
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionNumber {
    pub major: u32,
    pub minor: u32,
    pub patch: u32,
    pub build: u32,
}

impl VersionNumber {
    pub fn get(&self, part: VersionPart) -> u32 {
        match part {
            VersionPart::Major => self.major,
            VersionPart::Minor => self.minor,
            VersionPart::Patch => self.patch,
            VersionPart::Build => self.build,
        }
    }

    pub fn set(&mut self, part: VersionPart, value: u32) {
        match part {
            VersionPart::Major => self.major = value,
            VersionPart::Minor => self.minor = value,
            VersionPart::Patch => self.patch = value,
            VersionPart::Build => self.build = value,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum Segment {
    Text(String),
    Number(VersionPart),
}

/// A version read from a text, with what comes right after it (stage, configuration...).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedVersion<'a> {
    pub number: VersionNumber,
    pub rest: &'a str,
}

/// Reads and compares versions the way a profile's template writes them. Numbers the template hides
/// never make two versions different.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VersionFormat {
    segments: Vec<Segment>,
    visible: Vec<VersionPart>,
}

impl VersionFormat {
    pub fn from_template(template: &str) -> Self {
        let template = if template.trim().is_empty() { DEFAULT_TEMPLATE } else { template.trim() };
        let mut segments = Vec::new();
        let mut text = String::new();
        let mut rest = template;
        while let Some(first) = rest.chars().next() {
            match VersionPart::ALL.iter().find(|(_, token)| rest.starts_with(token)) {
                Some((part, token)) => {
                    if !text.is_empty() {
                        segments.push(Segment::Text(std::mem::take(&mut text)));
                    }
                    segments.push(Segment::Number(*part));
                    rest = &rest[token.len()..];
                }
                None => {
                    text.push(first);
                    rest = &rest[first.len_utf8()..];
                }
            }
        }
        if !text.is_empty() {
            segments.push(Segment::Text(text));
        }

        let mut visible: Vec<VersionPart> = segments
            .iter()
            .filter_map(|segment| match segment {
                Segment::Number(part) => Some(*part),
                Segment::Text(_) => None,
            })
            .collect();
        visible.sort();
        visible.dedup();
        Self { segments, visible }
    }

    pub fn shows(&self, part: VersionPart) -> bool {
        self.visible.contains(&part)
    }

    pub fn least_significant(&self) -> Option<VersionPart> {
        self.visible.last().copied()
    }

    pub fn compare(&self, a: &VersionNumber, b: &VersionNumber) -> Ordering {
        self.visible
            .iter()
            .map(|part| a.get(*part).cmp(&b.get(*part)))
            .find(|order| order.is_ne())
            .unwrap_or(Ordering::Equal)
    }

    /// Reads a version from the start of `text`. A `v` before it is accepted even when the template has none.
    pub fn parse<'a>(&self, text: &'a str) -> Option<ParsedVersion<'a>> {
        let text = text.trim_start();
        self.match_at(text)
            .or_else(|| text.strip_prefix(['v', 'V']).and_then(|unprefixed| self.match_at(unprefixed)))
    }

    /// Looks for a version anywhere in a file or folder name.
    ///
    /// Templates with a single number are left out: any date or counter would pass for a version.
    pub fn find<'a>(&self, name: &'a str) -> Option<ParsedVersion<'a>> {
        if self.visible.len() < 2 {
            return None;
        }
        let mut previous: Option<char> = None;
        for (index, current) in name.char_indices() {
            let continues_number = previous.is_some_and(|c| c.is_ascii_digit() || c == '.');
            if !(continues_number && current.is_ascii_digit()) {
                if let Some(found) = self.match_at(&name[index..]) {
                    return Some(found);
                }
            }
            previous = Some(current);
        }
        None
    }

    fn match_at<'a>(&self, text: &'a str) -> Option<ParsedVersion<'a>> {
        let mut number = VersionNumber::default();
        let mut rest = text;
        for segment in &self.segments {
            match segment {
                Segment::Text(expected) => rest = strip_prefix_ignoring_case(rest, expected)?,
                Segment::Number(part) => {
                    let end = rest.find(|c: char| !c.is_ascii_digit()).unwrap_or(rest.len());
                    number.set(*part, rest[..end].parse().ok()?);
                    rest = &rest[end..];
                }
            }
        }
        // "0.1.0" inside "0.1.0.21" belongs to a longer version, written with another template.
        let mut following = rest.chars();
        let continues = following.next() == Some('.') && following.next().is_some_and(|c| c.is_ascii_digit());
        (!continues).then_some(ParsedVersion { number, rest })
    }
}

fn strip_prefix_ignoring_case<'a>(text: &'a str, prefix: &str) -> Option<&'a str> {
    let head = text.get(..prefix.len())?;
    head.eq_ignore_ascii_case(prefix).then(|| &text[prefix.len()..])
}

#[cfg(test)]
mod tests {
    use super::*;

    fn number(major: u32, minor: u32, patch: u32, build: u32) -> VersionNumber {
        VersionNumber { major, minor, patch, build }
    }

    fn four() -> VersionFormat {
        VersionFormat::from_template("{major}.{minor}.{patch}.{build}")
    }

    #[test]
    fn versions_are_found_inside_folder_and_file_names() {
        let found = four().find("26122026-0.1.0.21.dev").unwrap();
        assert_eq!(found, ParsedVersion { number: number(0, 1, 0, 21), rest: ".dev" });
        assert_eq!(four().find("EggSmash_internal_PC_v0.1.0.22-dev+b22.zip").unwrap().number, number(0, 1, 0, 22));
        assert_eq!(four().find("26-12-2026-PC").map(|found| found.number), None);
        assert_eq!(four().find("EggSmash.zip"), None);
    }

    #[test]
    fn a_longer_or_shorter_version_is_not_mistaken_for_this_format() {
        let three = VersionFormat::from_template("{major}.{minor}.{patch}");
        assert_eq!(three.find("Egg-0.1.0.21-dev"), None);
        assert_eq!(three.find("26122026-0.1.7.dev").unwrap().number, number(0, 1, 7, 0));
        assert_eq!(four().find("Egg-0.1.0-dev"), None);
    }

    #[test]
    fn templates_with_a_single_number_only_match_from_the_start() {
        let counter = VersionFormat::from_template("{build}");
        assert_eq!(counter.find("26122026-41"), None);
        assert_eq!(counter.parse("41").unwrap().number, number(0, 0, 0, 41));
    }

    #[test]
    fn typed_versions_may_carry_a_leading_v() {
        assert_eq!(four().parse(" v0.1.0.9-rc.1").unwrap(), ParsedVersion { number: number(0, 1, 0, 9), rest: "-rc.1" });
        let prefixed = VersionFormat::from_template("v{major}.{minor}");
        assert_eq!(prefixed.parse("V2.4").unwrap().number, number(2, 4, 0, 0));
    }

    #[test]
    fn only_the_numbers_on_display_are_compared() {
        let three = VersionFormat::from_template("");
        assert_eq!(three.compare(&number(1, 2, 3, 45), &number(1, 2, 3, 9)), Ordering::Equal);
        assert_eq!(four().compare(&number(1, 2, 3, 45), &number(1, 2, 3, 9)), Ordering::Greater);
        assert_eq!(four().compare(&number(0, 9, 9, 99), &number(1, 0, 0, 0)), Ordering::Less);
    }
}
