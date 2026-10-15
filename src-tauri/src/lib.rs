use tauri_plugin_sql::{Migration, MigrationKind};
mod backup;
mod local_projects;
mod asset_files;
mod credentials;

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
    }, Migration {
        version: 5,
        description: "materials_and_note_history",
        sql: include_str!("../migrations/0005_library.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 6,
        description: "ai_analysis_review_pipeline",
        sql: include_str!("../migrations/0006_ai_pipeline.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 7,
        description: "multi_view_knowledge_exploration",
        sql: include_str!("../migrations/0007_multi_view_exploration.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 8,
        description: "view_layout_and_timeline_editing",
        sql: include_str!("../migrations/0008_view_layout_and_timeline.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 9,
        description: "persistent_explorer_undo_redo_history",
        sql: include_str!("../migrations/0009_explorer_history.sql"),
        kind: MigrationKind::Up,
    }];

    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![backup::write_local_backup, local_projects::create_project_directory, asset_files::begin_asset_write, asset_files::append_asset_chunk, asset_files::finish_asset_write, asset_files::discard_asset_write, asset_files::open_stored_asset, asset_files::read_stored_asset, credentials::credential_set, credentials::credential_get, credentials::credential_delete])
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:mosaicmind.db", migrations)
                .build(),
        )
        .run(tauri::generate_context!())
        .expect("MosaicMind could not start");
}
