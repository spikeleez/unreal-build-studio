use super::registry::ToolContext;
use super::tools;
use crate::services::{history, run_blocking};
use rmcp::model::{ReadResourceResult, Resource, ResourceContents, ResourceTemplate};

const PROFILE_PREFIX: &str = "ubs://profiles/";
const HISTORY_PREFIX: &str = "ubs://history/";
const LOG_SUFFIX: &str = "/log";
const JSON_MIME: &str = "application/json";
const TEXT_MIME: &str = "text/plain";

#[derive(Debug, PartialEq, Eq)]
enum ResourceUri<'a> {
    Profile(&'a str),
    BuildLog(&'a str),
}

fn parse_uri(uri: &str) -> Option<ResourceUri<'_>> {
    if let Some(id) = uri.strip_prefix(PROFILE_PREFIX) {
        return Some(id)
            .filter(|id| !id.is_empty() && !id.contains('/'))
            .map(ResourceUri::Profile);
    }
    uri.strip_prefix(HISTORY_PREFIX)
        .and_then(|rest| rest.strip_suffix(LOG_SUFFIX))
        .filter(|id| !id.is_empty() && !id.contains('/'))
        .map(ResourceUri::BuildLog)
}

pub(crate) async fn list(ctx: &ToolContext) -> Result<Vec<Resource>, String> {
    let profiles = ctx.state().profiles();
    let all = run_blocking(move || profiles.list_or_seed()).await?;
    Ok(all
        .into_iter()
        .map(|p| {
            Resource::new(format!("{PROFILE_PREFIX}{}", p.id), p.name.clone())
                .with_description(format!("Perfil de build \"{}\"", p.name))
                .with_mime_type(JSON_MIME)
        })
        .collect())
}

pub(crate) fn templates() -> Vec<ResourceTemplate> {
    vec![
        ResourceTemplate::new(format!("{PROFILE_PREFIX}{{profileId}}"), "build-profile")
            .with_description("Full JSON of a build profile, without secrets.")
            .with_mime_type(JSON_MIME),
        ResourceTemplate::new(
            format!("{HISTORY_PREFIX}{{entryId}}{LOG_SUFFIX}"),
            "build-log",
        )
        .with_description("Complete log file of a build from the history.")
        .with_mime_type(TEXT_MIME),
    ]
}

pub(crate) async fn read(ctx: &ToolContext, uri: &str) -> Result<ReadResourceResult, String> {
    let parsed = parse_uri(uri).ok_or_else(|| format!("Recurso desconhecido: {uri}"))?;
    let (text, mime) = match parsed {
        ResourceUri::Profile(id) => {
            let profile = tools::load_profile(ctx, id.to_string()).await?;
            let json = serde_json::to_string_pretty(&profile)
                .map_err(|e| format!("Erro serializando perfil: {e}"))?;
            (json, JSON_MIME)
        }
        ResourceUri::BuildLog(id) => {
            let entry = tools::find_history_entry(ctx, id).await?;
            let log_path = entry.log_file_path;
            (
                run_blocking(move || history::read_log_file(&log_path)).await?,
                TEXT_MIME,
            )
        }
    };
    Ok(ReadResourceResult::new(vec![ResourceContents::text(
        text, uri,
    )
    .with_mime_type(mime)]))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_known_uris_and_rejects_traversal() {
        assert_eq!(
            parse_uri("ubs://profiles/abc"),
            Some(ResourceUri::Profile("abc"))
        );
        assert_eq!(
            parse_uri("ubs://history/h1/log"),
            Some(ResourceUri::BuildLog("h1"))
        );
        assert_eq!(parse_uri("ubs://profiles/"), None);
        assert_eq!(parse_uri("ubs://profiles/a/b"), None);
        assert_eq!(parse_uri("ubs://history/../x/log"), None);
        assert_eq!(parse_uri("file:///c:/secret"), None);
    }
}
