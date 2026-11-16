use super::*;

pub(super) fn rich_node(v: &Value, depth: usize) -> bool {
    if depth > 48 {
        return false;
    }
    let Some(o) = v.as_object() else {
        return false;
    };
    if o.keys()
        .any(|k| !["type", "text", "attrs", "content", "marks"].contains(&k.as_str()))
    {
        return false;
    }
    if ![
        "paragraph",
        "text",
        "heading",
        "bulletList",
        "orderedList",
        "listItem",
        "blockquote",
        "codeBlock",
        "hardBreak",
        "horizontalRule",
    ]
    .contains(&v["type"].as_str().unwrap_or(""))
    {
        return false;
    }
    if o.contains_key("text") && !v["text"].is_string() {
        return false;
    }
    let attrs = |a: &Value| {
        a.as_object().is_some_and(|m| {
            m.len() <= 100
                && m.iter().all(|(k, v)| {
                    k.len() <= 200
                        && (v.is_null() || v.is_boolean() || v.is_number() || v.is_string())
                })
        })
    };
    if o.contains_key("attrs") && !attrs(&v["attrs"]) {
        return false;
    }
    if o.contains_key("marks")
        && !v["marks"].as_array().is_some_and(|m| {
            m.len() <= 32
                && m.iter().all(|x| {
                    x.as_object()
                        .is_some_and(|o| o.keys().all(|k| ["type", "attrs"].contains(&k.as_str())))
                        && ["bold", "italic", "strike", "code", "underline"]
                            .contains(&x["type"].as_str().unwrap_or(""))
                        && (x.get("attrs").is_none() || attrs(&x["attrs"]))
                })
        })
    {
        return false;
    }
    !o.contains_key("content")
        || v["content"]
            .as_array()
            .is_some_and(|a| a.len() <= 100000 && a.iter().all(|n| rich_node(n, depth + 1)))
}
pub fn content(raw: &str) -> Result<Value, String> {
    if raw.len() > 16_000_000 || raw.chars().count() > 4_000_000 {
        return Err("正文超过内容协议限制".into());
    }
    let v = json_limited(raw.as_bytes())?;
    if v["format"] == "markdown" {
        exact(&v, "format,schemaVersion,source,textFormat")?;
        exact(&v["textFormat"], "encoding,bom,eol")?;
        if v["schemaVersion"] != 1
            || !v["source"].is_string()
            || v["textFormat"]["encoding"] != "utf-8"
            || !v["textFormat"]["bom"].is_boolean()
            || !["lf", "crlf"].contains(&v["textFormat"]["eol"].as_str().unwrap_or(""))
        {
            return Err("Markdown 格式/版本不支持".into());
        }
    } else {
        let doc = if v["format"] == "tiptap" {
            exact(&v, "format,schemaVersion,document")?;
            if v["schemaVersion"] != 1 {
                return Err("未知富文本版本".into());
            }
            &v["document"]
        } else {
            &v
        };
        exact(doc, "type,content")?;
        if doc["type"] != "doc"
            || !doc["content"]
                .as_array()
                .is_some_and(|a| a.len() <= 100000 && a.iter().all(|n| rich_node(n, 0)))
        {
            return Err("旧富文本损坏或格式不支持".into());
        }
    }
    Ok(v)
}
pub fn validate(v: &Value) -> Result<(), String> {
    if v["version"] == 5 { return crate::navigation_backup::validate(v); }
    if v["version"] == 4 { return crate::whiteboard_backup::validate(v); }
    if v["version"] == 3 {
        return crate::document_backup_mindmap::validate(v);
    }
    validate_v2(v)
}
pub(crate) fn validate_v2(v: &Value) -> Result<(), String> {
    exact(
        v,
        "format,version,hashVersion,createdAt,legacy,tables,targets",
    )?;
    if v["format"] != "mosaicmind-documents"
        || v["version"] != 2
        || v["hashVersion"] != 1
        || !v["legacy"].is_boolean()
        || !stamp(&v["createdAt"])
        || v["createdAt"].is_null()
    {
        return Err("未知备份/哈希版本或无效时间".into());
    }
    exact(
        &v["tables"],
        &TABLES.iter().map(|x| x.0).collect::<Vec<_>>().join(","),
    )?;
    let mut ids: HashMap<&str, HashSet<String>> = HashMap::new();
    let mut total = 0usize;
    for (table, cols) in TABLES {
        let r = rows(v, table)?;
        total += r.len();
        let cap = match *table {
            "notes" => 10000,
            "note_versions" => 50000,
            "asset_records" => 4096,
            _ => 50000,
        };
        if r.len() > cap || total > 100000 {
            return Err(format!("备份表 {table} 数量超限"));
        }
        let mut seen = HashSet::new();
        for row in r {
            exact(row, cols)?;
            for (key, val) in row.as_object().ok_or("行无效")? {
                if val.is_null()
                    && ((key == "note_id" && *table != "asset_records") || key == "workspace_id")
                {
                    return Err(format!("{table}.{key} 不可为空"));
                }
                if val.is_null()
                    && ![
                        "project_id",
                        "parent_id",
                        "folder_id",
                        "note_id",
                        "color",
                        "label",
                        "deleted_at",
                        "content_hash",
                        "snapshot_hash",
                        "operation_id",
                        "protected_until",
                        "restored_from",
                    ]
                    .contains(&key.as_str())
                {
                    return Err(format!("{table}.{key} 不可为空"));
                }
                if [
                    "revision",
                    "epoch",
                    "removed",
                    "favorite",
                    "size",
                    "size_bytes",
                ]
                .contains(&key.as_str())
                {
                    let n = val
                        .as_u64()
                        .filter(|n| *n <= 9_007_199_254_740_991)
                        .ok_or("整数无效")?;
                    if key == "revision" && n == 0 || key == "favorite" && n > 1 {
                        return Err("修订/收藏无效".into());
                    }
                } else if key.ends_with("_at") || key == "protected_until" {
                    if !stamp(val) {
                        return Err("时间字段无效".into());
                    }
                } else if !val.is_null() {
                    let text = val.as_str().ok_or("字符串字段无效")?;
                    if text.len() > 16_000_000 {
                        return Err("单字段超过 16 MB".into());
                    }
                    if ["name", "original_file_name"].contains(&key.as_str())
                        && (text.is_empty()
                            || text.len() > 1024
                            || text.chars().any(char::is_control))
                    {
                        return Err("显示名称无效".into());
                    }
                    if key == "name"
                        && ["workspaces", "projects", "folders", "tags"].contains(table)
                        && text.chars().count() > if *table == "tags" { 100 } else { 200 }
                    {
                        return Err("容器或标签名称超过数据库限制".into());
                    }
                    if key == "id" || key.ends_with("_id") {
                        if !identity(text) {
                            return Err("备份 ID 无效".into());
                        }
                    }
                }
            }
            let key = if *table == "bindings" {
                format!("{}:{}", s(row, "note_id")?, s(row, "id")?)
            } else if cols.starts_with("id,") {
                s(row, "id")?.to_owned()
            } else if *table == "note_tags" || *table == "note_tag_links" {
                format!("{}:{}", s(row, "note_id")?, s(row, "tag_id")?)
            } else {
                s(row, "note_id")?.to_owned()
            };
            if !seen.insert(key) {
                return Err(format!("备份表 {table} 有重复 ID/条目"));
            }
            if *table == "notes" || *table == "note_versions" {
                content(s(row, "content_json")?)?;
                if s(row, "title")?.encode_utf16().count() > 200 {
                    return Err("标题超过 200 字符".into());
                }
                s(row, "plain_text")?;
                if *table == "note_versions" {
                    let ch = crate::note_history::framed(
                        "mosaicmind.content-json.v1",
                        &[s(row, "content_json")?],
                    );
                    let sh = crate::note_history::framed(
                        "mosaicmind.snapshot.v1",
                        &[s(row, "title")?, s(row, "content_json")?],
                    );
                    if !["verified-v1", "pending-v1"].contains(&s(row, "hash_state")?) {
                        return Err("不支持的历史哈希版本".into());
                    }
                    if row["hash_state"] == "verified-v1"
                        && (row["content_hash"] != ch || row["snapshot_hash"] != sh)
                    {
                        return Err("历史哈希不符".into());
                    }
                    if row["hash_state"] == "pending-v1"
                        && (!row["content_hash"].is_null() || !row["snapshot_hash"].is_null())
                    {
                        return Err("待校验历史携带了不一致的哈希状态".into());
                    }
                }
            }
        }
        ids.insert(table, seen);
    }
    for (table, _) in TABLES {
        for row in rows(v, table)? {
            for (key, target) in [
                ("workspace_id", "workspaces"),
                ("project_id", "projects"),
                ("parent_id", "folders"),
                ("folder_id", "folders"),
                ("note_id", "notes"),
                ("source_note_id", "notes"),
                ("target_note_id", "notes"),
                ("asset_id", "asset_records"),
                ("tag_id", "tags"),
            ] {
                if let Some(id) = row[key].as_str() {
                    if !ids[target].contains(id) {
                        return Err(format!("{table}.{key} 外键缺失"));
                    }
                }
            }
        }
    }
    let folder_map: HashMap<_, _> = rows(v, "folders")?
        .iter()
        .map(|r| (s(r, "id").unwrap_or(""), r))
        .collect();
    for folder in rows(v, "folders")? {
        let mut cursor = folder;
        let mut seen = HashSet::new();
        while let Some(parent) = cursor["parent_id"].as_str() {
            if !seen.insert(parent) || seen.len() > 64 {
                return Err("文件夹层级循环或超过 64 层".into());
            }
            cursor = folder_map[parent];
            if cursor["project_id"] != folder["project_id"] {
                return Err("文件夹跨项目层级无效".into());
            }
        }
    }
    let notes: HashMap<_, _> = rows(v, "notes")?
        .iter()
        .map(|r| (s(r, "id").unwrap_or(""), r))
        .collect();
    let mut revisions = HashSet::new();
    if rows(v, "note_history_state")?.len() != notes.len() {
        return Err("缺少完整历史保留范围元数据".into());
    }
    for r in rows(v, "note_versions")? {
        if !revisions.insert(format!("{}:{}", r["note_id"], r["revision"]))
            || r["revision"].as_u64() > notes[s(r, "note_id")?]["revision"].as_u64()
        {
            return Err("历史修订重复或超出当前版本".into());
        }
    }
    for n in rows(v, "notes")? {
        if !rows(v, "note_versions")?.iter().any(|r| {
            r["note_id"] == n["id"]
                && r["revision"] == n["revision"]
                && r["title"] == n["title"]
                && r["content_json"] == n["content_json"]
                && r["plain_text"] == n["plain_text"]
        }) {
            return Err(format!("文档 {} 缺少精确当前历史", n["id"]));
        }
    }
    for o in rows(v, "note_organization")? {
        if let Some(id) = o["folder_id"].as_str() {
            if folder_map[id]["project_id"] != notes[s(o, "note_id")?]["project_id"]
                || !folder_map[id]["deleted_at"].is_null()
            {
                return Err("文档文件夹作用域无效".into());
            }
        }
    }
    let mut link_pairs = HashSet::new();
    for link in rows(v, "note_links")? {
        if !link_pairs.insert(format!(
            "{}:{}",
            link["source_note_id"], link["target_note_id"]
        )) {
            return Err("重复内部链接关系".into());
        }
    }
    let mut sha = HashSet::new();
    let mut bytes = 0u64;
    for a in rows(v, "asset_records")? {
        let size = a["size_bytes"].as_u64().ok_or("素材长度无效")?;
        bytes = bytes.checked_add(size).ok_or("容量溢出")?;
        if size == 0
            || size > FILE_LIMIT
            || bytes > TOTAL_LIMIT
            || !hash(s(a, "sha256")?)
            || !sha.insert(s(a, "sha256")?)
        {
            return Err("素材长度/哈希/重复内容或总量无效".into());
        }
        crate::resource_files::valid_id(s(a, "id")?)?;
        crate::resource_files::valid_id(
            s(a, "source")?
                .strip_prefix("mosaicmind-asset://")
                .ok_or("附件不是已授权受管资源")?,
        )?;
    }
    let assets: HashMap<_, _> = rows(v, "asset_records")?
        .iter()
        .map(|r| (s(r, "id").unwrap_or(""), r))
        .collect();
    let mut pairs = HashSet::new();
    for a in rows(v, "asset_attachments")? {
        if !pairs.insert(format!("{}:{}", a["note_id"], a["asset_id"])) {
            return Err("重复附件关联".into());
        }
    }
    for b in rows(v, "bindings")? {
        crate::resource_files::valid_id(s(b, "id")?)?;
        let a = assets[s(b, "asset_id")?];
        if b["size"] != a["size_bytes"]
            || b["sha256"] != a["sha256"]
            || !pairs.contains(&format!("{}:{}", b["note_id"], b["asset_id"]))
            || b["size"].as_u64().unwrap_or(FILE_LIMIT) > crate::resource_files::FILE_LIMIT
        {
            return Err("资源授权映射/长度不符".into());
        }
    }
    if !v["targets"].is_object() {
        return Err("缺少解析目标".into());
    }
    Ok(())
}
