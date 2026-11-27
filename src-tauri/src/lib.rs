mod markdown_pdf;
use tauri_plugin_sql::{Migration, MigrationKind};
mod backup;
mod local_projects;
mod asset_files;
mod credentials;
mod markdown_links;
mod document_files;
#[cfg(windows)]
mod library_folder_disk;
#[cfg(windows)]
mod library_folder_connections;
#[cfg(windows)]
mod library_folder_commands;
mod markdown_open;
mod external_markdown;
mod external_markdown_disk;
mod external_markdown_reveal;
mod resource_files;
mod document_export;
mod draft_recovery;
mod note_history;
mod document_backup;
mod document_backup_format;
mod document_backup_mindmap;
mod mindmap;
mod mindmap_io;
mod whiteboard;
mod whiteboard_backup;
mod whiteboard_io;
mod whiteboard_format;
mod whiteboard_resources;
mod navigation_bookmarks;
mod navigation_backup;
mod mindmap_clipboard;
mod power;
mod markdown_backdrop;
mod external_connections;
pub use external_connections::stdio_bridge;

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
    }, Migration {
        version: 10,
        description: "note_organization_and_paging",
        sql: include_str!("../migrations/0010_note_organization.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 11,
        description: "atomic_markdown_import",
        sql: include_str!("../migrations/0011_markdown_import.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 12,
        description: "atomic_document_resources",
        sql: include_str!("../migrations/0012_document_resources.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 13,
        description: "explicit_draft_recovery_copies",
        sql: include_str!("../migrations/0013_draft_recovery_copies.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 14,
        description: "bounded_note_history_and_safe_receipt_maintenance",
        sql: include_str!("../migrations/0014_note_history.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 15,
        description: "portable_document_backups_and_explicit_restore_grants",
        sql: include_str!("../migrations/0015_document_backups.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 16,
        description: "document_workflow_and_durable_copy_grants",
        sql: include_str!("../migrations/0016_document_workflow.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 17,
        description: "standalone_mindmap_documents",
        sql: include_str!("../migrations/0017_standalone_mindmaps.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 18,
        description: "durable_application_operations",
        sql: include_str!("../migrations/0018_application_operations.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 19,
        description: "application_object_references",
        sql: include_str!("../migrations/0019_application_object_references.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 20,
        description: "application_operation_lifecycle",
        sql: include_str!("../migrations/0020_application_operation_lifecycle.sql"),
        kind: MigrationKind::Up,
    }, Migration { version: 21, description: "drawnix_whiteboard_documents", sql: include_str!("../migrations/0021_whiteboards.sql"), kind: MigrationKind::Up },
    Migration { version: 22, description: "markdown_navigation_bookmarks", sql: include_str!("../migrations/0022_navigation_bookmarks.sql"), kind: MigrationKind::Up },
    Migration { version: 23, description: "markdown_open_origin", sql: include_str!("../migrations/0023_markdown_open_origin.sql"), kind: MigrationKind::Up }];

    let builder = tauri::Builder::default().manage(markdown_open::OpenOffers::startup());
    #[cfg(windows)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(markdown_open::forwarded));
    builder
        .manage(external_connections::ExternalConnections::default())
        .on_page_load(|webview, payload| {
            if webview.label() == "main" && matches!(payload.event(), tauri::webview::PageLoadEvent::Started) {
                use tauri::Manager;
                let _ = webview.state::<external_connections::ExternalConnections>().stop();
                webview.state::<library_folder_commands::FolderBrowser>().invalidate();
            }
        })
        .manage(document_files::MarkdownSelections::default())
        .manage(library_folder_commands::FolderBrowser::default())
        .manage(external_markdown::ExternalMarkdown::default())
        .manage(resource_files::ResourceSelections::default())
        .manage(resource_files::MapDownloads::default())
        .manage(resource_files::ExternalVideoDownloads::default())
        .manage(document_export::Exports::default())
        .manage(document_backup::DocumentBackups::default())
        .manage(mindmap_io::MindmapFiles::default())
        .manage(markdown_pdf::PdfPrint::default())
        .on_window_event(|window,event| {
            if let tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop{paths,position})=event {
                resource_files::dropped(window,paths.clone(),*position);
            }
        })
        .invoke_handler(tauri::generate_handler![library_folder_commands::handoff::library_folder_release, library_folder_commands::handoff::library_folder_preflight_copy, library_folder_commands::handoff::library_folder_commit_copy, library_folder_commands::library_folder_scope, library_folder_commands::library_folder_connect, library_folder_commands::library_folder_page, library_folder_commands::library_folder_disconnect, external_markdown::open_external_markdown, external_markdown::confirm_external_markdown, external_markdown::checkpoint_external_markdown, external_markdown::save_external_markdown, external_markdown::close_external_markdown, external_markdown::compare_external_markdown, external_markdown::reveal_external_markdown, markdown_pdf::render_markdown_pdf, markdown_pdf::cancel_markdown_pdf, navigation_bookmarks::navigation_bookmark_scope, navigation_bookmarks::navigation_bookmark_receipt, navigation_bookmarks::navigation_bookmarks, navigation_bookmarks::navigation_bookmark_mutate, whiteboard_io::whiteboard_pick_import, whiteboard::whiteboard_list, whiteboard::whiteboard_load, whiteboard::whiteboard_commit, whiteboard::whiteboard_receipt, whiteboard::whiteboard_checkpoint, whiteboard::whiteboard_checkpoints, whiteboard::whiteboard_clear_checkpoint, whiteboard::whiteboard_task, whiteboard_resources::whiteboard_attach, markdown_backdrop::pick_markdown_backdrop, external_connections::external_connections_start, external_connections::external_connections_authorize, external_connections::external_connections_stop, external_connections::external_connections_reply, mindmap_clipboard::mindmap_clipboard_read, mindmap_clipboard::mindmap_clipboard_write, mindmap::mindmap_versions, mindmap::mindmap_version, mindmap::mindmap_metadata, mindmap::mindmap_read_page, mindmap::mindmap_load, mindmap::mindmap_list, mindmap::mindmap_receipt, mindmap::mindmap_commit, mindmap::mindmap_checkpoint, mindmap::mindmap_checkpoints, mindmap::mindmap_clear_checkpoint, mindmap::mindmap_view, mindmap_io::mindmap_pick_import, mindmap_io::mindmap_stage_export, mindmap_io::mindmap_finish_export, document_backup::begin_document_backup, document_backup::document_backup_record, document_backup::finish_document_backup, document_backup::confirm_document_restore, document_backup::inspect_document_restores, document_backup::cancel_document_backup, document_backup::release_document_backup, note_history::maintain_note_history, note_history::acknowledge_history_operation, draft_recovery::draft_recovery_environment, draft_recovery::acknowledge_draft_commit, draft_recovery::list_draft_checkpoints, draft_recovery::write_draft_checkpoint, draft_recovery::discard_draft_checkpoint, document_export::select_document_export, document_export::prepare_document_export, document_export::inspect_document_export, document_export::publish_document_export, document_export::cancel_document_export, document_export::release_document_export, resource_files::select_document_resources, resource_files::prepare_selected_resource, resource_files::begin_document_resource, resource_files::finalize_document_resource, resource_files::inspect_prepared_resource, resource_files::read_document_resource, resource_files::read_document_media, resource_files::read_document_geojson, resource_files::download_map_geojson, resource_files::cancel_map_geojson, resource_files::download_external_video, resource_files::cancel_external_video, resource_files::verify_document_resource, resource_files::save_document_attachment, resource_files::discard_document_resource, resource_files::release_document_resources, markdown_open::markdown_open_offer, markdown_open::accept_markdown_open_offer, markdown_open::dismiss_markdown_open_offer, document_files::select_markdown_files, document_files::read_selected_markdown, document_files::release_markdown_files, markdown_links::open_markdown_link, backup::write_local_backup, local_projects::create_project_directory, asset_files::begin_asset_write, asset_files::append_asset_chunk, asset_files::finish_asset_write, asset_files::discard_asset_write, asset_files::open_stored_asset, asset_files::read_stored_asset, credentials::credential_set, credentials::credential_get, credentials::credential_delete, power::power_sample])
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:mosaicmind.db", migrations)
                .build(),
        )
        .run(tauri::generate_context!())
        .expect("MosaicMind could not start");
}
