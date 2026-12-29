mod catalog;
pub mod commands;
mod editor;
mod ini;
mod overlay;
mod session;
mod text_codec;
mod types;

pub use catalog::{discover_config_variants, find_config_variant};
pub use editor::{NewConfigVariant, VariantEntryChange};
pub use overlay::OverlayRegistry;
pub use session::{recover_interrupted_sessions, ConfigVariantApplier, ConfigVariantSession};
pub use text_codec::decode_text;
pub use types::{ConfigOverrideOperation, ConfigVariant};

use std::path::{Path, PathBuf};

const BACKUP_DIR_NAME: &str = "config-variant-backups";

pub fn backup_root(data_dir: &Path) -> PathBuf {
    data_dir.join(BACKUP_DIR_NAME)
}
