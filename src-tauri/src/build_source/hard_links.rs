//! Files with more than one name on the disk, which take their space only once.

use std::fs;
use std::path::Path;
use walkdir::WalkDir;

/// Files that are also somewhere else on the disk do not count.
pub(super) fn own_size_bytes(dir: &Path) -> u64 {
    WalkDir::new(dir)
        .into_iter()
        .flatten()
        .filter(|entry| entry.file_type().is_file() && !has_other_links(entry.path()))
        .filter_map(|entry| entry.metadata().ok())
        .map(|meta| meta.len())
        .sum()
}

#[cfg(windows)]
pub(super) fn has_other_links(path: &Path) -> bool {
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Storage::FileSystem::{GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION};

    let Ok(file) = fs::File::open(path) else {
        return false;
    };
    let mut info: BY_HANDLE_FILE_INFORMATION = unsafe { std::mem::zeroed() };
    let answered = unsafe { GetFileInformationByHandle(file.as_raw_handle() as _, &mut info) } != 0;
    answered && info.nNumberOfLinks > 1
}

#[cfg(unix)]
pub(super) fn has_other_links(path: &Path) -> bool {
    use std::os::unix::fs::MetadataExt;
    fs::metadata(path).is_ok_and(|meta| meta.nlink() > 1)
}
