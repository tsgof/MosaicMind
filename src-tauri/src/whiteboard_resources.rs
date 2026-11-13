use serde_json::Value;
use sqlx::{Row,SqlitePool};
use crate::whiteboard_format::{identity,text};
fn err(e:impl std::fmt::Display)->String{e.to_string()}
#[tauri::command]
pub async fn whiteboard_attach(app:tauri::AppHandle,window:tauri::WebviewWindow,document_id:String,file:Value)->Result<(),String>{
 identity(&document_id)?;let id=text(&file,"storageId")?;identity(id)?;
 // The bytes must have been prepared through the host's selected-resource grant.
 let prepared=crate::resource_files::inspect_prepared_resource(app.clone(),window.clone(),id.into(),text(&file,"name")?.into()).await?.ok_or("resource_denied")?;
 if prepared!=file||file["kind"]!="image"||!file["dimensions"].is_object(){return Err("resource_denied".into())}
 let p=crate::mindmap::pool(&app,&window).await?;attach(&p,&document_id,&file).await
}
pub(crate) async fn attach(p:&SqlitePool,document:&str,file:&Value)->Result<(),String>{
 let id=text(file,"storageId")?;let mut tx=p.begin_with("BEGIN IMMEDIATE").await.map_err(err)?;
 let owner=sqlx::query("SELECT project_id FROM whiteboard_documents WHERE id=? AND deleted_at IS NULL").bind(document).fetch_optional(&mut *tx).await.map_err(err)?.ok_or("not_found")?;
 if let Some(old)=sqlx::query("SELECT sha256,name,storage_id FROM whiteboard_resources WHERE id=? AND document_id=?").bind(id).bind(document).fetch_optional(&mut *tx).await.map_err(err)?{
  if old.get::<String,_>("sha256")!=text(file,"sha256")?||old.get::<String,_>("name")!=text(file,"name")?||old.get::<Option<String>,_>("storage_id").as_deref()!=Some(id){return Err("resource_reused".into())}return Ok(())
 }
 let (count,bytes):(i64,i64)=sqlx::query_as("SELECT count(*),coalesce(sum(size),0) FROM whiteboard_resources WHERE document_id=?").bind(document).fetch_one(&mut *tx).await.map_err(err)?;
 let size=file["size"].as_i64().filter(|n|*n>0&&*n<=8*1024*1024).ok_or("resource_budget")?;
 if count>=16||bytes+size>32*1024*1024{return Err("resource_budget".into())}
 sqlx::query("INSERT INTO asset_records(id,original_file_name,source,sha256,mime_type,kind,size_bytes,project_id) VALUES(?,?,?,?,?,'image',?,?) ON CONFLICT(sha256) DO NOTHING").bind(id).bind(text(file,"name")?).bind(text(file,"source")?).bind(text(file,"sha256")?).bind(text(file,"mime")?).bind(size).bind(owner.get::<Option<String>,_>("project_id")).execute(&mut *tx).await.map_err(err)?;
 let asset:String=sqlx::query_scalar("SELECT id FROM asset_records WHERE sha256=? AND deleted_at IS NULL").bind(text(file,"sha256")?).fetch_optional(&mut *tx).await.map_err(err)?.ok_or("resource_unavailable")?;
 sqlx::query("INSERT INTO whiteboard_resources VALUES(?,?,?,?,?,?,?,'image',?)").bind(id).bind(document).bind(asset).bind(text(file,"name")?).bind(text(file,"sha256")?).bind(size).bind(text(file,"mime")?).bind(id).execute(&mut *tx).await.map_err(err)?;
 tx.commit().await.map_err(err)?;Ok(())
}
