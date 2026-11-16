use crate::document_backup_format::{exact, hash, s};
use serde_json::{json, Value};
use sqlx::{Row, SqlitePool};
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
fn uuid(v: &str) -> bool {
    v.len() == 36
        && v.bytes().enumerate().all(|(i, b)| {
            if [8, 13, 18, 23].contains(&i) {
                b == b'-'
            } else {
                b.is_ascii_hexdigit()
            }
        })
}
pub(crate) fn validate(v: &Value) -> Result<(), String> {
    exact(v, "id,noteId,label,version,anchor,deleted")?;
    if !uuid(s(v, "id")?)
        || !uuid(s(v, "noteId")?)
        || s(v, "label")?.chars().count() > 200
        || !v["version"]
            .as_u64()
            .is_some_and(|n| n > 0 && n < 9007199254740991)
        || !v["deleted"].is_boolean()
    {
        return Err("invalid_bookmark".into());
    }
    let a = &v["anchor"];
    exact(a, "snapshot,start,end,quote,before,after,unique")?;
    if !a["unique"].is_boolean() {
        return Err("invalid_anchor".into());
    }
    let snap = &a["snapshot"];
    exact(snap, "noteId,sessionId,localVersion,revision,sourceHash")?;
    if snap["noteId"] != v["noteId"]
        || !uuid(s(snap, "sessionId")?)
        || !hash(s(snap, "sourceHash")?)
        || !snap["localVersion"]
            .as_u64()
            .is_some_and(|n| n < 9007199254740991)
        || !snap["revision"]
            .as_u64()
            .is_some_and(|n| n > 0 && n < 9007199254740991)
    {
        return Err("invalid_snapshot".into());
    }
    let start = a["start"].as_u64().ok_or("invalid_start")?;
    let end = a["end"].as_u64().ok_or("invalid_end")?;
    let quote = s(a, "quote")?;
    let units = quote.encode_utf16().count();
    if units == 0
        || units > 8192
        || end.checked_sub(start) != Some(units as u64)
        || end > 4_000_000
        || s(a, "before")?.encode_utf16().count() > 160
        || s(a, "after")?.encode_utf16().count() > 160
    {
        return Err("invalid_anchor".into());
    }
    Ok(())
}
pub(crate) async fn mutate(p: &SqlitePool, raw: &str) -> Result<Value, String> {
    if raw.len() > 48 * 1024 {
        return Err("capacity".into());
    }
    let r: Value = serde_json::from_str(raw).map_err(err)?;
    exact(
        &r,
        "operationId,principal,intent,noteId,projectId,expectedRevision,expectedVersion,bookmark",
    )?;
    if s(&r, "intent")?.len() > 4096 {
        return Err("invalid_intent".into());
    }
    let op = s(&r, "operationId")?;
    let note = s(&r, "noteId")?;
    if !uuid(op) || !uuid(note) || s(&r, "principal")?.is_empty() || s(&r, "principal")?.len() > 200
    {
        return Err("invalid_identity".into());
    }
    validate(&r["bookmark"])?;
    let b = &r["bookmark"];
    if b["noteId"] != note {
        return Err("invalid_owner".into());
    }
    let expected = r["expectedVersion"].as_u64().ok_or("invalid_version")?;
    if b["version"].as_u64() != expected.checked_add(1) {
        return Err("invalid_version".into());
    }
    let mut tx = p.begin_with("BEGIN IMMEDIATE").await.map_err(err)?;
    if let Some(prior) = sqlx::query(
        "SELECT request_json,receipt_json FROM navigation_bookmark_operations WHERE operation_id=?",
    )
    .bind(op)
    .fetch_optional(&mut *tx)
    .await
    .map_err(err)?
    {
        if prior.get::<String, _>("request_json") != raw {
            return Err("idempotency_conflict".into());
        }
        return serde_json::from_str(&prior.get::<String, _>("receipt_json")).map_err(err);
    }
    if !sqlx::query_scalar::<_,bool>("SELECT EXISTS(SELECT 1 FROM notes WHERE id=? AND deleted_at IS NULL AND json_extract(content_json,'$.format')='markdown')").bind(note).fetch_one(&mut *tx).await.map_err(err)? {return Err("note_unavailable".into());}
    if !r["expectedRevision"]
        .as_u64()
        .is_some_and(|n| n > 0 && n < 9007199254740991)
        || !r["projectId"].is_null() && !r["projectId"].as_str().is_some_and(uuid)
    {
        return Err("invalid_scope".into());
    }
    if !sqlx::query_scalar::<_, bool>(
        "SELECT EXISTS(SELECT 1 FROM notes WHERE id=? AND revision=? AND project_id IS ?)",
    )
    .bind(note)
    .bind(r["expectedRevision"].as_i64())
    .bind(r["projectId"].as_str())
    .fetch_one(&mut *tx)
    .await
    .map_err(err)?
    {
        return Err("conflict".into());
    }
    let old = sqlx::query("SELECT note_id,version FROM navigation_bookmarks WHERE id=?")
        .bind(s(b, "id")?)
        .fetch_optional(&mut *tx)
        .await
        .map_err(err)?;
    if old.as_ref().map_or(0, |row| row.get::<i64, _>("version")) != expected as i64
        || old
            .as_ref()
            .is_some_and(|row| row.get::<String, _>("note_id") != note)
    {
        return Err("conflict".into());
    }
    if old.is_none() {
        let count: i64 =
            sqlx::query_scalar("SELECT count(*) FROM navigation_bookmarks WHERE note_id=?")
                .bind(note)
                .fetch_one(&mut *tx)
                .await
                .map_err(err)?;
        if count >= 1024 {
            return Err("capacity".into());
        }
    }
    if b["deleted"] == false {
        let active:i64=sqlx::query_scalar("SELECT count(*) FROM navigation_bookmarks WHERE note_id=? AND id!=? AND json_extract(record_json,'$.deleted')=0").bind(note).bind(s(b,"id")?).fetch_one(&mut *tx).await.map_err(err)?;
        if active >= 256 {
            return Err("capacity".into());
        }
    }
    let raw_bookmark = b.to_string();
    sqlx::query("INSERT INTO navigation_bookmarks VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET version=excluded.version,record_json=excluded.record_json").bind(s(b,"id")?).bind(note).bind(b["version"].as_i64()).bind(&raw_bookmark).execute(&mut *tx).await.map_err(err)?;
    sqlx::query("INSERT INTO navigation_bookmark_operations VALUES(?,?,?)")
        .bind(op)
        .bind(raw)
        .bind(&raw_bookmark)
        .execute(&mut *tx)
        .await
        .map_err(err)?;
    tx.commit().await.map_err(err)?;
    Ok(b.clone())
}
#[tauri::command]
pub async fn navigation_bookmark_scope(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    note_id: String,
) -> Result<Option<Value>, String> {
    let p = crate::mindmap::pool(&app, &window).await?;
    let row = sqlx::query("SELECT project_id,revision,deleted_at FROM notes WHERE id=?")
        .bind(note_id)
        .fetch_optional(&p)
        .await
        .map_err(err)?;
    Ok(row.map(|r|json!({"projectId":r.get::<Option<String>,_>("project_id"),"revision":r.get::<i64,_>("revision"),"deleted":r.get::<Option<String>,_>("deleted_at").is_some()})))
}
#[tauri::command]
pub async fn navigation_bookmark_receipt(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    note_id: String,
    operation_id: String,
    principal: String,
    intent: String,
) -> Result<Option<Value>, String> {
    let p = crate::mindmap::pool(&app, &window).await?;
    let prior = sqlx::query(
        "SELECT request_json,receipt_json FROM navigation_bookmark_operations WHERE operation_id=?",
    )
    .bind(operation_id)
    .fetch_optional(&p)
    .await
    .map_err(err)?;
    prior
        .map(|row| {
            let r: Value =
                serde_json::from_str(&row.get::<String, _>("request_json")).map_err(err)?;
            if r["noteId"] != note_id || r["principal"] != principal || r["intent"] != intent {
                return Err("idempotency_conflict".into());
            }
            serde_json::from_str(&row.get::<String, _>("receipt_json")).map_err(err)
        })
        .transpose()
}
#[tauri::command]
pub async fn navigation_bookmark_mutate(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    request: String,
) -> Result<Value, String> {
    mutate(&crate::mindmap::pool(&app, &window).await?, &request).await
}
#[tauri::command]
pub async fn navigation_bookmarks(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    note_id: String,
) -> Result<Value, String> {
    if !uuid(&note_id) {
        return Err("invalid_identity".into());
    }
    let p = crate::mindmap::pool(&app, &window).await?;
    let records=sqlx::query_scalar::<_,String>("SELECT b.record_json FROM navigation_bookmarks b JOIN notes n ON n.id=b.note_id WHERE b.note_id=? AND n.deleted_at IS NULL AND json_extract(b.record_json,'$.deleted')=0 ORDER BY b.id LIMIT 257").bind(note_id).fetch_all(&p).await.map_err(err)?;
    if records.len() > 256 {
        return Err("capacity".into());
    }
    let result = records
        .iter()
        .map(|raw| {
            let v: Value = serde_json::from_str(raw).map_err(err)?;
            validate(&v)?;
            Ok(v)
        })
        .collect::<Result<Vec<_>, String>>()?;
    Ok(json!(result))
}
