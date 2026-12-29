//! Puts Git LFS files in a build copy without writing their content a second time.
//!
//! The repository already keeps every LFS object it downloaded, so the copy gets hard links to them:
//! the same bytes on disk under another name.

use super::process::{run_observed, run_with_input, ProgressLog, CANCELLED};
use super::SyncObserver;
use crate::git_ops::{git_cmd, native_path, run_git_readonly_capture};
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::process::Command;
use uuid::Uuid;

/// Pointer files are smaller than this by specification.
const MAX_POINTER_BYTES: u64 = 1024;
const POINTER_HEADER: &str = "version https://git-lfs.github.com/spec/";
const BYTES_PER_MB: f64 = 1024.0 * 1024.0;
const COPY_LABEL: &str = "Copiando arquivos Git LFS";
const FOLDERS_WRITTEN_BY_BUILDS: &[&str] = &["Binaries", "Build", "Config", "Intermediate", "Saved"];
const EXTENSIONS_WRITTEN_BY_BUILDS: &[&str] = &["ini", "uplugin", "uproject"];

#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct LfsFile {
    pub(super) path: String,
    pub(super) object_id: String,
    pub(super) size: u64,
}

/// One file of a commit, as Git stores it.
pub(super) struct TreeBlob {
    pub(super) id: String,
    pub(super) path: String,
    size: u64,
}

pub(super) fn blobs_of(repo_dir: &Path, commit: &str) -> Result<Vec<TreeBlob>, String> {
    let listing = run_git_readonly_capture(repo_dir, &["ls-tree", "-r", "-l", "-z", commit])?;
    Ok(listing.split('\0').filter_map(parse_tree_line).collect())
}

/// What a commit takes on disk.
pub(super) struct CommitFiles {
    pub(super) lfs: Vec<LfsFile>,
    /// Everything that is not in LFS.
    pub(super) regular_bytes: u64,
}

impl CommitFiles {
    pub(super) fn read(repo_dir: &Path, commit: &str) -> Result<Self, String> {
        let blobs = blobs_of(repo_dir, commit)?;
        let regular_bytes = blobs.iter().map(|blob| blob.size).sum();
        let candidates: Vec<TreeBlob> = blobs.into_iter().filter(|blob| blob.size < MAX_POINTER_BYTES).collect();
        Ok(Self { lfs: read_pointers(repo_dir, candidates)?, regular_bytes })
    }

    /// Size of the LFS files that take their own space in the copy.
    pub(super) fn copied_lfs_bytes(&self, same_drive: bool) -> u64 {
        self.lfs.iter().filter(|file| !same_drive || is_written_by_builds(&file.path)).map(|file| file.size).sum()
    }
}

fn parse_tree_line(line: &str) -> Option<TreeBlob> {
    let (meta, path) = line.split_once('\t')?;
    let mut fields = meta.split_whitespace();
    let (_mode, kind, id, size) = (fields.next()?, fields.next()?, fields.next()?, fields.next()?);
    (kind == "blob").then_some(())?;
    Some(TreeBlob { id: id.to_string(), path: path.to_string(), size: size.parse().ok()? })
}

fn read_pointers(repo_dir: &Path, candidates: Vec<TreeBlob>) -> Result<Vec<LfsFile>, String> {
    if candidates.is_empty() {
        return Ok(Vec::new());
    }
    let ids: String = candidates.iter().map(|blob| format!("{}\n", blob.id)).collect();
    let mut cat_file = git_cmd(repo_dir);
    cat_file.args(["cat-file", "--batch"]);
    let contents = run_with_input(cat_file, ids.into_bytes())?;

    let mut rest = contents.as_slice();
    let mut files = Vec::new();
    for blob in candidates {
        let Some(content) = next_batch_object(&mut rest) else {
            break;
        };
        if let Some((object_id, size)) = parse_pointer(content) {
            files.push(LfsFile { path: blob.path, object_id, size });
        }
    }
    Ok(files)
}

/// `cat-file --batch` answers `<id> <type> <size>\n<content>\n` for each object.
fn next_batch_object<'a>(rest: &mut &'a [u8]) -> Option<&'a [u8]> {
    let header_end = rest.iter().position(|&byte| byte == b'\n')?;
    let size: usize = std::str::from_utf8(&rest[..header_end]).ok()?.rsplit(' ').next()?.parse().ok()?;
    let content = rest.get(header_end + 1..header_end + 1 + size)?;
    *rest = rest.get(header_end + size + 2..)?;
    Some(content)
}

fn parse_pointer(content: &[u8]) -> Option<(String, u64)> {
    let text = std::str::from_utf8(content).ok().filter(|text| text.starts_with(POINTER_HEADER))?;
    let field = |name: &str| text.lines().find_map(|line| line.strip_prefix(name)).map(str::trim);
    let object_id = field("oid sha256:").filter(|id| id.len() == 64 && id.bytes().all(|b| b.is_ascii_hexdigit()))?;
    Some((object_id.to_string(), field("size ")?.parse().ok()?))
}

/// Folder where a repository keeps the LFS objects it downloaded, shared by all its worktrees.
pub(super) struct LfsStore {
    root: PathBuf,
}

impl LfsStore {
    pub(super) fn of(repo_dir: &Path, common_git_dir: &Path) -> Self {
        let custom = run_git_readonly_capture(repo_dir, &["config", "--get", "lfs.storage"])
            .ok()
            .map(|path| path.trim().to_string())
            .filter(|path| !path.is_empty());
        let storage = common_git_dir.join(custom.map(|path| native_path(&path)).unwrap_or_else(|| PathBuf::from("lfs")));
        Self { root: storage.join("objects") }
    }

    /// The object, unless it was not downloaded or the download was cut short.
    fn find(&self, file: &LfsFile) -> Option<PathBuf> {
        let object = self.root.join(&file.object_id[..2]).join(&file.object_id[2..4]).join(&file.object_id);
        fs::metadata(&object).is_ok_and(|meta| meta.is_file() && meta.len() == file.size).then_some(object)
    }
}

/// Puts the files of a commit in `checkout_dir`, over the pointers Git left there.
pub(super) fn fill_pointers(
    checkout_dir: &Path,
    commit: &str,
    remote: &str,
    store: &LfsStore,
    files: &[LfsFile],
    git: &dyn Fn(&Path) -> Command,
    observer: &mut dyn SyncObserver,
) -> Result<(), String> {
    let missing = files.iter().filter(|file| store.find(file).is_none()).count();
    if missing > 0 {
        observer.log("info", &format!("Baixando {missing} arquivo(s) Git LFS desta branch..."));
        let mut fetch = git(checkout_dir);
        fetch.env("GIT_LFS_FORCE_PROGRESS", "1");
        run_observed(fetch, &["lfs", "fetch", remote, commit], observer)
            .map_err(|e| format!("Falha ao baixar os arquivos Git LFS (o Git LFS está instalado?): {e}"))?;
    }

    let total_bytes = files.iter().map(|file| file.size).sum::<u64>().max(1);
    let mut placed_bytes = 0u64;
    let mut linked_bytes = 0u64;
    let mut not_downloaded = 0usize;
    let mut progress = ProgressLog::default();
    for file in files {
        if observer.is_cancelled() {
            return Err(CANCELLED.to_string());
        }
        placed_bytes += file.size;
        let destination = checkout_dir.join(&file.path);
        // Outside the part of the repository a sparse checkout asks for.
        if !destination.is_file() {
            continue;
        }
        let Some(object) = store.find(file) else {
            not_downloaded += 1;
            continue;
        };
        // Links also fail on another drive and on file systems that do not have them.
        if !is_written_by_builds(&file.path) && link(&object, &destination).is_ok() {
            linked_bytes += file.size;
            continue;
        }
        copy(&object, &destination).map_err(|e| format!("Falha ao copiar {}: {e}", file.path))?;
        progress.report(COPY_LABEL, (placed_bytes * 100 / total_bytes) as u8, observer);
    }

    if linked_bytes > 0 {
        observer.log(
            "info",
            &format!(
                "{} de assets reaproveitados do repositório, sem ocupar espaço de novo.",
                format_size(linked_bytes)
            ),
        );
    }
    if not_downloaded > 0 {
        observer.log("warn", &format!("{not_downloaded} arquivo(s) Git LFS não foram baixados e ficam sem conteúdo."));
    }
    Ok(())
}

/// Builds write in these places, where a link would be a read-only file in the way.
fn is_written_by_builds(path: &str) -> bool {
    let is_any_of = |name: &str, options: &[&str]| options.iter().any(|option| name.eq_ignore_ascii_case(option));
    let extension = path.rsplit_once('.').map_or("", |(_, extension)| extension);
    is_any_of(extension, EXTENSIONS_WRITTEN_BY_BUILDS)
        || path.split('/').any(|folder| is_any_of(folder, FOLDERS_WRITTEN_BY_BUILDS))
}

/// The object becomes read-only, like the ones Git itself keeps, so nothing that runs in the copy
/// can change the content the repository trusts.
fn link(object: &Path, destination: &Path) -> io::Result<()> {
    let mut permissions = fs::metadata(object)?.permissions();
    if !permissions.readonly() {
        permissions.set_readonly(true);
        fs::set_permissions(object, permissions)?;
    }
    // Linked under another name first, so the pointer is still there when this drive has no links.
    let linked = destination.with_file_name(format!("{}.link", Uuid::new_v4().simple()));
    fs::hard_link(object, &linked)?;
    fs::remove_file(destination).and_then(|_| fs::rename(&linked, destination)).inspect_err(|_| {
        let _ = fs::remove_file(&linked);
    })
}

fn copy(object: &Path, destination: &Path) -> io::Result<()> {
    // The pointer has the permissions Git chose, while the object may be read-only.
    let permissions = fs::metadata(destination)?.permissions();
    fs::remove_file(destination)?;
    fs::copy(object, destination)?;
    fs::set_permissions(destination, permissions)
}

fn format_size(bytes: u64) -> String {
    let megabytes = bytes as f64 / BYTES_PER_MB;
    if megabytes < 1024.0 {
        format!("{megabytes:.0} MB")
    } else {
        format!("{:.1} GB", megabytes / 1024.0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const OBJECT_ID: &str = "4d7a214614ab2935c943f9e0ff69d22eadbb8f32b1258daaa5e2ca24d17e2393";

    #[test]
    fn only_well_formed_pointers_are_lfs_files() {
        let pointer = format!("version https://git-lfs.github.com/spec/v1\noid sha256:{OBJECT_ID}\nsize 12345\n");
        assert_eq!(parse_pointer(pointer.as_bytes()), Some((OBJECT_ID.to_string(), 12345)));
        assert_eq!(parse_pointer(b"int main() { return 0; }\n"), None);
        assert_eq!(parse_pointer(b"version https://git-lfs.github.com/spec/v1\noid sha256:../../etc\nsize 1\n"), None);
        assert_eq!(parse_pointer(&[0xff, 0xfe, 0x00]), None);
    }

    #[test]
    fn files_a_build_writes_are_never_linked() {
        for written in ["Plugins/Sdk/Binaries/Win64/Sdk.dll", "Config/DefaultGame.ini", "Game.uproject", "config/a.bin"] {
            assert!(is_written_by_builds(written), "{written}");
        }
        for read in ["Content/Hero.uasset", "Content/Movies/Intro.mp4", "Plugins/Sdk/ThirdParty/Sdk.lib", "RawArt/Binaries.psd"] {
            assert!(!is_written_by_builds(read), "{read}");
        }
    }

    #[test]
    fn batch_output_is_split_by_size_and_not_by_line() {
        let mut rest: &[u8] = b"aaa blob 4\na\nb\n\nbbb blob 0\n\nccc blob 2\nxy\n";
        assert_eq!(next_batch_object(&mut rest), Some(b"a\nb\n".as_slice()));
        assert_eq!(next_batch_object(&mut rest), Some(b"".as_slice()));
        assert_eq!(next_batch_object(&mut rest), Some(b"xy".as_slice()));
        assert_eq!(next_batch_object(&mut rest), None);
    }

    #[test]
    fn tree_lines_keep_paths_with_spaces_and_skip_submodules() {
        let blob = parse_tree_line("100644 blob abc     130\tContent/My Hero.uasset").unwrap();
        assert_eq!((blob.path.as_str(), blob.size), ("Content/My Hero.uasset", 130));
        assert!(parse_tree_line("160000 commit abc       -\tPlugins/Shared").is_none());
    }
}
