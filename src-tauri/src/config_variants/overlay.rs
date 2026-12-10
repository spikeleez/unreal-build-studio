use super::ini::merge_ini_overlay;
use super::types::OverlayMergeResult;
use std::path::Path;

/// Merges a variant file on top of the project's file of the same path.
pub trait ConfigFileOverlay: Send + Sync {
    fn kind(&self) -> &'static str;
    fn supports(&self, relative_path: &Path) -> bool;
    fn merge(&self, base: &str, overlay: &str) -> OverlayMergeResult;
}

pub struct IniFileOverlay;

impl ConfigFileOverlay for IniFileOverlay {
    fn kind(&self) -> &'static str {
        "ini"
    }

    fn supports(&self, relative_path: &Path) -> bool {
        relative_path
            .extension()
            .and_then(|ext| ext.to_str())
            .map(|ext| ext.eq_ignore_ascii_case("ini"))
            .unwrap_or(false)
    }

    fn merge(&self, base: &str, overlay: &str) -> OverlayMergeResult {
        merge_ini_overlay(base, overlay)
    }
}

pub struct OverlayRegistry {
    overlays: Vec<Box<dyn ConfigFileOverlay>>,
}

impl OverlayRegistry {
    pub fn empty() -> Self {
        Self {
            overlays: Vec::new(),
        }
    }

    pub fn with_overlay(mut self, overlay: Box<dyn ConfigFileOverlay>) -> Self {
        self.overlays.push(overlay);
        self
    }

    pub fn find(&self, relative_path: &Path) -> Option<&dyn ConfigFileOverlay> {
        self.overlays
            .iter()
            .find(|overlay| overlay.supports(relative_path))
            .map(|overlay| overlay.as_ref())
    }

    pub fn find_kind(&self, kind: &str) -> Option<&dyn ConfigFileOverlay> {
        self.overlays
            .iter()
            .find(|overlay| overlay.kind() == kind)
            .map(|overlay| overlay.as_ref())
    }
}

impl Default for OverlayRegistry {
    fn default() -> Self {
        Self::empty().with_overlay(Box::new(IniFileOverlay))
    }
}
