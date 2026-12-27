use crate::models::{BuildSchedule, ScheduleRuntimeState, ScheduleTrigger};
use chrono::{DateTime, Datelike, Duration, Local, NaiveTime, TimeZone};
use std::collections::HashMap;

pub const DAILY_CATCH_UP_MINUTES: i64 = 15;
pub const MIN_INTERVAL_MINUTES: u32 = 5;
pub const MIN_POLL_MINUTES: u32 = 1;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ScheduleCheck {
    Idle,
    Fire,
    PollRemote,
}

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct CommitDetection {
    pub changed_profile_ids: Vec<String>,
    pub seen_commits: HashMap<String, String>,
}

fn parse_rfc3339_local(value: Option<&str>) -> Option<DateTime<Local>> {
    value
        .filter(|v| !v.trim().is_empty())
        .and_then(|v| DateTime::parse_from_rfc3339(v).ok())
        .map(|dt| dt.with_timezone(&Local))
}

pub fn parse_daily_time(value: &str) -> Option<NaiveTime> {
    NaiveTime::parse_from_str(value.trim(), "%H:%M").ok()
}

fn most_recent_daily_slot(
    now: DateTime<Local>,
    time: NaiveTime,
    weekdays: &[u8],
) -> Option<DateTime<Local>> {
    (0..8).find_map(|days_back| {
        let date = (now - Duration::days(days_back)).date_naive();
        let weekday = date.weekday().num_days_from_sunday() as u8;
        if !weekdays.is_empty() && !weekdays.contains(&weekday) {
            return None;
        }
        Local
            .from_local_datetime(&date.and_time(time))
            .earliest()
            .filter(|slot| *slot <= now)
    })
}

fn evaluate_daily(
    schedule: &BuildSchedule,
    time: &str,
    weekdays: &[u8],
    now: DateTime<Local>,
) -> ScheduleCheck {
    let Some(time) = parse_daily_time(time) else {
        return ScheduleCheck::Idle;
    };
    let Some(slot) = most_recent_daily_slot(now, time, weekdays) else {
        return ScheduleCheck::Idle;
    };
    if now - slot > Duration::minutes(DAILY_CATCH_UP_MINUTES) {
        return ScheduleCheck::Idle;
    }
    let floor = [
        parse_rfc3339_local(schedule.state.last_triggered_at.as_deref()),
        parse_rfc3339_local(Some(&schedule.updated_at)),
    ]
    .into_iter()
    .flatten()
    .max();
    match floor {
        Some(floor) if floor >= slot => ScheduleCheck::Idle,
        _ => ScheduleCheck::Fire,
    }
}

fn elapsed_since(reference: Option<DateTime<Local>>, now: DateTime<Local>, minutes: u32) -> bool {
    match reference {
        Some(reference) => now - reference >= Duration::minutes(i64::from(minutes)),
        None => true,
    }
}

/// Decides what the scheduler must do for a schedule at `now`, without side effects.
pub fn evaluate_schedule(schedule: &BuildSchedule, now: DateTime<Local>) -> ScheduleCheck {
    if !schedule.enabled || schedule.profile_ids.is_empty() {
        return ScheduleCheck::Idle;
    }
    match &schedule.trigger {
        ScheduleTrigger::Daily { time, weekdays } => evaluate_daily(schedule, time, weekdays, now),
        ScheduleTrigger::Interval { every_minutes } => {
            let reference = parse_rfc3339_local(schedule.state.last_triggered_at.as_deref())
                .or_else(|| parse_rfc3339_local(Some(&schedule.updated_at)));
            if elapsed_since(reference, now, (*every_minutes).max(MIN_INTERVAL_MINUTES)) {
                ScheduleCheck::Fire
            } else {
                ScheduleCheck::Idle
            }
        }
        ScheduleTrigger::GitCommit { poll_minutes } => {
            let reference = parse_rfc3339_local(schedule.state.last_polled_at.as_deref());
            if elapsed_since(reference, now, (*poll_minutes).max(MIN_POLL_MINUTES)) {
                ScheduleCheck::PollRemote
            } else {
                ScheduleCheck::Idle
            }
        }
    }
}

/// Compares observed remote heads with the last seen ones. The first observation of a profile
/// only records a baseline, so enabling a commit trigger never builds an already existing commit.
pub fn detect_new_commits(
    state: &ScheduleRuntimeState,
    observed: &HashMap<String, String>,
) -> CommitDetection {
    let mut detection = CommitDetection {
        changed_profile_ids: Vec::new(),
        seen_commits: state.last_seen_commits.clone(),
    };
    for (profile_id, commit) in observed {
        match state.last_seen_commits.get(profile_id) {
            Some(previous) if previous != commit => {
                detection.changed_profile_ids.push(profile_id.clone());
            }
            _ => {}
        }
        detection
            .seen_commits
            .insert(profile_id.clone(), commit.clone());
    }
    detection.changed_profile_ids.sort();
    detection
}

/// For scheduled daily/interval runs with `only_if_new_commits`: runs the first time a profile
/// has no recorded commit yet, and afterwards only when its observed commit changes.
pub fn filter_changed_profiles_for_scheduled_run(
    profile_ids: &[String],
    state: &ScheduleRuntimeState,
    observed: &HashMap<String, String>,
) -> CommitDetection {
    let mut detection = CommitDetection {
        changed_profile_ids: Vec::new(),
        seen_commits: state.last_seen_commits.clone(),
    };
    for profile_id in profile_ids {
        let Some(commit) = observed.get(profile_id) else {
            continue;
        };
        let unchanged = state
            .last_seen_commits
            .get(profile_id)
            .is_some_and(|prev| prev == commit);
        if !unchanged {
            detection.changed_profile_ids.push(profile_id.clone());
        }
        detection
            .seen_commits
            .insert(profile_id.clone(), commit.clone());
    }
    detection
}

pub fn validate_schedule(schedule: &BuildSchedule) -> Result<(), String> {
    if schedule.name.trim().is_empty() {
        return Err("Dê um nome ao agendamento.".to_string());
    }
    if schedule.profile_ids.is_empty() {
        return Err("Selecione pelo menos um perfil para o agendamento.".to_string());
    }
    if schedule.sequence_id.is_some() && schedule.profile_ids.len() > 1 {
        return Err("Uma sequência pertence a um projeto só. Crie um agendamento para cada projeto.".to_string());
    }
    match &schedule.trigger {
        ScheduleTrigger::Daily { time, weekdays } => {
            if parse_daily_time(time).is_none() {
                return Err("Horário inválido. Use o formato HH:MM.".to_string());
            }
            if weekdays.iter().any(|d| *d > 6) {
                return Err("Dia da semana inválido.".to_string());
            }
        }
        ScheduleTrigger::Interval { every_minutes } => {
            if *every_minutes < MIN_INTERVAL_MINUTES {
                return Err(format!(
                    "O intervalo mínimo é de {MIN_INTERVAL_MINUTES} minutos."
                ));
            }
        }
        ScheduleTrigger::GitCommit { poll_minutes } => {
            if *poll_minutes < MIN_POLL_MINUTES {
                return Err(format!(
                    "A verificação mínima é a cada {MIN_POLL_MINUTES} minuto."
                ));
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::PipelineActionMode;

    fn local(y: i32, m: u32, d: u32, h: u32, min: u32) -> DateTime<Local> {
        Local.with_ymd_and_hms(y, m, d, h, min, 0).earliest().unwrap()
    }

    fn schedule(trigger: ScheduleTrigger, updated_at: DateTime<Local>) -> BuildSchedule {
        BuildSchedule {
            id: "s".to_string(),
            name: "Nightly".to_string(),
            enabled: true,
            profile_ids: vec!["p".to_string()],
            mode: PipelineActionMode::FullPipeline,
            trigger,
            overrides: crate::models::ScheduleBuildOverrides::default(),
            sequence_id: None,
            created_at: updated_at.to_rfc3339(),
            updated_at: updated_at.to_rfc3339(),
            state: ScheduleRuntimeState::default(),
        }
    }

    fn daily(time: &str, weekdays: Vec<u8>) -> ScheduleTrigger {
        ScheduleTrigger::Daily {
            time: time.to_string(),
            weekdays,
        }
    }

    #[test]
    fn daily_fires_once_inside_catch_up_window() {
        let mut s = schedule(daily("02:00", vec![]), local(2026, 3, 9, 12, 0));
        assert_eq!(evaluate_schedule(&s, local(2026, 3, 10, 1, 59)), ScheduleCheck::Idle);
        assert_eq!(evaluate_schedule(&s, local(2026, 3, 10, 2, 5)), ScheduleCheck::Fire);
        assert_eq!(evaluate_schedule(&s, local(2026, 3, 10, 2, 30)), ScheduleCheck::Idle);

        s.state.last_triggered_at = Some(local(2026, 3, 10, 2, 0).to_rfc3339());
        assert_eq!(evaluate_schedule(&s, local(2026, 3, 10, 2, 10)), ScheduleCheck::Idle);
    }

    #[test]
    fn daily_respects_weekdays_and_edits_after_slot() {
        let tuesday = local(2026, 3, 10, 2, 1);
        assert_eq!(tuesday.weekday().num_days_from_sunday(), 2);
        let weekend_only = schedule(daily("02:00", vec![0, 6]), local(2026, 3, 1, 0, 0));
        assert_eq!(evaluate_schedule(&weekend_only, tuesday), ScheduleCheck::Idle);

        let edited_after = schedule(daily("02:00", vec![]), local(2026, 3, 10, 2, 0) + Duration::seconds(30));
        assert_eq!(evaluate_schedule(&edited_after, tuesday), ScheduleCheck::Idle);
    }

    #[test]
    fn interval_uses_last_trigger_or_update_time() {
        let base = local(2026, 3, 10, 8, 0);
        let mut s = schedule(ScheduleTrigger::Interval { every_minutes: 60 }, base);
        assert_eq!(evaluate_schedule(&s, base + Duration::minutes(59)), ScheduleCheck::Idle);
        assert_eq!(evaluate_schedule(&s, base + Duration::minutes(60)), ScheduleCheck::Fire);
        s.state.last_triggered_at = Some((base + Duration::minutes(60)).to_rfc3339());
        assert_eq!(evaluate_schedule(&s, base + Duration::minutes(90)), ScheduleCheck::Idle);
    }

    #[test]
    fn git_commit_polls_on_its_interval() {
        let base = local(2026, 3, 10, 8, 0);
        let mut s = schedule(ScheduleTrigger::GitCommit { poll_minutes: 5 }, base);
        assert_eq!(evaluate_schedule(&s, base), ScheduleCheck::PollRemote);
        s.state.last_polled_at = Some(base.to_rfc3339());
        assert_eq!(evaluate_schedule(&s, base + Duration::minutes(4)), ScheduleCheck::Idle);
        assert_eq!(evaluate_schedule(&s, base + Duration::minutes(5)), ScheduleCheck::PollRemote);
    }

    #[test]
    fn disabled_or_empty_schedules_stay_idle() {
        let base = local(2026, 3, 10, 8, 0);
        let mut s = schedule(ScheduleTrigger::GitCommit { poll_minutes: 5 }, base);
        s.enabled = false;
        assert_eq!(evaluate_schedule(&s, base), ScheduleCheck::Idle);
        s.enabled = true;
        s.profile_ids.clear();
        assert_eq!(evaluate_schedule(&s, base), ScheduleCheck::Idle);
    }

    #[test]
    fn first_commit_observation_is_a_baseline() {
        let mut state = ScheduleRuntimeState::default();
        let observed: HashMap<String, String> =
            [("a".to_string(), "111".to_string())].into_iter().collect();
        let first = detect_new_commits(&state, &observed);
        assert!(first.changed_profile_ids.is_empty());

        state.last_seen_commits = first.seen_commits;
        let same = detect_new_commits(&state, &observed);
        assert!(same.changed_profile_ids.is_empty());

        let moved: HashMap<String, String> =
            [("a".to_string(), "222".to_string())].into_iter().collect();
        let changed = detect_new_commits(&state, &moved);
        assert_eq!(changed.changed_profile_ids, vec!["a".to_string()]);
        assert_eq!(changed.seen_commits.get("a").map(String::as_str), Some("222"));
    }

    #[test]
    fn validation_rejects_bad_input() {
        let base = local(2026, 3, 10, 8, 0);
        assert!(validate_schedule(&schedule(daily("25:00", vec![]), base)).is_err());
        assert!(validate_schedule(&schedule(daily("02:00", vec![7]), base)).is_err());
        assert!(validate_schedule(&schedule(ScheduleTrigger::Interval { every_minutes: 1 }, base)).is_err());
        assert!(validate_schedule(&schedule(daily("02:00", vec![1, 2]), base)).is_ok());
    }

    #[test]
    fn scheduled_commit_guard_runs_initial_then_skips_unchanged() {
        let mut state = ScheduleRuntimeState::default();
        let profiles = vec!["a".to_string(), "b".to_string()];
        let obs1: HashMap<String, String> = [
            ("a".to_string(), "111".to_string()),
            ("b".to_string(), "222".to_string()),
        ]
        .into_iter()
        .collect();

        let first = filter_changed_profiles_for_scheduled_run(&profiles, &state, &obs1);
        assert_eq!(first.changed_profile_ids, profiles);

        state.last_seen_commits = first.seen_commits;
        let same = filter_changed_profiles_for_scheduled_run(&profiles, &state, &obs1);
        assert!(same.changed_profile_ids.is_empty());

        let obs2: HashMap<String, String> = [
            ("a".to_string(), "111".to_string()),
            ("b".to_string(), "333".to_string()),
        ]
        .into_iter()
        .collect();
        let changed = filter_changed_profiles_for_scheduled_run(&profiles, &state, &obs2);
        assert_eq!(changed.changed_profile_ids, vec!["b".to_string()]);
    }
}
