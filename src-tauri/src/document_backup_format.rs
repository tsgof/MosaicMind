//! T12 uncompressed, length-delimited container. There are no archive paths to extract.
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet},
    fs::File,
    io::{Read, Seek, SeekFrom, Write},
};
pub const MAGIC_V5: &[u8; 8] = b"MMBK0005";
pub const MAGIC_V4: &[u8; 8] = b"MMBK0004";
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
#[path = "document_backup_format_validation.rs"]
mod validation;
pub use validation::*;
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
    file.write_all(if v["version"] == 5 { MAGIC_V5 } else if v["version"] == 4 { MAGIC_V4 } else if v["version"] == 3 { MAGIC_V3 } else { MAGIC })
        .and_then(|_| file.write_all(&(manifest.len() as u64).to_be_bytes()))
        .and_then(|_| file.write_all(digest(manifest).as_bytes()))
        .and_then(|_| file.write_all(manifest))
        .map_err(|_| "备份头写入失败".into())
}
pub fn read_header(file: &mut File) -> Result<(Value, u64), String> {
    file.seek(SeekFrom::Start(0)).map_err(|_| "备份定位失败")?;
    let mut head = [0u8; 80];
    file.read_exact(&mut head).map_err(|_| "备份头截断")?;
    if &head[..8] != MAGIC && &head[..8] != MAGIC_V3 && &head[..8] != MAGIC_V4 && &head[..8] != MAGIC_V5 {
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
    if (v["version"] == 5) != (&head[..8] == MAGIC_V5) || (v["version"] == 3) != (&head[..8] == MAGIC_V3) || (v["version"] == 4) != (&head[..8] == MAGIC_V4) {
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
