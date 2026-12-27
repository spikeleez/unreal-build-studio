use super::format::{VersionFormat, VersionPart};
use super::sequence::{advance, known_from_ledger, number_of_config, number_of_label};
use super::{consumes_version, known_from_history, version_label, VersionNumber, VersionSequence};
use crate::models::{BuildHistoryEntry, BuildProfile, KnownBuild, VersionConfig, VersionLedger};
use std::cmp::Ordering;

const SHORT_SHA_LEN: usize = 7;

fn first_filled(preferred: &str, fallback: &str) -> String {
    if preferred.trim().is_empty() { fallback } else { preferred }.trim().to_string()
}

fn ledger_from_history_entry(
    entry: &BuildHistoryEntry,
    number: &VersionNumber,
    cfg: &VersionConfig,
    author: &str,
) -> VersionLedger {
    let mut ledger = VersionLedger {
        last_build_number: number.build,
        last_version: entry.version.clone(),
        last_major: number.major,
        last_minor: number.minor,
        last_patch: number.patch,
        last_build_status: Some(entry.status.clone()),
        last_commit_sha: entry.git_commit.trim().chars().take(SHORT_SHA_LEN).collect(),
        last_author: first_filled(author, &entry.author),
        last_build_at_iso: first_filled(&entry.finished_at, &entry.started_at),
        last_platform: entry.platform.clone(),
        last_configuration: entry.configuration.clone(),
        last_steam_build_id: entry.steam_build_id.clone(),
        next_suggested_build_number: 0,
        next_suggested_version: String::new(),
    };
    refresh_ledger_suggestions(&mut ledger, cfg);
    ledger
}

fn ledger_number(cfg: &VersionConfig, ledger: &VersionLedger) -> VersionNumber {
    known_from_ledger(cfg, ledger).map(|build| build.number).unwrap_or_default()
}

fn refresh_ledger_suggestions(ledger: &mut VersionLedger, cfg: &VersionConfig) {
    let format = VersionFormat::from_template(&cfg.version_template);
    let next = advance(cfg, &format, &ledger_number(cfg, ledger));
    ledger.next_suggested_build_number = next.build;
    ledger.next_suggested_version = version_label(cfg, &next);
}

fn plan_next(cfg: &mut VersionConfig, number: &VersionNumber) {
    cfg.major = number.major;
    cfg.minor = number.minor;
    cfg.patch = number.patch;
    cfg.build_number = number.build;
}

fn latest_ledger(cfg: &VersionConfig, candidates: Vec<VersionLedger>) -> Option<VersionLedger> {
    let format = VersionFormat::from_template(&cfg.version_template);
    candidates
        .into_iter()
        .max_by(|a, b| format.compare(&ledger_number(cfg, a), &ledger_number(cfg, b)))
}

/// The portable anchor of a profile: its highest known build, from the local history or from the
/// ledger it was imported with.
pub fn build_ledger_from_history(
    profile: &BuildProfile,
    history: &[BuildHistoryEntry],
) -> Option<VersionLedger> {
    let cfg = &profile.version_config;
    let format = VersionFormat::from_template(&cfg.version_template);
    let from_history = history
        .iter()
        .filter(|entry| entry.profile_id == profile.id && consumes_version(entry, cfg))
        .filter_map(|entry| number_of_label(&format, &entry.version, entry.build_number).map(|number| (entry, number)))
        .max_by(|(a, a_number), (b, b_number)| {
            format.compare(a_number, b_number).then_with(|| a.started_at.cmp(&b.started_at))
        })
        .map(|(entry, number)| ledger_from_history_entry(entry, &number, cfg, ""));

    let candidates = cfg.version_ledger.clone().into_iter().chain(from_history).collect();
    let mut latest = latest_ledger(cfg, candidates)?;
    refresh_ledger_suggestions(&mut latest, cfg);
    Some(latest)
}

/// Records a finished build in the profile and leaves its numbers ready for the next one.
pub fn record_build_in_ledger(cfg: &mut VersionConfig, entry: &BuildHistoryEntry, author: &str) {
    if !consumes_version(entry, cfg) {
        return;
    }
    let format = VersionFormat::from_template(&cfg.version_template);
    let Some(used) = number_of_label(&format, &entry.version, entry.build_number) else {
        return;
    };
    // A version built again can finish after a newer one was recorded.
    let recorded = cfg.version_ledger.as_ref().map(|ledger| ledger_number(cfg, ledger));
    if recorded.is_some_and(|recorded| format.compare(&recorded, &used) == Ordering::Greater) {
        return;
    }
    let next = advance(cfg, &format, &used);
    cfg.version_ledger = Some(ledger_from_history_entry(entry, &used, cfg, author));
    if format.compare(&number_of_config(cfg), &next) != Ordering::Greater {
        plan_next(cfg, &next);
    }
}

/// Continues the sequence of an imported or repository config from the highest build known to it or
/// to this machine, so teammates never go back to a used version.
pub fn reconcile_imported_versioning(
    local_profile: Option<&BuildProfile>,
    imported: &mut BuildProfile,
    local_history: &[BuildHistoryEntry],
) {
    let local_ledger = local_profile.and_then(|local| build_ledger_from_history(local, local_history));
    let cfg = &mut imported.version_config;
    if let Some(local) = local_profile {
        let format = VersionFormat::from_template(&cfg.version_template);
        let local_plan = number_of_config(&local.version_config);
        if format.compare(&local_plan, &number_of_config(cfg)) == Ordering::Greater {
            plan_next(cfg, &local_plan);
        }
        if !format.shows(VersionPart::Build) {
            cfg.build_number = cfg.build_number.max(local.version_config.build_number);
        }
    }

    let builds: Vec<KnownBuild> = local_profile
        .into_iter()
        .flat_map(|local| local_history.iter().filter(|entry| entry.profile_id == local.id))
        .filter_map(|entry| known_from_history(cfg, entry))
        .chain(local_ledger.as_ref().and_then(|ledger| known_from_ledger(cfg, ledger)))
        .collect();
    let next = VersionSequence::new(cfg, builds).next().number();
    plan_next(cfg, &next);

    let candidates = local_ledger.into_iter().chain(cfg.version_ledger.clone()).collect();
    cfg.version_ledger = latest_ledger(cfg, candidates).map(|mut latest| {
        refresh_ledger_suggestions(&mut latest, cfg);
        latest
    });
}
