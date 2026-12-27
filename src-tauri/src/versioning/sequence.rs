use super::format::{VersionFormat, VersionNumber, VersionPart};
use super::{advance_semver, version_label};
use crate::models::{
    BuildHistoryEntry, BuildStatus, BuildVersionPin, KnownBuild, KnownBuildSource, SmartIncrementMode,
    VersionChoice, VersionConfig, VersionLedger,
};
use std::cmp::Ordering;

const STAGE_SEPARATORS: &[char] = &['-', '_', '.', '+', ' '];

/// Whether the entry's version is taken. A build whose upload failed still exists, while runs that
/// only send an existing build never take a version of their own.
pub fn consumes_version(entry: &BuildHistoryEntry) -> bool {
    entry.has_packaged_build() || (entry.stages_executed.is_empty() && entry.status == BuildStatus::Success)
}

pub fn number_of_config(cfg: &VersionConfig) -> VersionNumber {
    VersionNumber { major: cfg.major, minor: cfg.minor, patch: cfg.patch, build: cfg.build_number }
}

/// Reads a recorded version, also when it was written with an older template of the profile.
pub(super) fn number_of_label(format: &VersionFormat, label: &str, build_number: u32) -> Option<VersionNumber> {
    if let Some(parsed) = format.parse(label) {
        let mut number = parsed.number;
        if !format.shows(VersionPart::Build) {
            number.build = build_number;
        }
        return Some(number);
    }
    super::parse_semver_triplet(label)
        .map(|(major, minor, patch)| VersionNumber { major, minor, patch, build: build_number })
}

fn stage_of_label(format: &VersionFormat, label: &str) -> Option<String> {
    format.parse(label).map(|parsed| parsed.rest.trim_matches(STAGE_SEPARATORS).to_string())
}

/// The number that follows `last`, always higher than it in what the template shows.
pub(super) fn advance(cfg: &VersionConfig, format: &VersionFormat, last: &VersionNumber) -> VersionNumber {
    let (major, minor, patch) = advance_semver(last.major, last.minor, last.patch, cfg.smart_increment_mode);
    let by_mode = VersionNumber { major, minor, patch, build: last.build.saturating_add(1) };
    let moves_a_part = !matches!(
        cfg.smart_increment_mode,
        SmartIncrementMode::BuildOnly | SmartIncrementMode::Manual
    );
    if moves_a_part && format.compare(&by_mode, last) == Ordering::Greater {
        return by_mode;
    }
    let mut next = VersionNumber { build: last.build.saturating_add(1), ..*last };
    if let Some(part) = format.least_significant().filter(|part| *part != VersionPart::Build) {
        next.set(part, last.get(part).saturating_add(1));
    }
    next
}

pub fn known_from_history(cfg: &VersionConfig, entry: &BuildHistoryEntry) -> Option<KnownBuild> {
    if !consumes_version(entry) {
        return None;
    }
    let format = VersionFormat::from_template(&cfg.version_template);
    Some(KnownBuild {
        number: number_of_label(&format, &entry.version, entry.build_number)?,
        version: entry.version.clone(),
        stage: stage_of_label(&format, &entry.version),
        configuration: Some(entry.configuration.clone()),
        platform: Some(entry.platform.clone()),
        source: KnownBuildSource::History,
        in_progress: false,
        author: entry.author.clone(),
        built_at: if entry.finished_at.trim().is_empty() { &entry.started_at } else { &entry.finished_at }.clone(),
        run_id: Some(entry.id.clone()),
    })
}

pub(super) fn known_from_ledger(cfg: &VersionConfig, ledger: &VersionLedger) -> Option<KnownBuild> {
    let format = VersionFormat::from_template(&cfg.version_template);
    let number = number_of_label(&format, &ledger.last_version, ledger.last_build_number).or_else(|| {
        (ledger.last_build_number > 0).then_some(VersionNumber {
            major: ledger.last_major,
            minor: ledger.last_minor,
            patch: ledger.last_patch,
            build: ledger.last_build_number,
        })
    })?;
    let some_text = |text: &String| (!text.trim().is_empty()).then(|| text.clone());
    Some(KnownBuild {
        number,
        version: some_text(&ledger.last_version).unwrap_or_else(|| version_label(cfg, &number)),
        stage: stage_of_label(&format, &ledger.last_version),
        configuration: some_text(&ledger.last_configuration),
        platform: some_text(&ledger.last_platform),
        source: KnownBuildSource::Ledger,
        in_progress: false,
        author: ledger.last_author.clone(),
        built_at: ledger.last_build_at_iso.clone(),
        run_id: None,
    })
}

/// Decides the version of a build from every build known to exist, wherever it was made.
pub struct VersionSequence<'a> {
    cfg: &'a VersionConfig,
    format: VersionFormat,
    builds: Vec<KnownBuild>,
}

impl<'a> VersionSequence<'a> {
    pub fn new(cfg: &'a VersionConfig, mut builds: Vec<KnownBuild>) -> Self {
        let recorded = cfg.version_ledger.as_ref().and_then(|ledger| known_from_ledger(cfg, ledger));
        builds.extend(recorded.filter(|ledger| !builds.iter().any(|build| build.number == ledger.number)));
        Self { cfg, format: VersionFormat::from_template(&cfg.version_template), builds }
    }

    /// The highest version with a finished build: what `Repeat` builds again.
    pub fn last(&self) -> Option<&KnownBuild> {
        self.highest(|build| !build.in_progress)
    }

    /// The highest versions, and the latest builds of each first.
    pub fn newest(&self, limit: usize) -> Vec<KnownBuild> {
        let mut builds = self.builds.clone();
        builds.sort_by(|a, b| self.by_version_then_date(b, a));
        builds.truncate(limit);
        builds
    }

    pub fn builds_with(&self, number: &VersionNumber) -> Vec<&KnownBuild> {
        self.builds
            .iter()
            .filter(|build| self.format.compare(&build.number, number) == Ordering::Equal)
            .collect()
    }

    pub fn resolve(&self, choice: &VersionChoice) -> Result<BuildVersionPin, String> {
        match choice {
            VersionChoice::Next => Ok(self.next()),
            VersionChoice::Repeat => self
                .last()
                .map(|build| self.pin(build.number, build.stage.as_deref()))
                .ok_or_else(|| "Ainda não existe uma build deste projeto para repetir a versão.".to_string()),
            VersionChoice::Exact { version } => self.exact(version),
        }
    }

    pub fn next(&self) -> BuildVersionPin {
        let planned = number_of_config(self.cfg);
        let mut number = match self.highest(|_| true) {
            Some(last) if self.format.compare(&planned, &last.number) != Ordering::Greater => {
                advance(self.cfg, &self.format, &last.number)
            }
            _ => planned,
        };
        self.fill_hidden_build(&mut number);
        self.pin(number, None)
    }

    fn exact(&self, typed: &str) -> Result<BuildVersionPin, String> {
        let example = version_label(self.cfg, &self.next().number());
        let Some(parsed) = self.format.parse(typed) else {
            return Err(format!("Digite a versão no formato deste projeto, como {example}."));
        };
        let stage = parsed.rest.trim_matches(STAGE_SEPARATORS);
        if !stage.chars().all(|c| c.is_ascii_alphanumeric() || STAGE_SEPARATORS.contains(&c)) {
            return Err(format!("'{stage}' não pode fazer parte da versão. Use letras, números e pontos, como {example}."));
        }
        let mut number = parsed.number;
        match self.builds.iter().find(|build| self.format.compare(&build.number, &number) == Ordering::Equal) {
            Some(existing) => number = existing.number,
            None => self.fill_hidden_build(&mut number),
        }
        Ok(self.pin(number, (!stage.is_empty()).then_some(stage)))
    }

    /// Steam descriptions may still show a build number the version does not, so it never repeats.
    fn fill_hidden_build(&self, number: &mut VersionNumber) {
        if self.format.shows(VersionPart::Build) {
            return;
        }
        let highest = self.builds.iter().map(|build| build.number.build).max();
        number.build = self.cfg.build_number.max(highest.map_or(0, |build| build.saturating_add(1)));
    }

    fn pin(&self, number: VersionNumber, stage: Option<&str>) -> BuildVersionPin {
        BuildVersionPin {
            major: number.major,
            minor: number.minor,
            patch: number.patch,
            build_number: number.build,
            pre_release: stage.unwrap_or(&self.cfg.pre_release).to_string(),
            version_template: self.cfg.version_template.clone(),
        }
    }

    fn highest(&self, accepts: impl Fn(&KnownBuild) -> bool) -> Option<&KnownBuild> {
        self.builds
            .iter()
            .filter(|build| accepts(build))
            .max_by(|a, b| self.by_version_then_date(a, b))
    }

    fn by_version_then_date(&self, a: &KnownBuild, b: &KnownBuild) -> Ordering {
        self.format.compare(&a.number, &b.number).then_with(|| a.built_at.cmp(&b.built_at))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::UNREAL_STAGE;
    use crate::versioning::tests::{history_entry, version_config};

    const FOUR: &str = "{major}.{minor}.{patch}.{build}";

    /// The profile of the bug report: the counter stayed at 21 because its mode never advanced.
    fn stuck_config() -> VersionConfig {
        VersionConfig {
            major: 0,
            minor: 1,
            patch: 0,
            build_number: 21,
            smart_increment_mode: SmartIncrementMode::Manual,
            ..version_config(FOUR, "dev")
        }
    }

    fn built(cfg: &VersionConfig, version: &str, configuration: &str) -> KnownBuild {
        let entry = history_entry("p1", 0, version, BuildStatus::Success);
        KnownBuild {
            configuration: Some(configuration.to_string()),
            source: KnownBuildSource::Cloud,
            ..known_from_history(cfg, &entry).unwrap()
        }
    }

    fn label(cfg: &VersionConfig, builds: &[KnownBuild], choice: VersionChoice) -> String {
        VersionSequence::new(cfg, builds.to_vec()).resolve(&choice).unwrap().label(cfg)
    }

    fn exact(version: &str) -> VersionChoice {
        VersionChoice::Exact { version: version.to_string() }
    }

    #[test]
    fn next_follows_the_highest_build_even_from_a_teammate() {
        let cfg = stuck_config();
        let mine = built(&cfg, "0.1.0.21-dev", "Shipping");
        let theirs = built(&cfg, "0.1.0.22-dev", "Shipping");
        assert_eq!(label(&cfg, &[], VersionChoice::Next), "0.1.0.21-dev");
        assert_eq!(label(&cfg, std::slice::from_ref(&mine), VersionChoice::Next), "0.1.0.22-dev");
        assert_eq!(label(&cfg, &[theirs, mine], VersionChoice::Next), "0.1.0.23-dev");
    }

    #[test]
    fn repeat_keeps_the_number_and_ignores_a_build_still_running() {
        let cfg = stuck_config();
        let finished = built(&cfg, "0.1.0.22-dev", "Shipping");
        let running = KnownBuild { in_progress: true, ..built(&cfg, "0.1.0.23-dev", "Shipping") };
        let builds = [running, finished];
        assert_eq!(label(&cfg, &builds, VersionChoice::Repeat), "0.1.0.22-dev");
        assert_eq!(label(&cfg, &builds, VersionChoice::Next), "0.1.0.24-dev");
        assert!(VersionSequence::new(&cfg, Vec::new()).resolve(&VersionChoice::Repeat).is_err());
    }

    #[test]
    fn a_version_planned_ahead_of_every_build_is_the_next_one() {
        let cfg = VersionConfig { minor: 2, build_number: 1, ..stuck_config() };
        assert_eq!(label(&cfg, &[built(&cfg, "0.1.0.22-dev", "Shipping")], VersionChoice::Next), "0.2.0.1-dev");
        assert_eq!(label(&cfg, &[built(&cfg, "0.2.0.1-dev", "Shipping")], VersionChoice::Next), "0.2.0.2-dev");
    }

    #[test]
    fn typed_versions_are_checked_against_the_format() {
        let cfg = stuck_config();
        let builds = [built(&cfg, "0.1.0.21-alpha", "Shipping")];
        assert_eq!(label(&cfg, &builds, exact("v0.3.0.0")), "0.3.0.0-dev");
        assert_eq!(label(&cfg, &builds, exact("0.1.0.21-alpha")), "0.1.0.21-alpha");

        let sequence = VersionSequence::new(&cfg, builds.to_vec());
        for invalid in ["0.3.0", "0.3.0.1.2", "abc", "", "0.3.0.1-a/b"] {
            let err = sequence.resolve(&exact(invalid)).unwrap_err();
            assert!(err.contains("0.1.0.22-dev"), "{invalid}: {err}");
        }
        let repeated = sequence.resolve(&exact("0.1.0.21")).unwrap();
        assert_eq!(sequence.builds_with(&repeated.number()).len(), 1);
        assert!(sequence.builds_with(&sequence.next().number()).is_empty());
    }

    #[test]
    fn a_hidden_build_number_never_repeats_on_new_versions() {
        let cfg = VersionConfig { build_number: 7, ..version_config("{major}.{minor}.{patch}", "") };
        let entry = history_entry("p1", 45, "1.2.3", BuildStatus::Success);
        let builds = vec![known_from_history(&cfg, &entry).unwrap()];
        let sequence = VersionSequence::new(&cfg, builds);
        assert_eq!((sequence.next().label(&cfg), sequence.next().build_number), ("1.2.4".to_string(), 46));
        assert_eq!(sequence.resolve(&exact("1.3.0")).unwrap().build_number, 46);
        assert_eq!(sequence.resolve(&exact("1.2.3")).unwrap().build_number, 45);
    }

    #[test]
    fn the_chosen_part_moves_when_the_template_shows_it() {
        let last = VersionNumber { major: 1, minor: 2, patch: 3, build: 45 };
        let next = |mode: SmartIncrementMode, template: &str| {
            let cfg = VersionConfig { smart_increment_mode: mode, ..version_config(template, "") };
            version_label(&cfg, &advance(&cfg, &VersionFormat::from_template(template), &last))
        };
        assert_eq!(next(SmartIncrementMode::BuildOnly, FOUR), "1.2.3.46");
        assert_eq!(next(SmartIncrementMode::AutoPatch, FOUR), "1.2.4.46");
        assert_eq!(next(SmartIncrementMode::AutoMinor, FOUR), "1.3.0.46");
        assert_eq!(next(SmartIncrementMode::AutoMajor, "{major}.{minor}"), "2.0");
        assert_eq!(next(SmartIncrementMode::AutoPatch, "{major}.{minor}"), "1.3");
    }

    #[test]
    fn versions_from_an_older_template_still_count() {
        let four = stuck_config();
        let old_three = history_entry("p1", 30, "0.1.7-dev", BuildStatus::Success);
        let builds = [known_from_history(&four, &old_three).unwrap()];
        assert_eq!(label(&four, &builds, VersionChoice::Next), "0.1.7.31-dev");

        let three = VersionConfig { patch: 0, ..version_config("{major}.{minor}.{patch}", "") };
        let old_four = history_entry("p1", 30, "1.2.0.30", BuildStatus::Success);
        let builds = [known_from_history(&three, &old_four).unwrap()];
        assert_eq!(label(&three, &builds, VersionChoice::Next), "1.2.1");
    }

    #[test]
    fn only_builds_that_exist_take_a_version() {
        let mut upload = history_entry("p1", 22, "0.1.0.22-dev", BuildStatus::Success);
        upload.stages_executed = vec!["Steam Upload".to_string()];
        assert!(!consumes_version(&upload));
        upload.stages_executed.push(UNREAL_STAGE.to_string());
        upload.status = BuildStatus::Failed;
        assert!(consumes_version(&upload));
        upload.stages_executed.clear();
        assert!(!consumes_version(&upload));
    }
}
