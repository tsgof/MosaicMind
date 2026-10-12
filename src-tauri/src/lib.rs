use tauri_plugin_sql::{Migration, MigrationKind};
mod backup;
mod local_projects;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let migrations = vec![Migration {
        version: 1,
        description: "create_notes",
        sql: include_str!("../migrations/0001_notes.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 2,
        description: "note_operation_receipts",
        sql: include_str!("../migrations/0002_note_operations.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 3,
        description: "restore_note_copies",
        sql: include_str!("../migrations/0003_backup_restore.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 4,
        description: "core_knowledge_entities",
        sql: include_str!("../migrations/0004_core_entities.sql"),
        kind: MigrationKind::Up,
    }];

    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![backup::write_local_backup, local_projects::create_project_directory])
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:mosaicmind.db", migrations)
                .build(),
        )
        .run(tauri::generate_context!())
        .expect("MosaicMind could not start");
}
