use serde_json::{json,Value};
use sha2::{Digest,Sha256};
use sqlx::{Row,SqlitePool};
use crate::whiteboard_format::{validate,text,identity,LIMIT};
fn err(e:impl std::fmt::Display)->String{e.to_string()}
pub(crate) async fn lookup(p:&SqlitePool,id:&str,hash:&str)->Result<Option<Value>,String>{
 let r=sqlx::query("SELECT request_hash,receipt_json FROM whiteboard_operations WHERE operation_id=?").bind(id).fetch_optional(p).await.map_err(err)?;
 r.map(|r|{if r.get::<String,_>("request_hash")!=hash{return Err("operation_reused".into())}serde_json::from_str(&r.get::<String,_>("receipt_json")).map_err(err)}).transpose()
}
#[tauri::command]
pub async fn whiteboard_receipt(app:tauri::AppHandle,window:tauri::WebviewWindow,operation_id:String,request_hash:String)->Result<Option<Value>,String>{lookup(&crate::mindmap::pool(&app,&window).await?,&operation_id,&request_hash).await}
pub(crate) async fn commit(p:&SqlitePool,raw:&str,hash:&str)->Result<Value,String>{
 if raw.len()>LIMIT+4096 || format!("{:x}",Sha256::digest(raw.as_bytes()))!=hash{return Err("invalid_request_hash".into())}
 let r:Value=serde_json::from_str(raw).map_err(err)?;
 if r.as_object().is_none_or(|o|o.len()!=7 && !(o.len()==8 && o.contains_key("sourceDocumentId"))){return Err("invalid_arguments".into())}
 let op=text(&r,"operationId")?;identity(op)?;let id=text(&r,"documentId")?;identity(id)?;identity(text(&r,"sessionId")?)?;
 let expected=r["expectedRevision"].as_u64().ok_or("invalid_revision")?;let version=r["localVersion"].as_u64().ok_or("invalid_version")?;
 if expected>=9007199254740991 || version>9007199254740991{return Err("invalid_revision".into())}
 let kind=text(&r,"kind")?;if !["create","copy","save","trash","restore"].contains(&kind){return Err("invalid_kind".into())}
 let d=&r["snapshot"];validate(d)?;if d["id"]!=id{return Err("invalid_identity".into())}
 let mut tx=p.begin_with("BEGIN IMMEDIATE").await.map_err(err)?;
 if let Some(row)=sqlx::query("SELECT request_hash,receipt_json FROM whiteboard_operations WHERE operation_id=?").bind(op).fetch_optional(&mut *tx).await.map_err(err)?{
  if row.get::<String,_>("request_hash")!=hash{return Err("operation_reused".into())}return serde_json::from_str(&row.get::<String,_>("receipt_json")).map_err(err)
 }
 let old=sqlx::query("SELECT revision,deleted_at,project_id FROM whiteboard_documents WHERE id=?").bind(id).fetch_optional(&mut *tx).await.map_err(err)?;
 if kind=="create" || kind=="copy" {if expected!=0||old.is_some(){return Err("conflict".into())}}
 else {let row=old.as_ref().ok_or("not_found")?;
  if row.get::<i64,_>("revision")!=expected as i64 || row.get::<Option<String>,_>("project_id").as_deref()!=d["projectId"].as_str(){return Err("conflict".into())}
  if row.get::<Option<String>,_>("deleted_at").is_some()!=(kind=="restore"){return Err("read_only".into())}
 }
 if let Some(project)=d["projectId"].as_str(){if !sqlx::query_scalar::<_,bool>("SELECT EXISTS(SELECT 1 FROM projects WHERE id=? AND deleted_at IS NULL)").bind(project).fetch_one(&mut *tx).await.map_err(err)?{return Err("project_unavailable".into())}}
 if kind=="copy" {
  let source=text(&r,"sourceDocumentId")?;identity(source)?;
  let source_project:Option<Option<String>>=sqlx::query_scalar("SELECT project_id FROM whiteboard_documents WHERE id=?").bind(source).fetch_optional(&mut *tx).await.map_err(err)?;
  if source_project.as_ref().map(|s|s.as_deref())!=Some(d["projectId"].as_str()){return Err("resource_denied".into())}
 }
 for resource in crate::whiteboard_format::resource_ids(d){
  if !sqlx::query_scalar::<_,bool>("SELECT EXISTS(SELECT 1 FROM whiteboard_resources b JOIN asset_records a ON a.id=b.asset_id WHERE b.document_id=? AND b.id=? AND a.deleted_at IS NULL)").bind(if kind=="copy" {text(&r,"sourceDocumentId")?} else {id}).bind(resource).fetch_one(&mut *tx).await.map_err(err)?{return Err("resource_denied".into())}
 }
 let now:String=sqlx::query_scalar("SELECT strftime('%Y-%m-%dT%H:%M:%fZ','now')").fetch_one(&mut *tx).await.map_err(err)?;
 let revision=expected+1;let deleted=if kind=="trash"{Some(now.clone())}else{None};let snapshot=serde_json::to_string(d).map_err(err)?;
 if kind=="create" || kind=="copy"{sqlx::query("INSERT INTO whiteboard_documents(id,project_id,title,revision,snapshot_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?)").bind(id).bind(d["projectId"].as_str()).bind(text(d,"title")?).bind(revision as i64).bind(&snapshot).bind(&now).bind(&now).execute(&mut *tx).await.map_err(err)?;}
 else{sqlx::query("UPDATE whiteboard_documents SET title=?,revision=?,snapshot_json=?,updated_at=?,deleted_at=? WHERE id=? AND revision=?").bind(text(d,"title")?).bind(revision as i64).bind(&snapshot).bind(&now).bind(&deleted).bind(id).bind(expected as i64).execute(&mut *tx).await.map_err(err)?;}
 if kind=="copy"{sqlx::query("INSERT INTO whiteboard_resources SELECT id,?,asset_id,name,sha256,size,mime,kind,storage_id FROM whiteboard_resources WHERE document_id=?").bind(id).bind(text(&r,"sourceDocumentId")?).execute(&mut *tx).await.map_err(err)?;}
 sqlx::query("INSERT INTO whiteboard_versions(document_id,revision,snapshot_json,created_at) VALUES(?,?,?,?)").bind(id).bind(revision as i64).bind(snapshot).bind(now).execute(&mut *tx).await.map_err(err)?;
 let receipt=json!({"operationId":op,"requestHash":hash,"documentId":id,"sessionId":r["sessionId"],"localVersion":version,"revision":revision,"deletedAt":deleted});
 sqlx::query("INSERT INTO whiteboard_operations VALUES(?,?,?,?)").bind(op).bind(id).bind(hash).bind(receipt.to_string()).execute(&mut *tx).await.map_err(err)?;
 tx.commit().await.map_err(err)?;Ok(receipt)
}
#[tauri::command]
pub async fn whiteboard_commit(app:tauri::AppHandle,window:tauri::WebviewWindow,request:String,request_hash:String)->Result<Value,String>{commit(&crate::mindmap::pool(&app,&window).await?,&request,&request_hash).await}
#[tauri::command]
pub async fn whiteboard_load(app:tauri::AppHandle,window:tauri::WebviewWindow,id:String)->Result<Option<Value>,String>{
 let p=crate::mindmap::pool(&app,&window).await?;let r=sqlx::query("SELECT snapshot_json,revision,deleted_at FROM whiteboard_documents WHERE id=?").bind(id).fetch_optional(&p).await.map_err(err)?;
 r.map(|r|Ok(json!({"document":serde_json::from_str::<Value>(&r.get::<String,_>("snapshot_json")).map_err(err)?,"revision":r.get::<i64,_>("revision"),"deletedAt":r.get::<Option<String>,_>("deleted_at")}))).transpose()
}
#[tauri::command]
pub async fn whiteboard_list(app:tauri::AppHandle,window:tauri::WebviewWindow,project_id:Option<String>,trash:bool,offset:i64)->Result<Value,String>{
 if offset<0||offset>100000{return Err("invalid_offset".into())}let p=crate::mindmap::pool(&app,&window).await?;
 let rows=sqlx::query("SELECT id,title,project_id,revision,deleted_at,updated_at FROM whiteboard_documents WHERE project_id IS ? AND (deleted_at IS NOT NULL)=? ORDER BY updated_at DESC,id LIMIT 41 OFFSET ?").bind(project_id).bind(trash).bind(offset).fetch_all(&p).await.map_err(err)?;
 Ok(json!({"more":rows.len()>40,"items":rows.iter().take(40).map(|r|json!({"id":r.get::<String,_>("id"),"title":r.get::<String,_>("title"),"projectId":r.get::<Option<String>,_>("project_id"),"revision":r.get::<i64,_>("revision"),"deletedAt":r.get::<Option<String>,_>("deleted_at"),"updatedAt":r.get::<String,_>("updated_at")})).collect::<Vec<_>>()}))
}
#[tauri::command]
pub async fn whiteboard_checkpoint(app:tauri::AppHandle,window:tauri::WebviewWindow,record:Value,effect_task:Option<Value>)->Result<(),String>{checkpoint_with_task(&crate::mindmap::pool(&app,&window).await?,&record,effect_task.as_ref()).await}
pub(crate) async fn checkpoint_with_task(p:&SqlitePool,r:&Value,effect_task:Option<&Value>)->Result<(),String>{
 identity(text(r,"sessionId")?)?;validate(&r["record"]["document"])?;validate(&r["baseline"])?;
 if r["record"]["document"]["id"]!=r["baseline"]["id"]||!r["generation"].is_u64(){return Err("invalid_checkpoint".into())}
 if r["record"]["document"]["projectId"]!=r["baseline"]["projectId"] || r["localVersion"].as_u64().is_none_or(|n|n>9007199254740991) || r["savedVersion"].as_u64().is_none_or(|n|Some(n)>r["localVersion"].as_u64()) || r["record"]["revision"].as_u64().is_none_or(|n|n>9007199254740991) || !r["recoveryHold"].is_boolean(){return Err("invalid_checkpoint".into())}
 if !r["pending"].is_null(){
  let intent=&r["pending"];let raw=text(intent,"request")?;
  let request:Value=serde_json::from_str(raw).map_err(err)?;
  if request!=intent["value"] || format!("{:x}",Sha256::digest(raw.as_bytes()))!=text(intent,"requestHash")? || request["documentId"]!=r["record"]["document"]["id"] || request["sessionId"]!=r["sessionId"] || request["expectedRevision"]!=r["record"]["revision"] || request["localVersion"].as_u64().is_none_or(|n|Some(n)>r["localVersion"].as_u64()){return Err("invalid_checkpoint_intent".into())}
  validate(&request["snapshot"])?;
 }
 let raw=r.to_string();if raw.len()>32*1024*1024{return Err("checkpoint_budget".into())}
 let mut tx=p.begin_with("BEGIN IMMEDIATE").await.map_err(err)?;
 let (count,bytes):(i64,i64)=sqlx::query_as("SELECT count(*),coalesce(sum(length(record_json)),0) FROM whiteboard_checkpoints WHERE session_id!=?").bind(text(r,"sessionId")?).fetch_one(&mut *tx).await.map_err(err)?;
 if count>=64||bytes+raw.len() as i64>256*1024*1024{return Err("checkpoint_budget".into())}
 let changed=sqlx::query("INSERT INTO whiteboard_checkpoints VALUES(?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(session_id) DO UPDATE SET generation=excluded.generation,record_json=excluded.record_json,updated_at=excluded.updated_at WHERE excluded.generation>whiteboard_checkpoints.generation").bind(text(r,"sessionId")?).bind(r["generation"].as_i64()).bind(raw).execute(&mut *tx).await.map_err(err)?.rows_affected();
 if effect_task.is_some()&&changed!=1{return Err("stale_checkpoint".into())}
 if let Some(task)=effect_task {if task["documentId"]!=r["record"]["document"]["id"] || task["result"]["state"]!="applied" || task["result"]["data"]["snapshot"]["sessionId"]!=r["sessionId"] || task["result"]["data"]["snapshot"]["localVersion"]!=r["localVersion"] {return Err("invalid_effect_receipt".into())}put_task(&mut tx,text(task,"operationId")?,task).await?;}
 tx.commit().await.map_err(err)?;Ok(())
}
#[tauri::command]
pub async fn whiteboard_checkpoints(app:tauri::AppHandle,window:tauri::WebviewWindow)->Result<Vec<Value>,String>{let p=crate::mindmap::pool(&app,&window).await?;let rows:Vec<String>=sqlx::query_scalar("SELECT record_json FROM whiteboard_checkpoints ORDER BY updated_at").fetch_all(&p).await.map_err(err)?;rows.iter().map(|r|serde_json::from_str(r).map_err(err)).collect()}
#[tauri::command]
pub async fn whiteboard_clear_checkpoint(app:tauri::AppHandle,window:tauri::WebviewWindow,session_id:String,generation:i64)->Result<(),String>{let p=crate::mindmap::pool(&app,&window).await?;sqlx::query("DELETE FROM whiteboard_checkpoints WHERE session_id=? AND generation<=?").bind(session_id).bind(generation).execute(&p).await.map_err(err)?;Ok(())}
#[tauri::command]
pub async fn whiteboard_task(app:tauri::AppHandle,window:tauri::WebviewWindow,id:String,value:Option<Value>)->Result<Option<Value>,String>{
 identity(&id)?;let p=crate::mindmap::pool(&app,&window).await?;let mut tx=p.begin_with("BEGIN IMMEDIATE").await.map_err(err)?;
 let prior:Option<String>=sqlx::query_scalar("SELECT record_json FROM whiteboard_tasks WHERE operation_id=?").bind(&id).fetch_optional(&mut *tx).await.map_err(err)?;
 if let Some(v)=value{put_task(&mut tx,&id,&v).await?;tx.commit().await.map_err(err)?;return Ok(Some(v))}
 tx.commit().await.map_err(err)?;prior.map(|r|serde_json::from_str(&r).map_err(err)).transpose()
}

async fn put_task(tx:&mut sqlx::Transaction<'_ ,sqlx::Sqlite>,id:&str,v:&Value)->Result<(),String>{
 identity(id)?;let prior:Option<String>=sqlx::query_scalar("SELECT record_json FROM whiteboard_tasks WHERE operation_id=?").bind(id).fetch_optional(&mut **tx).await.map_err(err)?;
 if v["operationId"]!=id||v.to_string().len()>256*1024||v["result"]["operationId"]!=id||v["result"]["version"]!=1||!v["principal"].is_string()||!v["request"].is_string(){return Err("invalid_task".into())}if let Some(old)=&prior{let old:Value=serde_json::from_str(old).map_err(err)?;for k in ["operationId","principal","projectId","documentId","request"]{if old[k]!=v[k]{return Err("operation_reused".into())}}
  if ["committed","applied","completed","cancelled","failed"].contains(&old["result"]["state"].as_str().unwrap_or("")) && old!=*v{return Err("task_finished".into())}
 }
 let(count,bytes):(i64,i64)=sqlx::query_as("SELECT count(*),coalesce(sum(length(record_json)),0) FROM whiteboard_tasks WHERE operation_id!=?").bind(id).fetch_one(&mut **tx).await.map_err(err)?;if count>=10000||bytes+v.to_string().len() as i64>32*1024*1024{return Err("task_capacity".into())}
 sqlx::query("INSERT INTO whiteboard_tasks VALUES(?,?) ON CONFLICT(operation_id) DO UPDATE SET record_json=excluded.record_json").bind(id).bind(v.to_string()).execute(&mut **tx).await.map_err(err)?;Ok(())
}
