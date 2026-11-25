use super::*;

const PROJECT: &str = "11111111-1111-4111-8111-111111111111";

struct Fixture(PathBuf);
impl Fixture {
    fn new() -> Self {
        let path = std::env::temp_dir().canonicalize().unwrap().join(format!("mosaicmind-connection-{}", identity().unwrap()));
        fs::create_dir(&path).unwrap();
        Self(path)
    }

    fn select(&self, registry: &mut Connections, project: Option<&str>) -> Summary {
        registry.connect_selection(project, &[], || Ok(Some(self.0.clone()))).unwrap().unwrap()
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        if self.0.canonicalize().is_ok_and(|actual| actual == self.0) { fs::remove_dir_all(&self.0).unwrap(); }
    }
}

#[test]
fn cancelled_or_rejected_selection_does_not_create_a_record() {
    let private = Fixture::new();
    let mut connections = Connections::open(&private.0).unwrap();
    assert_eq!(connections.connect_selection(None, &[], || Ok(None)).unwrap(), None);
    assert!(connections.connect_selection(None, std::slice::from_ref(&private.0), || Ok(Some(private.0.clone()))).is_err());
    assert!(connections.list(None, &[]).unwrap().is_empty());
    assert!(!connections.path.exists());
}

#[test]
fn deduplication_restart_and_disconnect_are_project_scoped() {
    let private = Fixture::new();
    let selected = Fixture::new();
    let note = selected.0.join("note.md");
    fs::write(&note, b"# untouched\r\n").unwrap();
    let mut connections = Connections::open(&private.0).unwrap();
    let first = selected.select(&mut connections, None);
    assert_eq!(selected.select(&mut connections, None), first);
    let second = selected.select(&mut connections, Some(PROJECT));
    assert_ne!(first.id, second.id);
    drop(connections);

    let mut reopened = Connections::open(&private.0).unwrap();
    assert!(!reopened.disconnect(Some(PROJECT), &first.id).unwrap());
    assert_eq!(reopened.list(None, &[]).unwrap(), vec![first]);
    assert!(reopened.disconnect(Some(PROJECT), &second.id).unwrap());
    drop(reopened);
    let reopened = Connections::open(&private.0).unwrap();
    assert!(reopened.list(Some(PROJECT), &[]).unwrap().is_empty());
    assert_eq!(reopened.list(None, &[]).unwrap().len(), 1);
    assert_eq!(fs::read(note).unwrap(), b"# untouched\r\n");
}

#[test]
fn missing_or_replaced_directory_remains_visible_and_removable() {
    let private = Fixture::new();
    let parent = Fixture::new();
    let directory = parent.0.join("selected");
    fs::create_dir(&directory).unwrap();
    let mut connections = Connections::open(&private.0).unwrap();
    let missing = connections.connect_selection(None, &[], || Ok(Some(directory.clone()))).unwrap().unwrap();
    drop(connections);
    fs::rename(&directory, parent.0.join("original")).unwrap();
    let mut reopened = Connections::open(&private.0).unwrap();
    assert_eq!(reopened.list(None, &[]).unwrap()[0].availability, Err(FolderError::Unavailable));
    fs::create_dir(&directory).unwrap();
    assert_eq!(reopened.list(None, &[]).unwrap()[0].availability, Err(FolderError::Changed));
    assert!(reopened.disconnect(None, &missing.id).unwrap());
    assert!(directory.is_dir());
}

#[test]
fn invalid_registry_is_preserved() {
    let private = Fixture::new();
    let path = Connections::open(&private.0).unwrap().path.clone();
    for bytes in [b"not json".as_slice(), br#"{"version":2,"connections":[]}"#] {
        fs::write(&path, bytes).unwrap();
        assert!(Connections::open(&private.0).is_err());
        assert_eq!(fs::read(&path).unwrap(), bytes);
    }
}

#[test]
fn failed_publish_keeps_the_previous_connection_in_memory_and_on_disk() {
    let private = Fixture::new();
    let selected = Fixture::new();
    let mut connections = Connections::open(&private.0).unwrap();
    let original = selected.select(&mut connections, None);
    let held = open_selected(&connections.path).unwrap();
    assert!(connections.disconnect(None, &original.id).is_err());
    assert_eq!(connections.list(None, &[]).unwrap(), vec![original]);
    drop(held);
    drop(connections);
    assert_eq!(Connections::open(&private.0).unwrap().list(None, &[]).unwrap().len(), 1);
}

