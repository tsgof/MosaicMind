//! v3 extends the v2 table contract; old packages and durable intents keep their semantics.
use crate::document_backup_format as fmt;
use fmt::{rows, s};
use serde_json::{json, Value};
use sqlx::SqlitePool;
use std::collections::{HashMap, HashSet};

const EXTRA: &[(&str, &str)] = &[
    (
        "mindmap_documents",
        "id,project_id,title,root_topic_id,revision,snapshot_json,created_at,updated_at,deleted_at",
    ),
    (
        "mindmap_versions",
        "map_id,revision,snapshot_json,created_at",
    ),
];
pub fn tables(v: &Value) -> Vec<(&'static str, &'static str)> {
    fmt::TABLES
        .iter()
        .chain(if v["version"].as_u64().is_some_and(|n|n>=3) { EXTRA } else { &[] }.iter())
        .chain(if v["version"].as_u64().is_some_and(|n|n>=4) { crate::whiteboard_backup::TABLES } else { &[] }.iter())
        .chain(if v["version"] == 5 { crate::navigation_backup::TABLES } else { &[] }.iter())
        .copied()
        .collect()
}
pub fn new_snapshot(now: &str) -> Value {
    let mut v = fmt::new_snapshot(now);
    v["version"] = json!(3);
    for (t, _) in EXTRA {
        v["tables"][t] = json!([]);
    }
    v
}
pub fn backgrounds(v: &Value) -> usize {
    EXTRA
        .iter()
        .flat_map(|(t, _)| rows(v, t).into_iter().flatten())
        .filter(|r| {
            s(r, "snapshot_json")
                .ok()
                .and_then(|raw| fmt::json_limited(raw.as_bytes()).ok())
                .is_some_and(|d| d.get("backgroundImage").is_some_and(|b| !b.is_null()))
        })
        .count()
}
pub fn validate(v: &Value) -> Result<(), String> {
    let mut base = v.clone();
    base["version"] = json!(2);
    for (t, _) in EXTRA {
        base["tables"].as_object_mut().ok_or("缺少表")?.remove(*t);
    }
    fmt::validate_v2(&base)?;
    if v["legacy"] != false {
        return Err("v3 不能冒充旧包".into());
    }
    let docs = rows(v, "mindmap_documents")?;
    let versions = rows(v, "mindmap_versions")?;
    let total: usize = tables(v)
        .iter()
        .map(|(t, _)| rows(v, t).map_or(0, Vec::len))
        .sum();
    if docs.len() > 10000 || versions.len() > 50000 || total > 100000 {
        return Err("导图/历史/总记录超预算".into());
    }
    let mut by_id = HashMap::new();
    for r in docs {
        fmt::exact(r, EXTRA[0].1)?;
        let id = s(r, "id")?;
        if !fmt::identity(id) || by_id.insert(id, r).is_some() {
            return Err("导图 ID 重复或无效".into());
        }
        if !r["project_id"].is_null()
            && !rows(v, "projects")?
                .iter()
                .any(|p| p["id"] == r["project_id"])
        {
            return Err("导图项目缺失".into());
        }
        let d = document(r)?;
        if d["id"] != r["id"]
            || d["projectId"] != r["project_id"]
            || d["title"] != r["title"]
            || d["rootId"] != r["root_topic_id"]
        {
            return Err("导图正文与行身份不一致".into());
        }
        revision(r)?;
        for k in ["created_at", "updated_at", "deleted_at"] {
            if !fmt::stamp(&r[k]) || (k != "deleted_at" && r[k].is_null()) {
                return Err("导图时间无效".into());
            }
        }
    }
    let mut seen = HashSet::new();
    for r in versions {
        fmt::exact(r, EXTRA[1].1)?;
        let id = s(r, "map_id")?;
        let rev = revision(r)?;
        let owner = by_id.get(id).ok_or("导图历史缺少正文")?;
        if rev > revision(owner)?
            || !seen.insert((id, rev))
            || !fmt::stamp(&r["created_at"])
            || r["created_at"].is_null()
        {
            return Err("导图历史版本重复/越界或时间无效".into());
        }
        let d = document(r)?;
        if d["id"] != id || d["projectId"] != owner["project_id"] {
            return Err("历史导图身份不一致".into());
        }
        if rev == revision(owner)? && r["snapshot_json"] != owner["snapshot_json"] {
            return Err("导图当前历史与正文不一致".into());
        }
    }
    // Current commits always retain a baseline. Missing history must never look complete.
    for (id, r) in by_id {
        if !seen.contains(&(id, revision(r)?)) {
            return Err("导图当前历史基线缺失".into());
        }
    }
    Ok(())
}
fn revision(r: &Value) -> Result<u64, String> {
    r["revision"]
        .as_u64()
        .filter(|n| *n > 0 && *n <= 9_007_199_254_740_991)
        .ok_or("导图 revision 无效".into())
}
fn document(r: &Value) -> Result<Value, String> {
    let raw = s(r, "snapshot_json")?;
    if raw.len() > crate::mindmap::LIMIT {
        return Err("导图正文超过 8 MiB".into());
    }
    let d = fmt::json_limited(raw.as_bytes())?;
    if let Some(data) = d["backgroundImage"]["data"].as_str() {
        if let Some((_, encoded)) = data.split_once(',') {
            let padding = encoded.bytes().rev().take_while(|b| *b == b'=').count();
            let decoded = (encoded.len() / 4)
                .saturating_mul(3)
                .saturating_sub(padding);
            if decoded > 4 * 1024 * 1024 {
                return Err("备份嵌入背景解码字节超过 4 MiB".into());
            }
        }
    }
    crate::mindmap::validate(&d)?;
    Ok(d)
}
fn mapped(mapping: &Value, kind: &str, id: &str) -> Result<Value, String> {
    mapping[kind][id]
        .as_str()
        .map(|s| json!(s))
        .ok_or(format!("缺少 {kind} 映射"))
}
pub fn plan(v: &Value, id: &str, mapping: &mut Value) -> Result<(), String> {
    if v["version"].as_u64().is_none_or(|n|n<3) {
        return Ok(());
    }
    for (table, field, kind) in [
        ("mindmap_topics", "topics", "topic"),
        ("mindmap_relationships", "relationships", "relationship"),
    ] {
        mapping[table] = json!({});
        for (t, _) in EXTRA {
            for r in rows(v, t)? {
                let d = document(r)?;
                let old = s(&d, "id")?;
                let target = super::document_backup::uuid(id, "mindmap_documents", old);
                for item in d[field].as_array().ok_or("缺少导图结构")? {
                    let source = s(item, "id")?;
                    mapping[table][format!("{old}:{source}")] =
                        json!(super::document_backup::uuid(&target, kind, source));
                }
            }
        }
    }
    Ok(())
}
pub fn remap(source: &Value, mapping: &Value, result: &mut Value) -> Result<(), String> {
    if source["version"].as_u64().is_none_or(|n|n<3) {
        return Ok(());
    }
    for (t, _) in EXTRA {
        for r in result["tables"][t].as_array_mut().ok_or("缺少导图表")? {
            let mut d = document(r)?;
            let old = s(&d, "id")?.to_owned();
            let map = mapped(mapping, "mindmap_documents", &old)?;
            let local = |kind: &str, id: &str| {
                json!(super::document_backup::uuid(
                    map.as_str().unwrap(),
                    kind,
                    id
                ))
            };
            d["id"] = map.clone();
            if let Some(p) = d["projectId"].as_str() {
                d["projectId"] = mapped(mapping, "projects", p)?;
            }
            d["rootId"] = local("topic", s(&d, "rootId")?);
            for topic in d["topics"].as_array_mut().ok_or("缺少主题")? {
                topic["id"] = local("topic", s(topic, "id")?);
                topic["mapId"] = map.clone();
                if let Some(p) = topic["parentId"].as_str() {
                    topic["parentId"] = local("topic", p);
                }
            }
            for r in d["relationships"].as_array_mut().ok_or("缺少关系")? {
                r["id"] = local("relationship", s(r, "id")?);
                r["mapId"] = map.clone();
                for k in ["sourceId", "targetId"] {
                    r[k] = local("topic", s(r, k)?);
                }
            }
            crate::mindmap::validate(&d)?;
            r["snapshot_json"] = json!(serde_json::to_string(&d).map_err(|e| e.to_string())?);
            if *t == "mindmap_documents" {
                r["id"] = map;
                r["project_id"] = d["projectId"].clone();
                r["root_topic_id"] = d["rootId"].clone();
            } else {
                r["map_id"] = map;
            }
        }
    }
    Ok(())
}
pub async fn projections(
    tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    v: &Value,
) -> Result<(), String> {
    if v["version"].as_u64().is_none_or(|n|n<3) {
        return Ok(());
    }
    for r in rows(v, "mindmap_documents")? {
        let d = document(r)?;
        for t in d["topics"].as_array().ok_or("缺少主题")? {
            sqlx::query("INSERT INTO mindmap_topics VALUES(?,?,?,?,?,?)")
                .bind(s(&d, "id")?)
                .bind(s(t, "id")?)
                .bind(t["parentId"].as_str())
                .bind(s(t, "role")?)
                .bind(t["order"].as_i64())
                .bind(t.to_string())
                .execute(&mut **tx)
                .await
                .map_err(|e| e.to_string())?;
        }
        for r in d["relationships"].as_array().ok_or("缺少关系")? {
            sqlx::query("INSERT INTO mindmap_relationships VALUES(?,?,?,?,?)")
                .bind(s(&d, "id")?)
                .bind(s(r, "id")?)
                .bind(s(r, "sourceId")?)
                .bind(s(r, "targetId")?)
                .bind(r.to_string())
                .execute(&mut **tx)
                .await
                .map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}
pub async fn verify_receipt(p: &SqlitePool, r: &Value) -> Result<(), String> {
    if r.get("mindmaps").is_none() {
        return Ok(());
    }
    let mapping = r["mapping"].to_string();
    let n:i64=sqlx::query_scalar("SELECT count(*) FROM json_each(?,'$.mindmap_documents') m JOIN mindmap_documents d ON d.id=m.value").bind(&mapping).fetch_one(p).await.map_err(|_|"导图恢复结果不可读")?;
    if r["mindmaps"].as_u64() != Some(n as u64)
        || r["mapping"]["mindmap_documents"]
            .as_object()
            .map(|m| m.len())
            != Some(n as usize)
        || r["mindmapHistory"].as_u64().is_none_or(|n| n > 50000)
    {
        return Err("导图回执与结果不符，保持未知".into());
    }
    Ok(())
}
