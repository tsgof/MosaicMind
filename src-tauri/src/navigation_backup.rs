use crate::document_backup_format::{self as fmt, rows, s};
use serde_json::{json, Value};
pub const TABLES: &[(&str, &str)] = &[("navigation_bookmarks", "id,note_id,version,record_json")];
pub fn extend(v: &mut Value) {
    v["version"] = json!(5);
    v["tables"]["navigation_bookmarks"] = json!([]);
}
pub fn validate(v: &Value) -> Result<(), String> {
    let mut base = v.clone();
    base["version"] = json!(4);
    base["tables"]
        .as_object_mut()
        .ok_or("缺少备份表")?
        .remove("navigation_bookmarks");
    crate::whiteboard_backup::validate(&base)?;
    let records = rows(v, "navigation_bookmarks")?;
    if records.len() > 50000 {
        return Err("书签备份超预算".into());
    }
    let mut seen = std::collections::HashSet::new();
    for row in records {
        fmt::exact(row, TABLES[0].1)?;
        let bookmark: Value =
            serde_json::from_str(s(row, "record_json")?).map_err(|e| e.to_string())?;
        crate::navigation_bookmarks::validate(&bookmark)?;
        if row["id"] != bookmark["id"]
            || row["note_id"] != bookmark["noteId"]
            || row["version"] != bookmark["version"]
            || !seen.insert(s(row, "id")?)
            || !rows(v, "notes")?
                .iter()
                .any(|note| note["id"] == row["note_id"])
        {
            return Err("书签身份或归属无效".into());
        }
    }
    Ok(())
}
pub fn remap(result: &mut Value) -> Result<(), String> {
    if result["version"] != 5 {
        return Ok(());
    }
    for row in result["tables"]["navigation_bookmarks"]
        .as_array_mut()
        .ok_or("缺少书签表")?
    {
        let mut bookmark: Value =
            serde_json::from_str(s(row, "record_json")?).map_err(|e| e.to_string())?;
        bookmark["id"] = row["id"].clone();
        bookmark["noteId"] = row["note_id"].clone();
        bookmark["anchor"]["snapshot"]["noteId"] = row["note_id"].clone();
        // Restore may rewrite resource URLs. Original quote/hash is retained and
        // revalidated against the restored source; never guess an adjusted offset.
        crate::navigation_bookmarks::validate(&bookmark)?;
        row["record_json"] = json!(bookmark.to_string());
    }
    Ok(())
}
pub async fn verify(p: &sqlx::SqlitePool, result: &Value) -> Result<(), String> {
    if result.get("bookmarks").is_none() {
        return Ok(());
    }
    let mapping = result["mapping"].to_string();
    let count:i64=sqlx::query_scalar("SELECT count(*) FROM json_each(?,'$.navigation_bookmarks') m JOIN navigation_bookmarks b ON b.id=m.value").bind(mapping).fetch_one(p).await.map_err(|e|e.to_string())?;
    if result["bookmarks"].as_i64() != Some(count)
        || result["mapping"]["navigation_bookmarks"]
            .as_object()
            .map(|m| m.len())
            != Some(count as usize)
    {
        return Err("书签恢复结果未核实".into());
    }
    Ok(())
}
