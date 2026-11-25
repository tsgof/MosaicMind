use super::*;
use std::sync::atomic::{AtomicUsize, Ordering};

struct Fixture(PathBuf);
impl Fixture {
    fn new() -> Self {
        static NEXT: AtomicUsize = AtomicUsize::new(0);
        let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let parent = std::env::temp_dir().canonicalize().unwrap();
        let path = parent.join(format!("mosaicmind-folder-{}-{now}-{}", std::process::id(), NEXT.fetch_add(1, Ordering::Relaxed)));
        fs::create_dir(&path).unwrap();
        Self(path)
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        if self.0.canonicalize().is_ok_and(|actual| actual == self.0) {
            fs::remove_dir_all(&self.0).unwrap();
        }
    }
}

#[test]
fn lists_only_immediate_public_directories_and_markdown_names() {
    let fixture = Fixture::new();
    let root = &fixture.0;
    let private = root.join("Private");
    let child = root.join("research");
    fs::create_dir(&private).unwrap();
    fs::create_dir(&child).unwrap();
    fs::write(child.join("nested.md"), "# Nested").unwrap();
    fs::write(root.join("ignore.txt"), "ignore").unwrap();
    let note = root.join("sample.MD");
    let bytes = b"\xef\xbb\xbf# Markdown\r\n  ";
    fs::write(&note, bytes).unwrap();
    let exclusions = [root.join("PRIVATE")];
    let directory = Directory::connect(root, &exclusions).unwrap();
    assert_eq!(directory.list(&exclusions).unwrap(), vec![
        Entry { name: "research".into(), kind: EntryKind::Directory },
        Entry { name: "sample.MD".into(), kind: EntryKind::Markdown },
    ]);
    assert_eq!(directory.child(OsStr::new("research"), &exclusions).unwrap().list(&exclusions).unwrap(), vec![
        Entry { name: "nested.md".into(), kind: EntryKind::Markdown },
    ]);
    assert_eq!(directory.child(OsStr::new("Private"), &exclusions).unwrap_err(), FolderError::Private);
    assert_eq!(Directory::connect(&private, &exclusions).unwrap_err(), FolderError::Private);
    assert_eq!(fs::read(note).unwrap(), bytes);
}

#[test]
fn renamed_or_replaced_root_does_not_reopen() {
    let fixture = Fixture::new();
    let root = fixture.0.join("root");
    fs::create_dir(&root).unwrap();
    let original = Directory::connect(&root, &[]).unwrap();
    fs::rename(&root, fixture.0.join("old")).unwrap();
    assert_eq!(original.list(&[]).unwrap_err(), FolderError::Unavailable);
    fs::create_dir(&root).unwrap();
    fs::write(root.join("new.md"), "# Different directory").unwrap();
    assert_eq!(original.list(&[]).unwrap_err(), FolderError::Changed);
    assert_eq!(original.child(OsStr::new("not-a-child"), &[]).unwrap_err(), FolderError::Changed);
}

#[test]
fn an_old_branch_cannot_reappear_under_a_replacement_root() {
    let fixture = Fixture::new();
    let root = fixture.0.join("root");
    let child = root.join("branch");
    fs::create_dir_all(&child).unwrap();
    fs::write(child.join("note.md"), "# Unchanged file").unwrap();
    let directory = Directory::connect(&root, &[]).unwrap();
    let branch = directory.child(OsStr::new("branch"), &[]).unwrap();
    let old = fixture.0.join("old");
    fs::rename(&root, &old).unwrap();
    fs::create_dir(&root).unwrap();
    fs::rename(old.join("branch"), &child).unwrap();
    assert_eq!(branch.list(&[]).unwrap_err(), FolderError::Changed);
}

#[test]
fn rejects_traversal_network_paths_and_junctions() {
    let fixture = Fixture::new();
    let outside = Fixture::new();
    fs::write(outside.0.join("outside.md"), "# Outside").unwrap();
    let directory = Directory::connect(&fixture.0, &[]).unwrap();
    for name in ["..", "../escape", "x:y", "some\\directory"] {
        assert_eq!(directory.child(OsStr::new(name), &[]).unwrap_err(), FolderError::Unsupported);
    }
    assert_eq!(Directory::connect(Path::new(r"\\local.invalid\share"), &[]).unwrap_err(), FolderError::Unsupported);
    let junction = fixture.0.join("junction");
    // mklink's destination must be an ordinary absolute path, not the extended spelling.
    let target = outside.0.to_str().unwrap().strip_prefix(r"\\?\").unwrap();
    let link = junction.to_str().unwrap().strip_prefix(r"\\?\").unwrap();
    let result = std::process::Command::new("cmd").args(["/c", "mklink", "/J", link, target]).output().unwrap();
    assert!(result.status.success(), "{result:?}");
    assert!(directory.list(&[]).unwrap().is_empty());
    assert_eq!(directory.child(OsStr::new("junction"), &[]).unwrap_err(), FolderError::Unsupported);
    fs::remove_dir(junction).unwrap();
}

#[test]
fn over_budget_fails_instead_of_showing_an_incomplete_or_empty_folder() {
    let fixture = Fixture::new();
    let directory = Directory::connect(&fixture.0, &[]).unwrap();
    assert!(directory.list(&[]).unwrap().is_empty());
    for index in 0..=MAX_SCANNED { File::create(fixture.0.join(format!("{index}.txt"))).unwrap(); }
    assert_eq!(directory.list(&[]).unwrap_err(), FolderError::TooManyEntries);
}
