use super::super::args::ToolArgs;
use super::super::registry::{object_schema, ToolContext, ToolRegistry, ToolRisk, ToolSpec};
use super::profile_writes::run_profile_patch;
use super::{load_profile, to_value};
use crate::config_variants::commands as variants;
use crate::config_variants::{ConfigOverrideOperation, NewConfigVariant, VariantEntryChange};
use crate::services::run_blocking;
use serde_json::{json, Value};

const FILE_DESCRIPTION: &str = "Project config file the entry overrides, e.g. DefaultGame.ini, DefaultEngine.ini or Config/Windows/WindowsEngine.ini. An existing variant file for the same target is reused; otherwise it is created under Config/.";

pub(super) fn register(registry: &mut ToolRegistry) {
    registry.register(
        ToolSpec {
            name: "variants_list",
            title: "Listar Config Variants",
            description: "Config Variants found in the project's Variants folder, with the .ini files each one overrides. The profile field unrealConfig.configVariant selects one.",
            input_schema: object_schema(
                json!({ "profileId": { "type": "string" } }),
                &["profileId"],
            ),
            risk: ToolRisk::Read,
        },
        |ctx, args| async move { list_variants(&ctx, args).await },
    );
    registry.register(
        ToolSpec {
            name: "variants_preview",
            title: "Prévia de uma Config Variant",
            description: "Shows, per .ini file, the project's base content merged with the variant's overrides, exactly as the build would see it. Nothing is written.",
            input_schema: object_schema(
                json!({
                    "profileId": { "type": "string" },
                    "variantName": { "type": "string" }
                }),
                &["profileId", "variantName"],
            ),
            risk: ToolRisk::Read,
        },
        |ctx, args| async move { preview_variant(&ctx, args).await },
    );
    registry.register(
        ToolSpec {
            name: "variants_create",
            title: "Criar Config Variant",
            description: "Creates a Config Variant folder in the project's Build/Variants, optionally with a display name, description and the files of another variant as a starting point. Writes nothing outside Build/Variants.",
            input_schema: object_schema(
                json!({
                    "profileId": { "type": "string", "description": "Profile whose project receives the variant." },
                    "name": { "type": "string", "description": "Folder name: letters, digits, '_' and '-'. Also the {Variant} output token." },
                    "displayName": { "type": "string" },
                    "description": { "type": "string" },
                    "copyFrom": { "type": "string", "description": "Existing variant whose files are copied." }
                }),
                &["profileId", "name"],
            ),
            risk: ToolRisk::Write,
        },
        |ctx, args| async move { create_variant(&ctx, args).await },
    );
    registry.register(
        ToolSpec {
            name: "variants_set_entry",
            title: "Alterar chave de uma Config Variant",
            description: "Writes one `[Section] Key=Value` override into a variant .ini, keeping the file's encoding and layout. operation set replaces every line of the key in that section; add_unique (+), add (.) and remove (-) are added once; clear (!) empties an array before the variant's additions. Returns the variant file and the merged result the build would see for that project file. Only files inside Build/Variants are written.",
            input_schema: object_schema(
                json!({
                    "profileId": { "type": "string" },
                    "variantName": { "type": "string" },
                    "file": { "type": "string", "description": FILE_DESCRIPTION },
                    "section": { "type": "string", "description": "Section name without brackets, e.g. /Script/Engine.GameEngine." },
                    "key": { "type": "string", "description": "Key without operation prefix." },
                    "value": { "type": "string", "default": "" },
                    "operation": operation_schema()
                }),
                &["profileId", "variantName", "file", "section", "key"],
            ),
            risk: ToolRisk::Write,
        },
        |ctx, args| async move { set_entry(&ctx, args).await },
    );
    registry.register(
        ToolSpec {
            name: "variants_remove_entry",
            title: "Remover chave de uma Config Variant",
            description: "Removes the override lines of a key from a variant .ini, optionally only those with a given operation and value. A section left empty is dropped. Only files inside Build/Variants are written.",
            input_schema: object_schema(
                json!({
                    "profileId": { "type": "string" },
                    "variantName": { "type": "string" },
                    "file": { "type": "string", "description": FILE_DESCRIPTION },
                    "section": { "type": "string" },
                    "key": { "type": "string" },
                    "operation": operation_schema(),
                    "value": { "type": "string" }
                }),
                &["profileId", "variantName", "file", "section", "key"],
            ),
            risk: ToolRisk::Write,
        },
        |ctx, args| async move { remove_entry(&ctx, args).await },
    );
    registry.register(
        ToolSpec {
            name: "variants_select",
            title: "Selecionar Config Variant do perfil",
            description: "Sets the Config Variant the profile's builds apply (unrealConfig.configVariant), or clears it when variantName is empty or null. Same rules as profiles_patch: requires expectedUpdatedAt and can be reverted with profiles_undo_last_change.",
            input_schema: object_schema(
                json!({
                    "profileId": { "type": "string" },
                    "variantName": { "type": ["string", "null"] },
                    "expectedUpdatedAt": { "type": "string" },
                    "dryRun": { "type": "boolean", "default": false }
                }),
                &["profileId", "expectedUpdatedAt"],
            ),
            risk: ToolRisk::Write,
        },
        |ctx, args| async move { select_variant(&ctx, args).await },
    );
}

fn operation_schema() -> Value {
    json!({
        "type": "string",
        "enum": ["set", "add_unique", "add", "remove", "clear"],
        "description": "Unreal ini operation: set (Key=), add_unique (+Key=), add (.Key=), remove (-Key=), clear (!Key=)."
    })
}

async fn list_variants(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let profile = load_profile(ctx, args.required_str("profileId")?).await?;
    let selected = profile
        .unreal_config
        .selected_config_variant()
        .map(str::to_string);
    let uproject_path = profile.uproject_path;
    let list = run_blocking(move || variants::list_for_project(&uproject_path)).await?;
    Ok(json!({ "selected": selected, "variants": to_value(&list)? }))
}

async fn preview_variant(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let profile = load_profile(ctx, args.required_str("profileId")?).await?;
    let variant_name = args.required_str("variantName")?;
    let uproject_path = profile.uproject_path;
    let files =
        run_blocking(move || variants::preview_for_project(&uproject_path, &variant_name)).await?;
    Ok(json!({ "files": to_value(&files)? }))
}

async fn create_variant(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let profile = load_profile(ctx, args.required_str("profileId")?).await?;
    let request = NewConfigVariant {
        name: args.required_str("name")?,
        display_name: args.optional_str("displayName"),
        description: args.optional_str("description"),
        copy_from: args.optional_str("copyFrom"),
    };
    let uproject_path = profile.uproject_path;
    let variant =
        run_blocking(move || variants::create_for_project(&uproject_path, &request)).await?;
    Ok(json!({ "variant": to_value(&variant)? }))
}

async fn set_entry(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let change = VariantEntryChange::Upsert {
        section: args.required_str("section")?,
        operation: args
            .optional_as("operation")?
            .unwrap_or(ConfigOverrideOperation::Set),
        key: args.required_str("key")?,
        value: args.optional_as("value")?.unwrap_or_default(),
    };
    edit_entry(ctx, args, change).await
}

async fn remove_entry(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let change = VariantEntryChange::Remove {
        section: args.required_str("section")?,
        key: args.required_str("key")?,
        operation: args.optional_as("operation")?,
        value: args.optional_as("value")?,
    };
    edit_entry(ctx, args, change).await
}

async fn edit_entry(
    ctx: &ToolContext,
    args: ToolArgs,
    change: VariantEntryChange,
) -> Result<Value, String> {
    let profile = load_profile(ctx, args.required_str("profileId")?).await?;
    let variant_name = args.required_str("variantName")?;
    let file = args.required_str("file")?;
    let uproject_path = profile.uproject_path;
    run_blocking(move || {
        let edit = variants::edit_for_project(&uproject_path, &variant_name, &file, &change)?;
        let merged = variants::preview_for_project(&uproject_path, &edit.variant_name)?
            .into_iter()
            .find(|preview| {
                preview
                    .target_relative_path
                    .eq_ignore_ascii_case(&edit.target_relative_path)
            });
        Ok(json!({ "edit": to_value(&edit)?, "merged": to_value(&merged)? }))
    })
    .await
}

async fn select_variant(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let profile_id = args.required_str("profileId")?;
    let requested = args.optional_str("variantName");
    let variant_name = match requested {
        Some(name) => {
            let profile = load_profile(ctx, profile_id.clone()).await?;
            let uproject_path = profile.uproject_path;
            let list = run_blocking(move || variants::list_for_project(&uproject_path)).await?;
            list.into_iter()
                .find(|variant| variant.name.eq_ignore_ascii_case(&name))
                .map(|variant| variant.name)
                .ok_or_else(|| format!("Variant de config '{name}' não encontrada no projeto."))?
        }
        None => String::new(),
    };
    let patch = json!({ "unrealConfig": { "configVariant": variant_name } });
    let expected = args.required_str("expectedUpdatedAt")?;
    let dry_run: bool = args.optional_as("dryRun")?.unwrap_or(false);
    run_profile_patch(ctx, profile_id, patch, expected, dry_run).await
}
