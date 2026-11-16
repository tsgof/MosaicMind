use serde_json::{json,Value};
use crate::document_backup_format::{self as fmt,rows,s};
use sqlx::{Row,SqlitePool};
use std::collections::{HashMap,HashSet};
pub const TABLES:&[(&str,&str)]=&[
 ("whiteboard_documents","id,project_id,title,revision,snapshot_json,created_at,updated_at,deleted_at"),
 ("whiteboard_versions","document_id,revision,snapshot_json,created_at"),
 ("whiteboard_resources","id,document_id,asset_id,name,sha256,size,mime,kind,storage_id"),
];
pub fn extend(v:&mut Value){v["version"]=json!(4);for(t,_)in TABLES{v["tables"][t]=json!([]);}}
pub fn validate(v:&Value)->Result<(),String>{
 let mut base=v.clone();base["version"]=json!(3);for(t,_)in TABLES{base["tables"].as_object_mut().ok_or("缺少白板表")?.remove(*t);}
 crate::document_backup_mindmap::validate(&base)?;
 let docs=rows(v,"whiteboard_documents")?;let versions=rows(v,"whiteboard_versions")?;let resources=rows(v,"whiteboard_resources")?;
 if docs.len()>10000||versions.len()>50000||resources.len()>4096{return Err("白板备份超预算".into())}
 let mut owners=HashMap::new();let mut bindings=HashSet::new();
 for r in resources{
  fmt::exact(r,TABLES[2].1)?;let doc=s(r,"document_id")?;let id=s(r,"id")?;
  if !fmt::identity(id)||!bindings.insert((doc,id))||r["kind"]!="image"||!r["size"].as_u64().is_some_and(|n|n>0&&n<=8*1024*1024){return Err("白板资源无效".into())}
  let a=rows(v,"asset_records")?.iter().find(|a|a["id"]==r["asset_id"]).ok_or("白板资源缺少字节")?;
  if a["sha256"]!=r["sha256"]||a["size_bytes"]!=r["size"]||a["mime_type"]!=r["mime"]{return Err("白板资源摘要不一致".into())}
 }
 let check_document=|r:&Value,id:&str|->Result<Value,String>{
  let d=fmt::json_limited(s(r,"snapshot_json")?.as_bytes())?;crate::whiteboard_format::validate(&d)?;
  if d["id"]!=id{return Err("白板身份不符".into())}
  for resource in crate::whiteboard_format::resource_ids(&d){if !bindings.contains(&(id,resource.as_str())){return Err("白板历史资源缺失".into())}}
  Ok(d)
 };
 for r in docs{
  fmt::exact(r,TABLES[0].1)?;let id=s(r,"id")?;let d=check_document(r,id)?;
  if !fmt::identity(id)||owners.insert(id,r).is_some()||d["projectId"]!=r["project_id"]||d["title"]!=r["title"]||!r["revision"].as_u64().is_some_and(|n|n>0){return Err("白板行身份无效".into())}
  if !r["project_id"].is_null()&&!rows(v,"projects")?.iter().any(|p|p["id"]==r["project_id"]){return Err("白板项目缺失".into())}
  for k in ["created_at","updated_at","deleted_at"]{if !fmt::stamp(&r[k])||(k!="deleted_at"&&r[k].is_null()){return Err("白板时间无效".into())}}
 }
 let mut seen=HashSet::new();for r in versions{
  fmt::exact(r,TABLES[1].1)?;let id=s(r,"document_id")?;let owner=owners.get(id).ok_or("白板历史失主")?;let rev=r["revision"].as_u64().ok_or("历史版本无效")?;
  let d=check_document(r,id)?;
  if rev==0||rev>owner["revision"].as_u64().unwrap_or(0)||!seen.insert((id,rev))||d["projectId"]!=owner["project_id"]||!fmt::stamp(&r["created_at"])||(rev==owner["revision"].as_u64().unwrap_or(0)&&r["snapshot_json"]!=owner["snapshot_json"]){return Err("白板历史不一致".into())}
 }
 for(id,owner)in owners{if !seen.contains(&(id,owner["revision"].as_u64().unwrap_or(0))){return Err("白板基线缺失".into())}}
 for r in resources{if !docs.iter().any(|d|d["id"]==r["document_id"]){return Err("白板资源失主".into())}}
 Ok(())
}
pub fn remap(v:&Value,mapping:&Value,result:&mut Value)->Result<(),String>{
 if v["version"].as_u64().is_none_or(|n|n<4){return Ok(())}
 for(table,_)in &TABLES[..2]{for r in result["tables"][table].as_array_mut().ok_or("缺少白板表")?{
  let mut d=fmt::json_limited(s(r,"snapshot_json")?.as_bytes())?;let old=s(&d,"id")?.to_owned();let new=mapping["whiteboard_documents"][&old].as_str().ok_or("缺少白板映射")?;
  d["id"]=json!(new);if let Some(project)=d["projectId"].as_str(){d["projectId"]=mapping["projects"][project].clone();}
  fn urls(v:&mut Value,old:&str,m:&Value)->Result<(),String>{match v{Value::Array(a)=>for x in a{urls(x,old,m)?},Value::Object(o)=>for(k,x)in o{
   if k=="url"{let id=x.as_str().and_then(|s|s.strip_prefix("mosaicmind-resource://")).ok_or("白板资源 URL 无效")?;let key=format!("{old}:{id}");let new=m["whiteboard_bindings"][&key].as_str().ok_or("白板资源映射缺失")?;*x=json!(format!("mosaicmind-resource://{new}"));}else{urls(x,old,m)?}
  },_=>{}}Ok(())}
  urls(&mut d["elements"],&old,mapping)?;crate::whiteboard_format::validate(&d)?;
  r["snapshot_json"]=json!(d.to_string());if *table=="whiteboard_documents"{r["id"]=json!(new);r["project_id"]=d["projectId"].clone();}else{r["document_id"]=json!(new);}
 }}
 for r in result["tables"]["whiteboard_resources"].as_array_mut().ok_or("缺少白板资源")?{
  let old=s(r,"document_id")?.to_owned();let key=format!("{old}:{}",s(r,"id")?);r["id"]=mapping["whiteboard_bindings"][&key].clone();r["document_id"]=mapping["whiteboard_documents"][&old].clone();
  let asset=s(r,"asset_id")?.to_owned();r["asset_id"]=mapping["asset_records"][asset].clone();r["storage_id"]=Value::Null;
 }Ok(())
}
pub async fn verify(p:&SqlitePool,r:&Value)->Result<(),String>{
 if r.get("whiteboards").is_none(){return Ok(())}let m=r["mapping"].to_string();
 let count:i64=sqlx::query_scalar("SELECT count(*) FROM json_each(?,'$.whiteboard_documents') m JOIN whiteboard_documents d ON d.id=m.value").bind(&m).fetch_one(p).await.map_err(|e|e.to_string())?;
 if r["whiteboards"].as_i64()!=Some(count){return Err("白板恢复结果未核实".into())}
 let rows=sqlx::query("SELECT d.snapshot_json FROM json_each(?,'$.whiteboard_documents') m JOIN whiteboard_documents d ON d.id=m.value").bind(m).fetch_all(p).await.map_err(|e|e.to_string())?;
 for row in rows{let d:Value=serde_json::from_str(&row.get::<String,_>("snapshot_json")).map_err(|e|e.to_string())?;crate::whiteboard_format::validate(&d)?;}Ok(())
}
