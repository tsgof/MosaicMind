//! Independent document aggregate. Every content mutation and receipt shares one transaction.
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use sqlx::{Row, SqlitePool};
use std::collections::{HashMap, HashSet};
use tauri::Manager;

pub(crate) const LIMIT: usize = 8 * 1024 * 1024;
fn err(e: impl std::fmt::Display) -> String { format!("导图存储失败：{e}") }
fn s<'a>(v: &'a Value, k: &str) -> Result<&'a str, String> { v[k].as_str().ok_or(format!("字段 {k} 必须为文字")) }
fn keys(v: &Value, expected: &[&str]) -> Result<(), String> {
    let obj = v.as_object().ok_or("必须为对象")?;
    if obj.len() != expected.len() || expected.iter().any(|k| !obj.contains_key(*k)) { return Err("未知或缺失字段".into()); } Ok(())
}
fn id(v: &str) -> Result<(), String> { if v.is_empty() || v.len()>100 || !v.bytes().all(|b| b.is_ascii_alphanumeric() || b==b'-' || b==b'_') { Err("ID 无效".into()) } else { Ok(()) } }
fn text(v: &Value, k: &str, max: usize) -> Result<(), String> { if s(v,k)?.encode_utf16().count()>max { Err(format!("{k} 超过 {max} 字符")) } else { Ok(()) } }
fn number(v: &Value, k: &str, min: f64, max: f64, integer: bool) -> Result<(), String> { let n=v[k].as_f64().ok_or(format!("{k} 数值无效"))?; if !n.is_finite() || n<min || n>max || (integer && n.fract()!=0.0) { Err(format!("{k} 超过允许范围")) } else { Ok(()) } }
fn one(v:&Value,k:&str, choices:&[&str])->Result<(),String>{if choices.contains(&s(v,k)?){Ok(())}else{Err(format!("{k} 未知值"))}}
fn color(v:&Value)->bool { v.as_str().is_some_and(|s| s.len()==7 && s.starts_with('#') && s[1..].bytes().all(|b| b.is_ascii_hexdigit())) }
pub(crate) fn validate(d: &Value) -> Result<(), String> {
    if serde_json::to_vec(d).map_err(err)?.len()>LIMIT { return Err("结构载荷最多 8 MiB".into()); }
    let mut legacy=d.clone(); legacy.as_object_mut().ok_or("Expected document object")?.remove("backgroundImage");
    legacy.as_object_mut().unwrap().remove("theme");
    if d.get("theme").is_some() { one(d,"theme",&["adaptive","paper","midnight"])?; }
    keys(&legacy,&["schemaVersion","id","projectId","title","rootId","layout","gap","palette","background","topics","relationships"])?;
    if d["schemaVersion"]!=1 { return Err("未知文档版本".into()); }
    let map=s(d,"id")?; id(map)?; id(s(d,"rootId")?)?; if !d["projectId"].is_null(){id(s(d,"projectId")?)?;}
    text(d,"title",200)?; if s(d,"title")?.is_empty(){return Err("导图名称不能为空".into());}
    one(d,"layout",&["bilateral","right","free"])?;one(d,"palette",&["branches","neutral"])?;one(d,"background",&["plain","dots"])?;number(d,"gap",16.,160.,true)?;
    if let Some(bg)=d.get("backgroundImage").filter(|v|!v.is_null()) {
        keys(bg,&["data","fit","opacity"])?;one(bg,"fit",&["cover","contain","tile"])?;number(bg,"opacity",0.,100.,true)?;
        validate_background(s(bg,"data")?)?;
    }
    let topics=d["topics"].as_array().ok_or("缺少主题")?;let relations=d["relationships"].as_array().ok_or("缺少关系")?;
    if topics.is_empty() || topics.len()>5000 || relations.len()>10000 {return Err("每图须有 1–5000 主题，最多 10000 关系".into());}
    let mut by_id=HashMap::new();let mut orders=HashSet::new();let mut roots=0;
    for t in topics {
        let mut legacy_topic=t.clone();
        for key in ["styleOverrides","branchStyle"] {
            if let Some(style)=legacy_topic.as_object_mut().ok_or("Expected topic object")?.remove(key) { validate_partial_style(&style)?; }
        }
        keys(&legacy_topic,&["id","mapId","parentId","role","order","text","note","side","collapsed","locked","x","y","style"])?;
        let tid=s(t,"id")?;id(tid)?;if by_id.insert(tid,t).is_some() || s(t,"mapId")?!=map{return Err("重复 ID 或跨图主题".into());}
        one(t,"role",&["main","topic","free"])?;one(t,"side",&["auto","left","right"])?;number(t,"order",0.,5000.,true)?;
        if t["collapsed"].as_bool().is_none() || t["locked"].as_bool().is_none(){return Err("主题布尔字段无效".into());}
        number(t,"x",-1e6,1e6,false)?;number(t,"y",-1e6,1e6,false)?;text(t,"text",4096)?;text(t,"note",65536)?;
        let parent=t["parentId"].as_str();
        if s(t,"role")?=="topic" {id(parent.ok_or("普通主题必须有父级")?)?;}else if !t["parentId"].is_null(){return Err("根主题不能有父级".into());}
        if s(t,"role")?=="main"{roots+=1;if tid!=s(d,"rootId")?{return Err("中心根不匹配".into());}}
        if !orders.insert((parent,t["order"].as_u64().ok_or("排序无效")?)){return Err("同级排序重复".into());}
        let st=&t["style"];let mut legacy_style=st.clone();if let Some(shape)=legacy_style.as_object_mut().ok_or("Expected style object")?.remove("shape"){if !["rectangle","rounded","ellipse","pill","diamond"].contains(&shape.as_str().unwrap_or("")){return Err("Invalid node shape".into());}}keys(&legacy_style,&["fontSize","color","fill","border","width","bold"])?;number(st,"fontSize",10.,48.,true)?;number(st,"width",100.,600.,true)?;
        if st["bold"].as_bool().is_none() || ["color","fill","border"].iter().any(|k| !st[*k].is_null() && !color(&st[*k])){return Err("非法主题样式".into());}
    }
    if roots!=1{return Err("每图必须恰有一个中心根".into());}
    for t in topics {
        let mut seen=HashSet::from([s(t,"id")?]);let mut parent=t["parentId"].as_str();
        while let Some(p)=parent {if !seen.insert(p) || seen.len()>129{return Err("父链循环或深度超过 128".into());}let p=by_id.get(p).ok_or("悬空父级")?;parent=p["parentId"].as_str();}
    }
    let mut ids=HashSet::new();
    for r in relations {
        let mut legacy_relation=r.clone();
        if let Some(route)=legacy_relation.as_object_mut().ok_or("Expected relationship object")?.remove("routing") {
            keys(&route,&["kind","bend"])?;one(&route,"kind",&["straight","curve","elbow"])?;number(&route,"bend",-400.,400.,false)?;
        }
        keys(&legacy_relation,&["id","mapId","sourceId","targetId","label","direction","line","color"])?;let rid=s(r,"id")?;id(rid)?;
        let a=s(r,"sourceId")?;let b=s(r,"targetId")?;
        if !ids.insert(rid)||s(r,"mapId")?!=map||a==b||!by_id.contains_key(a)||!by_id.contains_key(b){return Err("关系 ID 或端点无效".into());}
        if by_id[a]["parentId"]==b || by_id[b]["parentId"]==a{return Err("父子连线不能重复为关系".into());}
        text(r,"label",4096)?;one(r,"direction",&["none","forward","both"])?;one(r,"line",&["solid","dashed"])?;if !color(&r["color"]){return Err("非法关系颜色".into());}
    } Ok(())
}
fn validate_partial_style(style: &Value) -> Result<(), String> {
    let obj=style.as_object().ok_or("Style overrides must be an object")?;
    for (key,value) in obj {
        match key.as_str() {
            "fontSize" => number(style,key,10.,48.,true)?,
            "width" => number(style,key,100.,600.,true)?,
            "bold" => if !value.is_boolean() { return Err("Invalid bold override".into()); },
            "shape" => one(style,key,&["rectangle","rounded","ellipse","pill","diamond"])?,
            "color" | "fill" | "border" => if !value.is_null() && !color(value) { return Err("Invalid colour override".into()); },
            _ => return Err("Unknown style override".into()),
        }
    }
    Ok(())
}
fn validate_background(data:&str)->Result<(),String>{
    use base64::Engine;
    if data.len()>5_600_000{return Err("Background image exceeds 4 MiB".into());}
    let (encoded,name)=if let Some(raw)=data.strip_prefix("data:image/png;base64,"){(raw,"background.png")}else if let Some(raw)=data.strip_prefix("data:image/jpeg;base64,"){(raw,"background.jpg")}else{return Err("Background must be an embedded PNG/JPEG".into());};
    let bytes=base64::engine::general_purpose::STANDARD.decode(encoded).map_err(|_|"Invalid background base64")?;
    crate::resource_files::inspect(&bytes,name)?;Ok(())
}
pub(crate) async fn pool(app:&tauri::AppHandle,window:&tauri::WebviewWindow)->Result<SqlitePool,String>{
    if window.label()!="main"{return Err("仅主窗口可操作导图".into());}let instances=app.state::<tauri_plugin_sql::DbInstances>();let dbs=instances.0.read().await;
    let Some(tauri_plugin_sql::DbPool::Sqlite(p))=dbs.get("sqlite:mosaicmind.db")else{return Err("数据库未打开".into());};Ok(p.clone())
}
fn record(row:&sqlx::sqlite::SqliteRow)->Result<Value,String>{Ok(json!({"document":serde_json::from_str::<Value>(&row.get::<String,_>("snapshot_json")).map_err(err)?,"revision":row.get::<i64,_>("revision"),"deletedAt":row.get::<Option<String>,_>("deleted_at"),"createdAt":row.get::<String,_>("created_at"),"updatedAt":row.get::<String,_>("updated_at")}))}
#[tauri::command]
pub async fn mindmap_load(app:tauri::AppHandle,window:tauri::WebviewWindow,map_id:String)->Result<Option<Value>,String>{
    let p=pool(&app,&window).await?;let row=sqlx::query("SELECT * FROM mindmap_documents WHERE id=?").bind(map_id).fetch_optional(&p).await.map_err(err)?;row.as_ref().map(record).transpose()
}
#[tauri::command]
pub async fn mindmap_metadata(app:tauri::AppHandle,window:tauri::WebviewWindow,map_id:String)->Result<Option<Value>,String>{
 let p=pool(&app,&window).await?;
 let r=sqlx::query("SELECT project_id,revision,deleted_at FROM mindmap_documents WHERE id=?").bind(map_id).fetch_optional(&p).await.map_err(err)?;
 Ok(r.map(|r|json!({"projectId":r.get::<Option<String>,_>("project_id"),"revision":r.get::<i64,_>("revision"),"deletedAt":r.get::<Option<String>,_>("deleted_at")})))
}
#[cfg(test)]
pub(crate) async fn read_page(p:&SqlitePool,map_id:&str,project_id:Option<&str>,revision:i64,offset:i64,limit:i64)->Result<Value,String>{
 read_range(p,map_id,project_id,revision,offset,limit,false).await
}
async fn read_range(p:&SqlitePool,map_id:&str,project_id:Option<&str>,revision:i64,offset:i64,limit:i64,summary:bool)->Result<Value,String>{
 if offset<0 || !(1..=128).contains(&limit){return Err("invalid_arguments".into());}
 let mut tx=p.begin().await.map_err(err)?;
 let row=sqlx::query("SELECT revision,json_remove(snapshot_json,'$.topics','$.relationships','$.backgroundImage') AS header,json_array_length(snapshot_json,'$.topics') AS total,json_array_length(snapshot_json,'$.relationships') AS relations,json_type(snapshot_json,'$.backgroundImage.data') IS NOT NULL AS background FROM mindmap_documents WHERE id=? AND project_id IS ? AND deleted_at IS NULL")
 .bind(map_id).bind(project_id).fetch_optional(&mut *tx).await.map_err(err)?.ok_or("not_visible")?;
 if row.get::<i64,_>("revision")!=revision{return Err("version_conflict".into());}
 let total=row.get::<i64,_>("total");if offset>total{return Err("invalid_arguments".into());}
 // Keep array order for v1 offset compatibility. Only a bounded candidate prefix crosses IPC.
 let rows=if summary {Vec::new()} else {sqlx::query("SELECT value FROM (SELECT value,sum(length(CAST(value AS BLOB))) OVER(ORDER BY key ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS preceding_bytes FROM (SELECT key,value FROM json_each((SELECT snapshot_json FROM mindmap_documents WHERE id=?),'$.topics') WHERE key>=? ORDER BY key LIMIT ?)) WHERE coalesce(preceding_bytes,0)<250000")
 .bind(map_id).bind(offset).bind(limit).fetch_all(&mut *tx).await.map_err(err)?};
 let topics=rows.iter().map(|r|serde_json::from_str::<Value>(&r.get::<String,_>("value")).map_err(err)).collect::<Result<Vec<_>,_>>()?;
 let end=offset+topics.len() as i64;
 let mut result=json!({"header":serde_json::from_str::<Value>(&row.get::<String,_>("header")).map_err(err)?,"topics":topics,"total":total,"nextOffset":if !summary && end<total{Some(end)}else{None},"relationshipsTotal":row.get::<i64,_>("relations"),"hasBackgroundImage":row.get::<bool,_>("background")});
 if summary {result["summaryOnly"]=json!(true);}
 tx.commit().await.map_err(err)?;Ok(result)
}
#[tauri::command]
pub async fn mindmap_read_page(app:tauri::AppHandle,window:tauri::WebviewWindow,map_id:String,project_id:Option<String>,revision:i64,offset:i64,limit:i64,summary:Option<bool>)->Result<Value,String>{
 read_range(&pool(&app,&window).await?,&map_id,project_id.as_deref(),revision,offset,limit,summary.unwrap_or(false)).await
}
#[tauri::command]
pub async fn mindmap_list(app:tauri::AppHandle,window:tauri::WebviewWindow,project_id:Option<String>,query:String,trash:bool,offset:i64,recent:bool,expected_version:Option<i64>)->Result<Value,String>{
    list_page(&pool(&app,&window).await?,project_id,&query,trash,offset,recent,expected_version).await
}
pub(crate) async fn list_page(p:&SqlitePool,project_id:Option<String>,query:&str,trash:bool,offset:i64,recent:bool,expected_version:Option<i64>)->Result<Value,String>{
    if query.encode_utf16().count()>1024||offset<0{return Err("列表参数无效".into());}
    let mut tx=p.begin().await.map_err(err)?;
    let version:i64=sqlx::query_scalar("SELECT version FROM mindmap_list_epoch WHERE singleton=1").fetch_one(&mut *tx).await.map_err(err)?;
    if expected_version.is_some_and(|v|v!=version){return Err("version_conflict".into());}
    let rows=sqlx::query("SELECT d.id,d.title,d.revision,d.updated_at,d.deleted_at FROM mindmap_documents d LEFT JOIN mindmap_recent r ON r.map_id=d.id WHERE d.project_id IS ? AND (d.deleted_at IS NOT NULL)=? AND instr(lower(d.title),lower(?))>0 AND (?=0 OR r.map_id IS NOT NULL) ORDER BY CASE WHEN ? THEN r.opened_at ELSE d.updated_at END DESC,d.id LIMIT 41 OFFSET ?")
        .bind(project_id).bind(trash).bind(query).bind(recent).bind(recent).bind(offset).fetch_all(&mut *tx).await.map_err(err)?;
    tx.commit().await.map_err(err)?;
    Ok(json!({"version":version,"more":rows.len()>40,"items":rows.iter().take(40).map(|r|json!({"id":r.get::<String,_>("id"),"title":r.get::<String,_>("title"),"revision":r.get::<i64,_>("revision"),"updatedAt":r.get::<String,_>("updated_at"),"deletedAt":r.get::<Option<String>,_>("deleted_at")})).collect::<Vec<_>>()}))
}
pub(crate) async fn versions(p:&SqlitePool,map:&str,source:Option<(i64,i64)>)->Result<Value,String>{
    id(map)?;
    let mut tx=p.begin().await.map_err(err)?;
    let head:i64=sqlx::query_scalar("SELECT revision FROM mindmap_documents WHERE id=? AND deleted_at IS NULL").bind(map).fetch_optional(&mut *tx).await.map_err(err)?.ok_or("not_found：导图不存在或已删除")?;
    let result=if let Some((revision,expected))=source {
        if revision<1 || head!=expected {return Err("stale_preview：导图已更新，请重新浏览".into());}
        let r=sqlx::query("SELECT snapshot_json,created_at FROM mindmap_versions WHERE map_id=? AND revision=?").bind(map).bind(revision).fetch_optional(&mut *tx).await.map_err(err)?.ok_or("version_expired：版本已淘汰")?;
        let d:Value=serde_json::from_str(&r.get::<String,_>("snapshot_json")).map_err(err)?;validate(&d)?;
        json!({"mapId":map,"currentRevision":head,"revision":revision,"createdAt":r.get::<String,_>("created_at"),"document":d})
    } else {
        let rows=sqlx::query("SELECT revision,created_at,json_extract(snapshot_json,'$.title') AS title FROM mindmap_versions WHERE map_id=? ORDER BY revision DESC").bind(map).fetch_all(&mut *tx).await.map_err(err)?;
        json!({"mapId":map,"currentRevision":head,"items":rows.iter().map(|r|json!({"revision":r.get::<i64,_>("revision"),"createdAt":r.get::<String,_>("created_at"),"title":r.get::<String,_>("title")})).collect::<Vec<_>>()})
    };
    tx.commit().await.map_err(err)?;Ok(result)
}
#[tauri::command]
pub async fn mindmap_versions(app:tauri::AppHandle,window:tauri::WebviewWindow,map_id:String)->Result<Value,String>{versions(&pool(&app,&window).await?,&map_id,None).await}
#[tauri::command]
pub async fn mindmap_version(app:tauri::AppHandle,window:tauri::WebviewWindow,map_id:String,revision:i64,expected_revision:i64)->Result<Value,String>{versions(&pool(&app,&window).await?,&map_id,Some((revision,expected_revision))).await}
#[tauri::command]
pub async fn mindmap_receipt(app:tauri::AppHandle,window:tauri::WebviewWindow,operation_id:String,request_hash:String)->Result<Option<Value>,String>{
    lookup(&pool(&app,&window).await?,&operation_id,&request_hash).await
}
async fn lookup(p:&SqlitePool,op:&str,hash:&str)->Result<Option<Value>,String>{
    let r=sqlx::query("SELECT request_hash,receipt_json FROM mindmap_operations WHERE operation_id=?").bind(op).fetch_optional(p).await.map_err(err)?;
    if let Some(r)=r {if r.get::<String,_>("request_hash")!=hash{return Err("操作 ID 已绑定不同请求".into());}return Ok(Some(serde_json::from_str(&r.get::<String,_>("receipt_json")).map_err(err)?));}Ok(None)
}
#[tauri::command]
pub async fn mindmap_commit(app:tauri::AppHandle,window:tauri::WebviewWindow,request:String,request_hash:String)->Result<Value,String>{commit(&pool(&app,&window).await?,&request,&request_hash).await}
fn request_keys(req:&Value)->Result<(),String>{
    let mut fields=vec!["operationId","mapId","sessionId","localVersion","expectedRevision","kind","snapshot"];
    if req["kind"]=="history" {fields.push("sourceRevision");number(req,"sourceRevision",1.,9007199254740991.,true)?;}
    keys(req,&fields)
}
pub(crate) async fn commit(p:&SqlitePool,raw:&str,hash:&str)->Result<Value,String>{
    if raw.len()>LIMIT+4096 || format!("{:x}",Sha256::digest(raw.as_bytes()))!=hash{return Err("请求大小或哈希不符".into());}
    let req:Value=serde_json::from_str(raw).map_err(err)?;request_keys(&req)?;
    let op=s(&req,"operationId")?;id(op)?;id(s(&req,"sessionId")?)?;let map=s(&req,"mapId")?;id(map)?;
    let expected=req["expectedRevision"].as_i64().filter(|r|*r>=0).ok_or("revision 无效")?;let version=req["localVersion"].as_u64().ok_or("本地版本无效")?;
    one(&req,"kind",&["create","save","trash","restore","history"])?;let kind=s(&req,"kind")?;let d=&req["snapshot"];validate(d)?;if d["id"]!=map{return Err("快照身份不符".into());}
    // BEGIN IMMEDIATE serializes receipt lookup with content writes, including concurrent retries.
    let mut tx=p.begin_with("BEGIN IMMEDIATE").await.map_err(err)?;
    let prior=sqlx::query("SELECT request_hash,receipt_json FROM mindmap_operations WHERE operation_id=?").bind(op).fetch_optional(&mut *tx).await.map_err(err)?;
    if let Some(r)=prior{if r.get::<String,_>("request_hash")!=hash{return Err("操作 ID 已绑定不同请求".into());}return serde_json::from_str(&r.get::<String,_>("receipt_json")).map_err(err);}
    let old=sqlx::query("SELECT * FROM mindmap_documents WHERE id=?").bind(map).fetch_optional(&mut *tx).await.map_err(err)?;
    if kind=="create" {if expected!=0||old.is_some(){return Err("conflict：目标已存在".into());}}
    else {let r=old.as_ref().ok_or("conflict：原导图不存在，请创建安全副本")?;
        if r.get::<i64,_>("revision")!=expected || (kind!="restore" && r.get::<Option<String>,_>("deleted_at").is_some()) || (kind=="restore" && r.get::<Option<String>,_>("deleted_at").is_none()) {return Err("conflict：原图已更新或删除，保留原基线和草稿".into());}
        let baseline:Value=serde_json::from_str(&r.get::<String,_>("snapshot_json")).map_err(err)?;
        if baseline["projectId"]!=d["projectId"] || (!["save","history"].contains(&kind) && baseline!=*d){return Err("项目或回收站快照不匹配".into());}
    }
    if kind=="history" {
        let source=req["sourceRevision"].as_i64().filter(|r|*r>0).ok_or("sourceRevision 无效")?;
        let raw:Option<String>=sqlx::query_scalar("SELECT snapshot_json FROM mindmap_versions WHERE map_id=? AND revision=?").bind(map).bind(source).fetch_optional(&mut *tx).await.map_err(err)?;
        let original:Value=serde_json::from_str(&raw.ok_or("version_expired：原版本已淘汰，请重新浏览")?).map_err(err)?;
        if original!=*d {return Err("stale_preview：原版本与固定快照不符".into());}
    }
    if let Some(project)=d["projectId"].as_str(){if sqlx::query("SELECT id FROM projects WHERE id=?").bind(project).fetch_optional(&mut *tx).await.map_err(err)?.is_none(){return Err("目标项目不存在".into());}}
    let now:String=sqlx::query_scalar("SELECT strftime('%Y-%m-%dT%H:%M:%fZ','now')").fetch_one(&mut *tx).await.map_err(err)?;
    let deleted=if kind=="trash"{Some(now.clone())}else{None};let revision=expected+1;let snapshot=serde_json::to_string(d).map_err(err)?;
    sqlx::query("INSERT INTO mindmap_documents(id,project_id,title,root_topic_id,revision,snapshot_json,created_at,updated_at,deleted_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,root_topic_id=excluded.root_topic_id,revision=excluded.revision,snapshot_json=excluded.snapshot_json,updated_at=excluded.updated_at,deleted_at=excluded.deleted_at")
        .bind(map).bind(d["projectId"].as_str()).bind(s(d,"title")?).bind(s(d,"rootId")?).bind(revision).bind(&snapshot).bind(&now).bind(&now).bind(&deleted).execute(&mut *tx).await.map_err(err)?;
    // Diff normalized rows; unchanged topics are not rewritten.
    let topics=d["topics"].as_array().unwrap();let relations=d["relationships"].as_array().unwrap();
    let old_topics:HashMap<String,String>=sqlx::query("SELECT id,data_json FROM mindmap_topics WHERE map_id=?").bind(map).fetch_all(&mut *tx).await.map_err(err)?.into_iter().map(|r|(r.get("id"),r.get("data_json"))).collect();
    let old_rel:HashMap<String,String>=sqlx::query("SELECT id,data_json FROM mindmap_relationships WHERE map_id=?").bind(map).fetch_all(&mut *tx).await.map_err(err)?.into_iter().map(|r|(r.get("id"),r.get("data_json"))).collect();
    let new_topics:HashSet<&str>=topics.iter().map(|t|t["id"].as_str().unwrap()).collect();let new_rel:HashSet<&str>=relations.iter().map(|t|t["id"].as_str().unwrap()).collect();
    for rid in old_rel.keys().filter(|k|!new_rel.contains(k.as_str())){sqlx::query("DELETE FROM mindmap_relationships WHERE map_id=? AND id=?").bind(map).bind(rid).execute(&mut *tx).await.map_err(err)?;}
    for tid in old_topics.keys().filter(|k|!new_topics.contains(k.as_str())){sqlx::query("DELETE FROM mindmap_topics WHERE map_id=? AND id=?").bind(map).bind(tid).execute(&mut *tx).await.map_err(err)?;}
    for t in topics {let data=serde_json::to_string(t).map_err(err)?;let tid=s(t,"id")?;if old_topics.get(tid)==Some(&data){continue;}
        sqlx::query("INSERT INTO mindmap_topics(map_id,id,parent_id,role,order_key,data_json) VALUES(?,?,?,?,?,?) ON CONFLICT(map_id,id) DO UPDATE SET parent_id=excluded.parent_id,role=excluded.role,order_key=excluded.order_key,data_json=excluded.data_json")
            .bind(map).bind(tid).bind(t["parentId"].as_str()).bind(s(t,"role")?).bind(t["order"].as_i64().unwrap()).bind(data).execute(&mut *tx).await.map_err(err)?;}
    for r in relations{let data=serde_json::to_string(r).map_err(err)?;let rid=s(r,"id")?;if old_rel.get(rid)==Some(&data){continue;}
        sqlx::query("INSERT INTO mindmap_relationships(map_id,id,source_id,target_id,data_json) VALUES(?,?,?,?,?) ON CONFLICT(map_id,id) DO UPDATE SET source_id=excluded.source_id,target_id=excluded.target_id,data_json=excluded.data_json")
            .bind(map).bind(rid).bind(s(r,"sourceId")?).bind(s(r,"targetId")?).bind(data).execute(&mut *tx).await.map_err(err)?;}
    sqlx::query("INSERT INTO mindmap_versions VALUES(?,?,?,?)").bind(map).bind(revision).bind(snapshot).bind(&now).execute(&mut *tx).await.map_err(err)?;
    // Ordinary saves retain 20 versions. A confirmed history restore does not delete existing history. Receipts remain permanent.
    if kind!="history" {sqlx::query("DELETE FROM mindmap_versions WHERE map_id=? AND revision<=?").bind(map).bind(revision-20).execute(&mut *tx).await.map_err(err)?;}
    let receipt=json!({"operationId":op,"requestHash":hash,"mapId":map,"revision":revision,"localVersion":version,"deletedAt":deleted,"updatedAt":now});
    sqlx::query("INSERT INTO mindmap_operations VALUES(?,?,?,?,?)").bind(op).bind(map).bind(hash).bind(serde_json::to_string(&receipt).map_err(err)?).bind(now).execute(&mut *tx).await.map_err(err)?;
    tx.commit().await.map_err(err)?;Ok(receipt)
}
#[tauri::command]
pub async fn mindmap_checkpoint(app:tauri::AppHandle,window:tauri::WebviewWindow,record:Value)->Result<(),String>{checkpoint(&pool(&app,&window).await?,record).await}
fn validate_view(v:&Value)->Result<(),String>{
    keys(v,&["viewport","selection","outline","inspector"])?;keys(&v["viewport"],&["x","y","zoom"])?;
    number(&v["viewport"],"x",-1e9,1e9,false)?;number(&v["viewport"],"y",-1e9,1e9,false)?;number(&v["viewport"],"zoom",0.05,3.,false)?;
    let selection=v["selection"].as_array().filter(|a|a.len()<=5000).ok_or("视图选区超限")?;
    for value in selection{id(value.as_str().ok_or("选区 ID 无效")?)?;}
    if v["outline"].as_bool().is_none()||v["inspector"].as_bool().is_none(){return Err("视图布尔值无效".into());}Ok(())
}
fn validate_checkpoint(r:&Value)->Result<(),String>{
    let mut fields=vec!["sessionId","generation","document","baseline","revision","version","savedVersion","pending","edit","deletedAt","view"];
    if r.get("recoveryOf").is_some(){fields.push("recoveryOf");if !r["recoveryOf"].is_null(){id(s(r,"recoveryOf")?)?;}}
    keys(r,&fields)?;
    id(s(r,"sessionId")?)?;validate(&r["document"])?;validate(&r["baseline"])?;validate_view(&r["view"])?;
    for field in ["generation","revision","version"]{number(r,field,0.,9007199254740991.,true)?;}
    number(r,"savedVersion",-1.,r["version"].as_f64().unwrap(),true)?;
    if r["document"]["id"]!=r["baseline"]["id"]||r["document"]["projectId"]!=r["baseline"]["projectId"]{return Err("检查点基线身份不符".into());}
    if !r["deletedAt"].is_null(){text(r,"deletedAt",100)?;}
    if !r["edit"].is_null(){let edit=&r["edit"];keys(edit,&["topicId","text"])?;text(edit,"text",4096)?;
        if !r["document"]["topics"].as_array().unwrap().iter().any(|t|t["id"]==edit["topicId"]){return Err("未提交文字的主题已不存在".into());}}
    if !r["pending"].is_null(){let pending=&r["pending"];keys(pending,&["request","requestHash","value"])?;
        let raw=s(pending,"request")?;if raw.len()>LIMIT+4096||format!("{:x}",Sha256::digest(raw.as_bytes()))!=s(pending,"requestHash")?{return Err("检查点意图哈希无效".into());}
        let req:Value=serde_json::from_str(raw).map_err(err)?;request_keys(&req)?;
        id(s(&req,"operationId")?)?;one(&req,"kind",&["create","save","trash","restore","history"])?;validate(&req["snapshot"])?;
        number(&req,"localVersion",0.,r["version"].as_f64().unwrap(),true)?;
        if req!=pending["value"]||req["mapId"]!=r["document"]["id"]||req["snapshot"]["id"]!=req["mapId"]||req["sessionId"]!=r["sessionId"]||req["expectedRevision"]!=r["revision"]{return Err("检查点意图身份无效".into());}}
    Ok(())
}
pub(crate) async fn checkpoint(p:&SqlitePool,r:Value)->Result<(),String>{
    let raw=serde_json::to_string(&r).map_err(err)?;if raw.len()>32*1024*1024{return Err("单份导图草稿最多 32 MiB".into());}
    validate_checkpoint(&r)?;let generation=r["generation"].as_i64().ok_or("检查点代次无效")?;
    let mut tx=p.begin_with("BEGIN IMMEDIATE").await.map_err(err)?;
    let (count,bytes):(i64,i64)=sqlx::query_as("SELECT COUNT(*),COALESCE(SUM(length(CAST(record_json AS BLOB))),0) FROM mindmap_checkpoints WHERE session_id<>?").bind(s(&r,"sessionId")?).fetch_one(&mut *tx).await.map_err(err)?;
    if count>=64 || bytes+raw.len() as i64>256*1024*1024{return Err("导图草稿预算为 64 会话 / 256 MiB；请先处理已有草稿，不自动淘汰".into());}
    sqlx::query("INSERT INTO mindmap_checkpoints VALUES(?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(session_id) DO UPDATE SET generation=excluded.generation,record_json=excluded.record_json,updated_at=excluded.updated_at WHERE excluded.generation>=mindmap_checkpoints.generation")
        .bind(s(&r,"sessionId")?).bind(generation).bind(raw).execute(&mut *tx).await.map_err(err)?;tx.commit().await.map_err(err)?;Ok(())
}
#[tauri::command]
pub async fn mindmap_checkpoints(app:tauri::AppHandle,window:tauri::WebviewWindow)->Result<Vec<Value>,String>{let p=pool(&app,&window).await?;sqlx::query("SELECT record_json FROM mindmap_checkpoints ORDER BY updated_at").fetch_all(&p).await.map_err(err)?.iter().map(|r|serde_json::from_str(&r.get::<String,_>("record_json")).map_err(err)).collect()}
#[tauri::command]
pub async fn mindmap_clear_checkpoint(app:tauri::AppHandle,window:tauri::WebviewWindow,session_id:String,generation:i64)->Result<(),String>{sqlx::query("DELETE FROM mindmap_checkpoints WHERE session_id=? AND generation<=?").bind(session_id).bind(generation).execute(&pool(&app,&window).await?).await.map_err(err)?;Ok(())}
#[tauri::command]
pub async fn mindmap_view(app:tauri::AppHandle,window:tauri::WebviewWindow,map_id:String,state:Option<Value>,clear_recent:bool,project_id:Option<String>)->Result<Option<Value>,String>{
    let p=pool(&app,&window).await?;
    if clear_recent{sqlx::query("DELETE FROM mindmap_recent WHERE map_id IN (SELECT id FROM mindmap_documents WHERE project_id IS ?)").bind(project_id).execute(&p).await.map_err(err)?;return Ok(None);}
    if let Some(state)=state {validate_view(&state)?;if serde_json::to_vec(&state).map_err(err)?.len()>512*1024{return Err("视图状态超限".into());}sqlx::query("INSERT INTO mindmap_view_states VALUES(?,?) ON CONFLICT(map_id) DO UPDATE SET state_json=excluded.state_json").bind(map_id).bind(state.to_string()).execute(&p).await.map_err(err)?;Ok(None)}else{
        sqlx::query("INSERT INTO mindmap_recent VALUES(?,strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(map_id) DO UPDATE SET opened_at=excluded.opened_at").bind(&map_id).execute(&p).await.map_err(err)?;
        let row:Option<String>=sqlx::query_scalar("SELECT state_json FROM mindmap_view_states WHERE map_id=?").bind(map_id).fetch_optional(&p).await.map_err(err)?;row.map(|s|serde_json::from_str(&s).map_err(err)).transpose()
    }
}

#[cfg(test)] mod tests {
    use super::*;
    fn document()->Value{json!({"schemaVersion":1,"id":"map","projectId":null,"title":"独立","rootId":"root","layout":"bilateral","gap":32,"palette":"branches","background":"dots","topics":[topic("root",Value::Null,"main",0)],"relationships":[]})}
    fn topic(id:&str,parent:Value,role:&str,order:u32)->Value{json!({"id":id,"mapId":"map","parentId":parent,"role":role,"order":order,"text":"中文","note":"独立备注","side":"auto","collapsed":false,"locked":false,"x":0,"y":0,"style":{"fontSize":16,"width":180,"color":null,"fill":null,"border":null,"bold":false}})}
    #[test]fn validation(){let d=document();assert!(validate(&d).is_ok());let mut bad=d.clone();bad["topics"][0]["style"]["backgroundImage"]=json!("url(x)");assert!(validate(&bad).is_err());let mut bad=d.clone();bad["topics"][0]["parentId"]=json!("root");assert!(validate(&bad).is_err());let mut bad=d.clone();bad["topics"].as_array_mut().unwrap().push(topic("a",json!("b"),"topic",0));bad["topics"].as_array_mut().unwrap().push(topic("b",json!("a"),"topic",0));assert!(validate(&bad).is_err());}
    #[test]fn portable_styles_and_background_validation(){
        use base64::Engine;
        let mut d=document();d["topics"][0]["style"]["shape"]=json!("diamond");assert!(validate(&d).is_ok());
        let mut out=std::io::Cursor::new(Vec::new());image::DynamicImage::new_rgb8(2,3).write_to(&mut out,image::ImageFormat::Png).unwrap();
        d["backgroundImage"]=json!({"data":format!("data:image/png;base64,{}",base64::engine::general_purpose::STANDARD.encode(out.into_inner())),"fit":"cover","opacity":35});
        assert!(validate(&d).is_ok());d["backgroundImage"]["opacity"]=json!(101);assert!(validate(&d).is_err());
        d["backgroundImage"]["opacity"]=json!(35);d["backgroundImage"]["data"]=json!("data:image/png;base64,aGVsbG8=");assert!(validate(&d).is_err());
        d["backgroundImage"]=Value::Null;d["topics"][0]["style"]["shape"]=json!("unknown");assert!(validate(&d).is_err());
    }
    #[test]fn inherited_styles_roundtrip_and_validation(){
        let mut d=document();
        d["theme"]=json!("midnight");
        d["topics"][0]["styleOverrides"]=json!({});
        d["topics"][0]["branchStyle"]=json!({"width":260,"bold":true,"shape":"pill","fill":"#123456"});
        assert!(validate(&d).is_ok());
        assert_eq!(d,serde_json::from_str::<Value>(&serde_json::to_string(&d).unwrap()).unwrap());
        for invalid in [json!({"fontSize":null}),json!({"bold":1}),json!({"width":601}),json!({"shape":"star"}),json!({"fill":"url(x)"}),json!({"text":"changed"})] {
            let mut bad=d.clone();bad["topics"][0]["styleOverrides"]=invalid;assert!(validate(&bad).is_err());
        }
        d["theme"]=json!("unknown");assert!(validate(&d).is_err());
    }
    #[test]fn relationship_routing_validation(){
        let mut d=document();
        d["topics"].as_array_mut().unwrap().push(topic("a",json!("root"),"topic",0));
        d["topics"].as_array_mut().unwrap().push(topic("b",json!("root"),"topic",1));
        d["relationships"]=json!([{"id":"rel","mapId":"map","sourceId":"a","targetId":"b","label":"保留","direction":"both","line":"dashed","color":"#123456"}]);
        assert!(validate(&d).is_ok());
        for kind in ["straight","curve","elbow"] {d["relationships"][0]["routing"]=json!({"kind":kind,"bend":-125.5});assert!(validate(&d).is_ok());}
        for routing in [json!({"kind":"curve","bend":401}),json!({"kind":"unknown","bend":0}),json!({"kind":"curve","bend":null}),json!({"kind":"curve","bend":0,"x":1})] {
            d["relationships"][0]["routing"]=routing;assert!(validate(&d).is_err());
        }
        d["relationships"][0]["routing"]=json!({"kind":"curve","bend":100});
        d["relationships"][0]["targetId"]=json!("a");assert!(validate(&d).is_err());
        d["relationships"][0]["targetId"]=json!("root");assert!(validate(&d).is_err());
    }
    #[test]fn bounds(){let mut d=document();d["topics"][0]["style"]["width"]=json!(999);assert!(validate(&d).is_err());d=document();for n in 1..=129{d["topics"].as_array_mut().unwrap().push(topic(&format!("n{n}"),json!(if n==1{"root".to_owned()}else{format!("n{}",n-1)}),"topic",0));}assert!(validate(&d).is_err());}
    #[test]fn checkpoint_identity_and_input(){let mut r=json!({"sessionId":"session","generation":1,"document":document(),"baseline":document(),"revision":1,"version":0,"savedVersion":0,"pending":null,"edit":{"topicId":"root","text":"未确认中文"},"deletedAt":null,"view":{"viewport":{"x":0,"y":0,"zoom":1},"selection":["root"],"outline":false,"inspector":true}});assert!(validate_checkpoint(&r).is_ok());r["edit"]["topicId"]=json!("missing");assert!(validate_checkpoint(&r).is_err());r["edit"]=Value::Null;r["view"]["viewport"]["zoom"]=json!(0);assert!(validate_checkpoint(&r).is_err());}
    #[test]fn history_transaction_retention_and_fixed_retry(){tauri::async_runtime::block_on(async{
        use base64::Engine;
        let p=SqlitePool::connect("sqlite::memory:").await.unwrap();
        sqlx::raw_sql("PRAGMA foreign_keys=ON; CREATE TABLE projects(id TEXT PRIMARY KEY);").execute(&p).await.unwrap();
        sqlx::raw_sql(include_str!("../migrations/0017_standalone_mindmaps.sql")).execute(&p).await.unwrap();
        let mut d=document();
        let mut first=Value::Null;
        for revision in 1..=25 {
            if revision==2 {
                d["theme"]=json!("midnight");
                d["topics"][0]["styleOverrides"]=json!({"shape":"diamond","fill":"#123456"});
                d["topics"][0]["collapsed"]=json!(true);
                d["topics"].as_array_mut().unwrap().push(topic("a",json!("root"),"topic",0));
                d["topics"].as_array_mut().unwrap().push(topic("b",json!("root"),"topic",1));
                d["relationships"]=json!([{"id":"rel","mapId":"map","sourceId":"a","targetId":"b","label":"保留备注关系","direction":"both","line":"dashed","color":"#123456","routing":{"kind":"curve","bend":20}}]);
                let mut out=std::io::Cursor::new(Vec::new());image::DynamicImage::new_rgb8(2,3).write_to(&mut out,image::ImageFormat::Png).unwrap();
                d["backgroundImage"]=json!({"data":format!("data:image/png;base64,{}",base64::engine::general_purpose::STANDARD.encode(out.into_inner())),"fit":"contain","opacity":25});
            }
            d["title"]=json!(format!("version {revision}"));
            let req=json!({"operationId":format!("op{revision}"),"mapId":"map","sessionId":"session","localVersion":revision,"expectedRevision":revision-1,"kind":if revision==1{"create"}else{"save"},"snapshot":d});
            let raw=req.to_string();commit(&p,&raw,&format!("{:x}",Sha256::digest(raw.as_bytes()))).await.unwrap();
            if revision==1 {first=versions(&p,"map",Some((1,1))).await.unwrap();assert!(first["document"].get("theme").is_none());}
        }
        let list=versions(&p,"map",None).await.unwrap();assert_eq!(list["items"].as_array().unwrap().len(),20);assert_eq!(list["items"][19]["revision"],6);
        assert!(versions(&p,"map",Some((1,25))).await.unwrap_err().contains("version_expired"));
        assert!(versions(&p,"map",Some((24,24))).await.unwrap_err().contains("stale_preview"));
        let source=versions(&p,"map",Some((6,25))).await.unwrap()["document"].clone();
        let mut req=json!({"operationId":"history","mapId":"map","sessionId":"session","localVersion":26,"expectedRevision":25,"kind":"history","sourceRevision":6,"snapshot":source});
        req["snapshot"]["title"]=json!("forged");let raw=req.to_string();assert!(commit(&p,&raw,&format!("{:x}",Sha256::digest(raw.as_bytes()))).await.unwrap_err().contains("stale_preview"));
        req["snapshot"]=first["document"].clone();req["sourceRevision"]=json!(1);let raw=req.to_string();assert!(commit(&p,&raw,&format!("{:x}",Sha256::digest(raw.as_bytes()))).await.unwrap_err().contains("version_expired"));
        req["snapshot"]=source.clone();req["sourceRevision"]=json!(6);
        let raw=req.to_string();let hash=format!("{:x}",Sha256::digest(raw.as_bytes()));let receipt=commit(&p,&raw,&hash).await.unwrap();assert_eq!(receipt["revision"],26);
        assert_eq!(versions(&p,"map",Some((26,26))).await.unwrap()["document"],source);
        assert_eq!(versions(&p,"map",Some((6,26))).await.unwrap()["document"],source);
        // An unrelated writer advances the head. Original receipt remains authoritative for retry.
        let next=json!({"operationId":"other","mapId":"map","sessionId":"other","localVersion":1,"expectedRevision":26,"kind":"save","snapshot":d});let next=next.to_string();commit(&p,&next,&format!("{:x}",Sha256::digest(next.as_bytes()))).await.unwrap();
        assert_eq!(commit(&p,&raw,&hash).await.unwrap(),receipt);
        req["operationId"]=json!("new-restore");let stale=req.to_string();assert!(commit(&p,&stale,&format!("{:x}",Sha256::digest(stale.as_bytes()))).await.unwrap_err().contains("conflict"));
        assert_eq!(versions(&p,"map",None).await.unwrap()["currentRevision"],27);
    });}
    #[test]fn transactional_receipts(){tauri::async_runtime::block_on(async{
        let p=SqlitePool::connect("sqlite::memory:").await.unwrap();sqlx::raw_sql("PRAGMA foreign_keys=ON; CREATE TABLE projects(id TEXT PRIMARY KEY);").execute(&p).await.unwrap();sqlx::raw_sql(include_str!("../migrations/0017_standalone_mindmaps.sql")).execute(&p).await.unwrap();
        let mut r=json!({"operationId":"op","mapId":"map","sessionId":"session","localVersion":0,"expectedRevision":0,"kind":"create","snapshot":document()});let raw=r.to_string();let hash=format!("{:x}",Sha256::digest(raw.as_bytes()));let receipt=commit(&p,&raw,&hash).await.unwrap();assert_eq!(commit(&p,&raw,&hash).await.unwrap(),receipt);
        r["snapshot"]["title"]=json!("different");let raw=r.to_string();assert!(commit(&p,&raw,&format!("{:x}",Sha256::digest(raw.as_bytes()))).await.is_err());r["operationId"]=json!("conflict");r["kind"]=json!("save");let raw=r.to_string();assert!(commit(&p,&raw,&format!("{:x}",Sha256::digest(raw.as_bytes()))).await.is_err());
        let count:i64=sqlx::query_scalar("SELECT count(*) FROM mindmap_documents").fetch_one(&p).await.unwrap();assert_eq!(count,1);
        r["operationId"]=json!("save");r["expectedRevision"]=json!(1);let raw=r.to_string();assert_eq!(commit(&p,&raw,&format!("{:x}",Sha256::digest(raw.as_bytes()))).await.unwrap()["revision"],2);
    });}
    #[test]fn saved_range_is_revision_bound_and_does_not_return_entire_large_documents(){tauri::async_runtime::block_on(async{
        let p=SqlitePool::connect("sqlite::memory:").await.unwrap();
        sqlx::raw_sql("PRAGMA foreign_keys=ON; CREATE TABLE projects(id TEXT PRIMARY KEY);").execute(&p).await.unwrap();
        sqlx::raw_sql(include_str!("../migrations/0017_standalone_mindmaps.sql")).execute(&p).await.unwrap();
        let mut d=document();
        let mut topics=vec![topic("root",Value::Null,"main",0)];
        for i in 1..130 { topics.push(topic(&format!("t{i}"),json!("root"),"topic",i)); }
        d["topics"]=json!(topics);
        let request=json!({"operationId":"op","mapId":"map","sessionId":"s","localVersion":0,"expectedRevision":0,"kind":"create","snapshot":d}).to_string();
        commit(&p,&request,&format!("{:x}",Sha256::digest(request.as_bytes()))).await.unwrap();
        let first=read_page(&p,"map",None,1,0,128).await.unwrap();
        assert_eq!(first["topics"].as_array().unwrap().len(),128); assert_eq!(first["nextOffset"],128);
        assert!(first["header"].get("topics").is_none());
        let summary=read_range(&p,"map",None,1,0,128,true).await.unwrap();
        assert_eq!(summary["topics"].as_array().unwrap().len(),0);assert_eq!(summary["summaryOnly"],true);assert!(summary["nextOffset"].is_null());
        let last=read_page(&p,"map",None,1,128,128).await.unwrap();assert_eq!(last["topics"].as_array().unwrap().len(),2);assert!(last["nextOffset"].is_null());
        assert!(read_page(&p,"map",None,2,0,128).await.unwrap_err().contains("version_conflict"));
        assert!(read_page(&p,"map",Some("unrelated"),1,0,128).await.unwrap_err().contains("not_visible"));
        sqlx::query("UPDATE mindmap_documents SET deleted_at='deleted' WHERE id='map'").execute(&p).await.unwrap();
        assert!(read_page(&p,"map",None,1,0,128).await.unwrap_err().contains("not_visible"));
    });}

    #[test]fn list_epoch_rejects_offset_pages_after_concurrent_changes(){tauri::async_runtime::block_on(async{
        let p=SqlitePool::connect("sqlite::memory:").await.unwrap();
        sqlx::raw_sql("CREATE TABLE projects(id TEXT PRIMARY KEY);").execute(&p).await.unwrap();
        for sql in [include_str!("../migrations/0017_standalone_mindmaps.sql"),include_str!("../migrations/0018_application_operations.sql"),include_str!("../migrations/0019_application_object_references.sql"),include_str!("../migrations/0020_application_operation_lifecycle.sql")] { sqlx::raw_sql(sql).execute(&p).await.unwrap(); }
        let request=json!({"operationId":"op","mapId":"map","sessionId":"s","localVersion":0,"expectedRevision":0,"kind":"create","snapshot":document()}).to_string();
        commit(&p,&request,&format!("{:x}",Sha256::digest(request.as_bytes()))).await.unwrap();
        let first=list_page(&p,None,"",false,0,false,None).await.unwrap();
        assert_eq!(first["version"],1);assert_eq!(first["items"].as_array().unwrap().len(),1);
        sqlx::query("UPDATE mindmap_documents SET title='changed' WHERE id='map'").execute(&p).await.unwrap();
        assert!(list_page(&p,None,"",false,1,false,Some(1)).await.unwrap_err().contains("version_conflict"));
        assert_eq!(list_page(&p,None,"",false,0,false,None).await.unwrap()["version"],2);
    });}

}
