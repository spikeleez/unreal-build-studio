use super::super::args::ToolArgs;
use super::super::registry::{
    empty_schema, object_schema, ApprovalDraft, ToolContext, ToolRegistry, ToolRisk, ToolSpec,
};
use super::run_requests::{storage_targets, PlannedClick};
use super::to_value;
use crate::build_scheduler;
use crate::models::{BuildSchedule, EnqueueBuildRequest, ScheduleTrigger};
use crate::services::run_blocking;
use serde_json::{json, Value};

/// Runtime bookkeeping the scheduler owns; a client never writes it.
const SERVER_MANAGED_FIELDS: &[&str] = &["state", "createdAt", "updatedAt"];

pub(super) fn register(registry: &mut ToolRegistry) {
    registry.register(
        ToolSpec {
            name: "schedules_list",
            title: "Listar agendamentos",
            description: "Automatic build schedules: profiles, mode or sequenceId (a saved sequence of its only profile), trigger (daily/interval/git_commit), overrides and last run state.",
            input_schema: empty_schema(),
            risk: ToolRisk::Read,
        },
        |ctx, _args| async move { to_value(&build_scheduler::list_build_schedules(ctx.app().clone())?) },
    );
    registry.register_with_approval(
        ToolSpec {
            name: "schedules_save",
            title: "Salvar agendamento",
            description: "Creates (no id) or replaces (existing id) a schedule. Shape as in schedules_list; trigger is \
{\"kind\":\"daily\",\"time\":\"HH:MM\",\"weekdays\":[0-6]} (empty weekdays = every day), {\"kind\":\"interval\",\"everyMinutes\":n} or \
{\"kind\":\"git_commit\",\"pollMinutes\":n}. The user approves in the app.",
            input_schema: object_schema(
                json!({ "schedule": { "type": "object" } }),
                &["schedule"],
            ),
            risk: ToolRisk::Sensitive,
        },
        |ctx, args| async move { describe_save(&ctx, &args).await },
        |ctx, args| async move { save(&ctx, &args) },
    );
    registry.register_with_approval(
        ToolSpec {
            name: "schedules_set_enabled",
            title: "Ligar ou desligar agendamento",
            description: "Turns a schedule on or off after the user approves in the app.",
            input_schema: object_schema(
                json!({
                    "scheduleId": { "type": "string" },
                    "enabled": { "type": "boolean" }
                }),
                &["scheduleId", "enabled"],
            ),
            risk: ToolRisk::Sensitive,
        },
        |ctx, args| async move { describe_set_enabled(&ctx, &args) },
        |ctx, args| async move { set_enabled(&ctx, &args) },
    );
    registry.register_with_approval(
        ToolSpec {
            name: "schedules_run_now",
            title: "Rodar agendamento agora",
            description:
                "Queues the schedule's builds right away, after the user approves in the app.",
            input_schema: object_schema(
                json!({ "scheduleId": { "type": "string" } }),
                &["scheduleId"],
            ),
            risk: ToolRisk::Sensitive,
        },
        |ctx, args| async move { describe_run_now(&ctx, &args).await },
        |ctx, args| async move {
            let id = args.required_str("scheduleId")?;
            let queued = build_scheduler::run_build_schedule_now(ctx.app().clone(), id).await?;
            Ok(json!({ "queued": queued }))
        },
    );
    registry.register_with_approval(
        ToolSpec {
            name: "schedules_delete",
            title: "Apagar agendamento",
            description: "Deletes a schedule after the user approves in the app. Queued builds stay in the queue.",
            input_schema: object_schema(json!({ "scheduleId": { "type": "string" } }), &["scheduleId"]),
            risk: ToolRisk::Destructive,
        },
        |ctx, args| async move { describe_delete(&ctx, &args) },
        |ctx, args| async move {
            let id = args.required_str("scheduleId")?;
            to_value(&build_scheduler::delete_build_schedule(ctx.app().clone(), id)?)
        },
    );
}

fn find_schedule(ctx: &ToolContext, id: &str) -> Result<BuildSchedule, String> {
    build_scheduler::list_build_schedules(ctx.app().clone())?
        .into_iter()
        .find(|s| s.id == id)
        .ok_or_else(|| "Agendamento não encontrado.".to_string())
}

fn schedule_from_args(args: &ToolArgs) -> Result<BuildSchedule, String> {
    let mut raw: Value = args
        .optional_as("schedule")?
        .ok_or_else(|| "Parâmetro obrigatório ausente: schedule".to_string())?;
    let object = raw
        .as_object_mut()
        .ok_or_else(|| "O agendamento precisa ser um objeto JSON.".to_string())?;
    for field in SERVER_MANAGED_FIELDS {
        object.remove(*field);
    }
    object.entry("id").or_insert_with(|| json!(""));
    object.entry("enabled").or_insert_with(|| json!(true));
    serde_json::from_value(raw).map_err(|e| format!("Agendamento inválido: {e}"))
}

pub(super) fn trigger_label(trigger: &ScheduleTrigger) -> String {
    match trigger {
        ScheduleTrigger::Daily { time, weekdays } if weekdays.is_empty() => {
            format!("Todo dia às {time}")
        }
        ScheduleTrigger::Daily { time, weekdays } => {
            const NAMES: [&str; 7] = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
            let days: Vec<&str> = weekdays
                .iter()
                .filter_map(|d| NAMES.get(usize::from(*d)).copied())
                .collect();
            format!("Às {time} ({})", days.join(", "))
        }
        ScheduleTrigger::Interval { every_minutes } => format!("A cada {every_minutes} min"),
        ScheduleTrigger::GitCommit { poll_minutes } => {
            format!("A cada novo commit (verifica a cada {poll_minutes} min)")
        }
    }
}

async fn schedule_details(
    ctx: &ToolContext,
    schedule: &BuildSchedule,
) -> Result<Vec<String>, String> {
    let profiles = ctx.state().profiles();
    let ids = schedule.profile_ids.clone();
    let loaded =
        run_blocking(move || Ok(ids.iter().map(|id| profiles.get(id)).collect::<Vec<_>>())).await?;
    let mut details = vec![format!("Quando: {}", trigger_label(&schedule.trigger))];
    let targets = storage_targets(ctx).await?;
    for profile in loaded {
        let profile = profile?;
        let request = EnqueueBuildRequest {
            sequence_id: schedule.sequence_id.clone(),
            ..EnqueueBuildRequest::new(
                &profile.id,
                schedule.mode.clone(),
                schedule.overrides.clone(),
            )
        };
        let click = PlannedClick::new(profile, request, &targets)?;
        let publishes = if click.publishes() {
            " · publica (Steam ou nuvem)"
        } else {
            ""
        };
        details.push(format!("Roda {}{publishes}", click.label()));
        details.extend(click.run_details());
    }
    Ok(details)
}

async fn describe_save(ctx: &ToolContext, args: &ToolArgs) -> Result<ApprovalDraft, String> {
    let schedule = schedule_from_args(args)?;
    crate::schedule_triggers::validate_schedule(&schedule)?;
    let existing = (!schedule.id.is_empty())
        .then(|| find_schedule(ctx, &schedule.id).ok())
        .flatten();
    let title = match &existing {
        Some(_) => format!("Alterar o agendamento \"{}\"", schedule.name),
        None => format!("Criar o agendamento \"{}\"", schedule.name),
    };
    let summary = if schedule.enabled {
        "As builds deste agendamento vão rodar sozinhas, sem pedir aprovação a cada vez."
            .to_string()
    } else {
        "O agendamento fica salvo desligado.".to_string()
    };
    Ok(ApprovalDraft {
        title,
        summary,
        details: schedule_details(ctx, &schedule).await?,
        grant: None,
    })
}

fn save(ctx: &ToolContext, args: &ToolArgs) -> Result<Value, String> {
    let schedule = schedule_from_args(args)?;
    to_value(&build_scheduler::save_build_schedule(
        ctx.app().clone(),
        schedule,
    )?)
}

fn enabled_arg(args: &ToolArgs) -> Result<bool, String> {
    args.optional_as("enabled")?
        .ok_or_else(|| "Parâmetro obrigatório ausente: enabled".to_string())
}

fn describe_set_enabled(ctx: &ToolContext, args: &ToolArgs) -> Result<ApprovalDraft, String> {
    let schedule = find_schedule(ctx, &args.required_str("scheduleId")?)?;
    let enabled = enabled_arg(args)?;
    Ok(ApprovalDraft {
        title: format!(
            "{} o agendamento \"{}\"",
            if enabled { "Ligar" } else { "Desligar" },
            schedule.name
        ),
        summary: trigger_label(&schedule.trigger),
        ..Default::default()
    })
}

fn set_enabled(ctx: &ToolContext, args: &ToolArgs) -> Result<Value, String> {
    let id = args.required_str("scheduleId")?;
    let enabled = enabled_arg(args)?;
    to_value(&build_scheduler::set_build_schedule_enabled(
        ctx.app().clone(),
        id,
        enabled,
    )?)
}

async fn describe_run_now(ctx: &ToolContext, args: &ToolArgs) -> Result<ApprovalDraft, String> {
    let schedule = find_schedule(ctx, &args.required_str("scheduleId")?)?;
    Ok(ApprovalDraft {
        title: format!("Rodar agora o agendamento \"{}\"", schedule.name),
        summary: "As builds deste agendamento entram na fila.".to_string(),
        details: schedule_details(ctx, &schedule).await?,
        grant: None,
    })
}

fn describe_delete(ctx: &ToolContext, args: &ToolArgs) -> Result<ApprovalDraft, String> {
    let schedule = find_schedule(ctx, &args.required_str("scheduleId")?)?;
    Ok(ApprovalDraft {
        title: format!("Apagar o agendamento \"{}\"", schedule.name),
        summary: "O agendamento é removido e não pode ser desfeito.".to_string(),
        details: vec![trigger_label(&schedule.trigger)],
        grant: None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(value: Value) -> ToolArgs {
        ToolArgs::new(value.as_object().cloned())
    }

    #[test]
    fn schedule_input_drops_runtime_state_and_defaults_new_fields() {
        let input = args(json!({
            "schedule": {
                "name": "Nightly",
                "profileIds": ["p1"],
                "mode": "full_pipeline",
                "trigger": { "kind": "daily", "time": "03:00", "weekdays": [] },
                "state": { "lastError": "forged" },
                "createdAt": "1999"
            }
        }));
        let schedule = schedule_from_args(&input).expect("schedule");
        assert!(schedule.id.is_empty());
        assert!(schedule.enabled);
        assert!(schedule.created_at.is_empty());
        assert!(schedule.state.last_error.is_none());
        assert_eq!(trigger_label(&schedule.trigger), "Todo dia às 03:00");
    }

    #[test]
    fn trigger_labels_name_weekdays_and_intervals() {
        let daily = ScheduleTrigger::Daily {
            time: "22:30".to_string(),
            weekdays: vec![1, 5],
        };
        assert_eq!(trigger_label(&daily), "Às 22:30 (seg, sex)");
        assert_eq!(
            trigger_label(&ScheduleTrigger::Interval { every_minutes: 90 }),
            "A cada 90 min"
        );
    }
}
