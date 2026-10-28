//! T12 uncompressed, length-delimited container. There are no archive paths to extract.
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet},
    fs::File,
    io::{Read, Seek, SeekFrom, Write},
};
pub const MAGIC_V3: &[u8; 8] = b"MMBK0003";
pub const MAGIC: &[u8; 8] = b"MMBK0002";
pub const META_LIMIT: u64 = 64 * 1024 * 1024;
pub const TOTAL_LIMIT: u64 = 512 * 1024 * 1024;
pub const FILE_LIMIT: u64 = 32 * 1024 * 1024;
pub const TABLES: &[(&str,&str)] = &[
 ("workspaces","id,name,created_at,updated_at,deleted_at"),
 ("projects","id,workspace_id,name,created_at,updated_at,deleted_at"),
 ("folders","id,project_id,parent_id,name,created_at,updated_at,deleted_at"),
 ("notes","id,project_id,title,content_json,plain_text,created_at,updated_at,deleted_at,revision"),
 ("note_versions","id,note_id,revision,title,content_json,plain_text,created_at,content_hash,snapshot_hash,hash_state,reason,operation_id,protected_until,restored_from"),
 ("note_history_state","note_id,epoch,removed"),
 ("note_organization","note_id,folder_id,favorite"),
 ("tags","id,name,color,created_at,updated_at,deleted_at"),
 ("note_tags","note_id,tag_id"),
 ("note_tag_links","note_id,tag_id,created_at,updated_at,deleted_at"),
 ("note_links","id,source_note_id,target_note_id,label,created_at"),
 ("asset_records","id,original_file_name,source,imported_at,sha256,mime_type,kind,project_id,folder_id,favorite,note_id,size_bytes,deleted_at"),
 ("asset_attachments","id,asset_id,note_id,created_at"),
 ("bindings","id,note_id,asset_id,name,sha256,size,mime,kind"),
];
pub fn digest(b: &[u8]) -> String {
    format!("{:x}", Sha256::digest(b))
}
pub fn s<'a>(v: &'a Value, k: &str) -> Result<&'a str, String> {
    v[k].as_str().ok_or(format!("备份字段 {k} 类型无效"))
}
pub fn rows<'a>(v: &'a Value, t: &str) -> Result<&'a Vec<Value>, String> {
    v["tables"][t].as_array().ok_or(format!("缺少备份表 {t}"))
}
pub fn exact(v: &Value, keys: &str) -> Result<(), String> {
    let o = v.as_object().ok_or("备份应为对象")?;
    let keys: HashSet<_> = keys.split(',').collect();
    if o.len() != keys.len() || o.keys().any(|k| !keys.contains(k.as_str())) {
        return Err("备份含缺失或未知字段".into());
    }
    Ok(())
}
pub fn hash(v: &str) -> bool {
    v.len() == 64
        && v.bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}
pub fn identity(v: &str) -> bool {
    !v.is_empty()
        && v.len() <= 200
        && v.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-_:".contains(&b))
}
pub(crate) fn stamp(v: &Value) -> bool {
    if v.is_null() {
        return true;
    }
    let Some(t) = v.as_str() else {
        return false;
    };
    let b = t.as_bytes();
    if !t.is_ascii()
        || !(20..=30).contains(&b.len())
        || b[4] != b'-'
        || b[7] != b'-'
        || b[10] != b'T'
        || b[13] != b':'
        || b[16] != b':'
        || b[b.len() - 1] != b'Z'
    {
        return false;
    }
    if b.len() != 20
        && (b[19] != b'.' || b.len() < 22 || !b[20..b.len() - 1].iter().all(u8::is_ascii_digit))
    {
        return false;
    }
    let number = |a: usize, z: usize| t[a..z].parse::<u32>().ok();
    let (Some(y), Some(m), Some(d), Some(h), Some(min), Some(sec)) = (
        number(0, 4),
        number(5, 7),
        number(8, 10),
        number(11, 13),
        number(14, 16),
        number(17, 19),
    ) else {
        return false;
    };
    let days = match m {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => {
            if y % 4 == 0 && (y % 100 != 0 || y % 400 == 0) {
                29
            } else {
                28
            }
        }
        _ => 0,
    };
    y > 0 && d >= 1 && d <= days && h < 24 && min < 60 && sec < 60
}
struct StrictValue(Value);
impl<'de> serde::Deserialize<'de> for StrictValue {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        struct Visitor;
        impl<'de> serde::de::Visitor<'de> for Visitor {
            type Value = StrictValue;
            fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
                f.write_str("有界、无重复字段的 JSON")
            }
            fn visit_bool<E: serde::de::Error>(self, v: bool) -> Result<Self::Value, E> {
                Ok(StrictValue(json!(v)))
            }
            fn visit_i64<E: serde::de::Error>(self, v: i64) -> Result<Self::Value, E> {
                Ok(StrictValue(json!(v)))
            }
            fn visit_u64<E: serde::de::Error>(self, v: u64) -> Result<Self::Value, E> {
                Ok(StrictValue(json!(v)))
            }
            fn visit_f64<E: serde::de::Error>(self, v: f64) -> Result<Self::Value, E> {
                Ok(StrictValue(json!(v)))
            }
            fn visit_str<E: serde::de::Error>(self, v: &str) -> Result<Self::Value, E> {
                Ok(StrictValue(json!(v)))
            }
            fn visit_string<E: serde::de::Error>(self, v: String) -> Result<Self::Value, E> {
                Ok(StrictValue(json!(v)))
            }
            fn visit_unit<E: serde::de::Error>(self) -> Result<Self::Value, E> {
                Ok(StrictValue(Value::Null))
            }
            fn visit_none<E: serde::de::Error>(self) -> Result<Self::Value, E> {
                Ok(StrictValue(Value::Null))
            }
            fn visit_seq<A: serde::de::SeqAccess<'de>>(
                self,
                mut a: A,
            ) -> Result<Self::Value, A::Error> {
                let mut values = Vec::new();
                while let Some(StrictValue(v)) = a.next_element()? {
                    if values.len() >= 100000 {
                        return Err(serde::de::Error::custom("数组条数超限"));
                    }
                    values.push(v);
                }
                Ok(StrictValue(Value::Array(values)))
            }
            fn visit_map<A: serde::de::MapAccess<'de>>(
                self,
                mut a: A,
            ) -> Result<Self::Value, A::Error> {
                let mut m = serde_json::Map::new();
                while let Some(k) = a.next_key::<String>()? {
                    if m.contains_key(&k) {
                        return Err(serde::de::Error::custom("重复 JSON 字段"));
                    }
                    let StrictValue(v) = a.next_value()?;
                    if m.len() >= 100000 {
                        return Err(serde::de::Error::custom("对象字段超限"));
                    }
                    m.insert(k, v);
                }
                Ok(StrictValue(Value::Object(m)))
            }
        }
        deserializer.deserialize_any(Visitor)
    }
}
pub fn json_limited(bytes: &[u8]) -> Result<Value, String> {
    if bytes.len() as u64 > META_LIMIT {
        return Err("备份清单超过 64 MiB".into());
    }
    serde_json::from_slice::<StrictValue>(bytes)
        .map(|v| v.0)
        .map_err(|_| "备份 JSON 损坏、重复字段或嵌套过深".into())
}
fn rich_node(v: &Value, depth: usize) -> bool {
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
pub fn records(v: &Value) -> Vec<(&str, &Value)> {
    ["notes", "note_versions"]
        .into_iter()
        .flat_map(|table| {
            v["tables"][table]
                .as_array()
                .into_iter()
                .flatten()
                .map(move |row| (table, row))
        })
        .collect()
}
pub fn validate_targets(v: &Value, require_all: bool) -> Result<(), String> {
    let records = records(v);
    let map = v["targets"].as_object().ok_or("目标映射无效")?;
    let expected: HashSet<_> = records
        .iter()
        .map(|(t, r)| format!("{t}:{}", r["id"].as_str().unwrap_or("")))
        .collect();
    if map.keys().any(|k| !expected.contains(k)) {
        return Err("多余解析记录".into());
    }
    let mut count = 0;
    for (table, row) in records {
        let key = format!("{table}:{}", s(row, "id")?);
        let raw = s(row, "content_json")?;
        let c = content(raw)?;
        let Some(targets) = map.get(&key).and_then(Value::as_array) else {
            if require_all {
                return Err("正文尚未完成 codec/AST 校验".into());
            }
            continue;
        };
        if targets.len() > 4096 {
            return Err("单正文引用超过 4096 项".into());
        }
        count += targets.len();
        if count > 100000 {
            return Err("全包引用超过 100000 项".into());
        }
        let source: Vec<u16> = c["source"].as_str().unwrap_or("").encode_utf16().collect();
        let mut end = 0usize;
        for t in targets {
            exact(t, "start,end,url,raw,kind")?;
            let a = t["start"].as_u64().ok_or("引用位置无效")? as usize;
            let b = t["end"].as_u64().ok_or("引用位置无效")? as usize;
            if a < end
                || a > b
                || b > source.len()
                || String::from_utf16(&source[a..b]).ok().as_deref() != Some(s(t, "raw")?)
                || !["image", "link", "definition"].contains(&s(t, "kind")?)
            {
                return Err("引用不是原文的精确区间".into());
            }
            end = b;
            if let Some(id) = s(t, "url")?.strip_prefix("mosaicmind-resource:") {
                let note = if table == "notes" {
                    &row["id"]
                } else {
                    &row["note_id"]
                };
                if !rows(v, "bindings")?
                    .iter()
                    .any(|x| &x["note_id"] == note && x["id"] == id)
                {
                    return Err(format!("受管资源 {id} 缺失或无法核实文档授权"));
                }
            }
        }
    }
    Ok(())
}
pub fn write_header(file: &mut File, manifest: &[u8]) -> Result<(), String> {
    if manifest.len() as u64 > META_LIMIT {
        return Err("清单超过 64 MiB".into());
    }
    let v = json_limited(manifest)?;
    validate(&v)?;
    file.write_all(if v["version"] == 3 { MAGIC_V3 } else { MAGIC })
        .and_then(|_| file.write_all(&(manifest.len() as u64).to_be_bytes()))
        .and_then(|_| file.write_all(digest(manifest).as_bytes()))
        .and_then(|_| file.write_all(manifest))
        .map_err(|_| "备份头写入失败".into())
}
pub fn read_header(file: &mut File) -> Result<(Value, u64), String> {
    file.seek(SeekFrom::Start(0)).map_err(|_| "备份定位失败")?;
    let mut head = [0u8; 80];
    file.read_exact(&mut head).map_err(|_| "备份头截断")?;
    if &head[..8] != MAGIC && &head[..8] != MAGIC_V3 {
        return Err("未知备份格式或未来版本".into());
    }
    let size = u64::from_be_bytes(head[8..16].try_into().map_err(|_| "长度错误")?);
    if size > META_LIMIT {
        return Err("清单超过 64 MiB".into());
    }
    let mut bytes = vec![0; size as usize];
    file.read_exact(&mut bytes).map_err(|_| "清单截断")?;
    if digest(&bytes).as_bytes() != &head[16..80] {
        return Err("清单 SHA-256 不匹配".into());
    }
    let v = json_limited(&bytes)?;
    validate(&v)?;
    if (v["version"] == 3) != (&head[..8] == MAGIC_V3) {
        return Err("备份头与清单版本不符".into());
    }
    validate_targets(&v, true)?;
    Ok((v, size + 80))
}
pub fn copy_bytes<R: Read, W: Write>(
    input: &mut R,
    output: &mut W,
    size: u64,
) -> Result<String, String> {
    copy_observed(input, output, size, |_| Ok(()))
}
pub fn copy_observed<R: Read, W: Write>(
    input: &mut R,
    output: &mut W,
    size: u64,
    mut after: impl FnMut(u64) -> Result<(), String>,
) -> Result<String, String> {
    let mut remaining = size;
    let mut buffer = [0u8; 65536];
    let mut h = Sha256::new();
    while remaining > 0 {
        let n = remaining.min(buffer.len() as u64) as usize;
        input
            .read_exact(&mut buffer[..n])
            .map_err(|_| "资源截断/读取失败")?;
        output.write_all(&buffer[..n]).map_err(|_| "资源写入失败")?;
        h.update(&buffer[..n]);
        remaining -= n as u64;
        after(remaining)?;
    }
    Ok(format!("{:x}", h.finalize()))
}
pub fn verify_archive(file: &mut File) -> Result<(Value, String), String> {
    let size = file.metadata().map_err(|_| "备份大小不可读")?.len();
    if size > TOTAL_LIMIT {
        return Err("备份总量超过 512 MiB".into());
    }
    let (v, offset) = read_header(file)?;
    let mut expected = offset;
    for asset in rows(&v, "asset_records")? {
        let n = asset["size_bytes"].as_u64().ok_or("资源长度无效")?;
        expected = expected.checked_add(n).ok_or("总量溢出")?;
        if expected > TOTAL_LIMIT {
            return Err("总量超限".into());
        }
        if copy_bytes(file, &mut std::io::sink(), n)? != s(asset, "sha256")? {
            return Err(format!("资源 {} SHA-256 不符", asset["id"]));
        }
    }
    if expected != size {
        return Err("备份含缺失或额外未声明字节".into());
    }
    file.seek(SeekFrom::Start(0)).map_err(|_| "备份定位失败")?;
    let hash = copy_bytes(file, &mut std::io::sink(), size)?;
    Ok((v, hash))
}
pub fn new_snapshot(now: &str) -> Value {
    let mut tables = serde_json::Map::new();
    for (t, _) in TABLES {
        tables.insert((*t).into(), json!([]));
    }
    json!({"format":"mosaicmind-documents","version":2,"hashVersion":1,"createdAt":now,"legacy":false,"tables":tables,"targets":{}})
}
