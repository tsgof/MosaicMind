use serde_json::Value;
use std::collections::HashSet;
pub const LIMIT: usize = 8 * 1024 * 1024;
pub fn text<'a>(v: &'a Value, k: &str) -> Result<&'a str, String> { v[k].as_str().ok_or(format!("invalid_document: {k}")) }
pub fn identity(v: &str) -> Result<(), String> { crate::resource_files::valid_id(v) }
const KEYS: &str = "id type children points angle groupId data topic text texts position source target boundId connection marker shape fill strokeColor strokeWidth strokeStyle opacity width height url image emojis name rightNodeCount manualWidth branchColor branchWidth branchShape layout isCollapsed start end fontSize fontFamily bold italic underline underlined strike strikeThrough code font-size color backgroundColor align textAlign textDecoration fontWeight fontStyle lineHeight autoSize rotate nameText contentText radius rows columns cells rowId columnId row column colspan rowspan rowSpan colSpan direction header size textHeight offset cornerRadius activeIndex hasArrow textsHeight orientation isHorizontal isVertical startPoint endPoint ratio zIndex";
pub fn resource_ids(v: &Value) -> Vec<String> {
 fn walk(v: &Value, out: &mut HashSet<String>) { match v {
  Value::Array(a) => for x in a {walk(x,out)}, Value::Object(o) => for (k,x) in o {
   if k=="url" { if let Some(s)=x.as_str().and_then(|s|s.strip_prefix("mosaicmind-resource://")){out.insert(s.into());} } else {walk(x,out)}
  }, _=>{}
 }} let mut out=HashSet::new();walk(&v["elements"],&mut out);out.into_iter().collect()
}
pub fn validate(v: &Value) -> Result<(),String> {
 let o=v.as_object().ok_or("invalid_document")?;
 if o.len()!=9 || v["format"]!="mosaicmind-whiteboard" || v["formatVersion"]!=1 || v["engine"]!="drawnix-0.4.0-0/plait-0.89.2" {return Err("invalid_document: format/version".into())}
 identity(text(v,"id")?)?; if !v["projectId"].is_null(){identity(text(v,"projectId")?)?;}
 let title=text(v,"title")?;if title.trim().is_empty() || title.encode_utf16().count()>200{return Err("invalid_document: title".into())}
 if serde_json::to_vec(v).map_err(|e|e.to_string())?.len()>LIMIT{return Err("budget_exceeded".into())}
 if v["theme"].as_object().is_none_or(|o|o.len()!=1) || !["default","colorful","soft","retro","dark","starry"].contains(&text(&v["theme"],"themeColorMode")?){return Err("invalid_document: theme".into())}
 let view=&v["viewport"];if view.as_object().is_none_or(|o|o.keys().any(|k|k!="zoom"&&k!="origination")) || !view["zoom"].as_f64().is_some_and(|z|(0.05..=10.).contains(&z)){return Err("invalid_document: viewport".into())}
 if let Some(p)=view.get("origination"){if p.as_array().is_none_or(|a|a.len()!=2||a.iter().any(|n|!n.as_f64().is_some_and(|n|n.is_finite()&&n.abs()<=10000000.))){return Err("invalid_document: viewport point".into())}}
 struct Budget {ids:HashSet<String>,values:usize,points:usize,images:usize}
 fn walk(v:&Value,depth:usize,key:&str,b:&mut Budget)->Result<(),String>{
  b.values+=1;if depth>64 || b.values>500000{return Err("budget_exceeded: depth/values".into())}
  match v {
   Value::Number(n)=>if !n.as_f64().is_some_and(|n|n.is_finite()&&n.abs()<=10000000.){return Err("invalid_document: number".into())},
   Value::String(s)=>{
    if s.encode_utf16().count()>65536{return Err("budget_exceeded: text".into())}
    if key=="url"{identity(s.strip_prefix("mosaicmind-resource://").ok_or("resource_denied")?)?;b.images+=1;if b.images>16{return Err("budget_exceeded: images".into())}}
    if ["color","fill","strokeColor","backgroundColor","branchColor"].contains(&key) && !(s.starts_with('#')&&s.len()<=9&&s[1..].bytes().all(|c|c.is_ascii_hexdigit()) || ["transparent","none","white","black"].contains(&s.as_str()) || (s.starts_with("rgb(")||s.starts_with("rgba("))&&s.ends_with(')')&&s.bytes().all(|c|b"rgba0123456789.,% ()".contains(&c))){return Err("invalid_document: color".into())}
   },
   Value::Array(a)=>{if key=="points" {b.points+=a.len();if b.points>100000{return Err("budget_exceeded: points".into())}}for x in a {walk(x,depth+1,"",b)?;}},
   Value::Object(o)=>{
    if let Some(id)=o.get("id") {let id=id.as_str().ok_or("invalid_document: id")?;if id.is_empty()||id.len()>128||!id.bytes().all(|c|c.is_ascii_alphanumeric()||c==b'-'||c==b'_')||!b.ids.insert(id.into())||b.ids.len()>5000{return Err("invalid_document: duplicate id".into())}
     if let Some(t)=o.get("type"){if !["mind","mindmap","mind_child","geometry","arrow-line","vector-line","image","freehand","group","table","swimlane"].contains(&t.as_str().unwrap_or("")){return Err("invalid_document: type".into())}}
    }
    for (k,x) in o {if !KEYS.split(' ').any(|s|s==k){return Err(format!("invalid_document: field {k}"))}walk(x,depth+1,k,b)?;}
   }, _=>{}
  } Ok(())
 }
 let a=v["elements"].as_array().ok_or("invalid_document: elements")?;if a.len()>5000{return Err("budget_exceeded".into())}
 let mut b=Budget{ids:HashSet::new(),values:0,points:0,images:0};for e in a {if e.get("id").is_none(){return Err("invalid_document: element id".into())}walk(e,0,"",&mut b)?;}
 fn rich(v:&Value)->bool { v["text"].is_string() || v["children"].as_array().is_some_and(|a|!a.is_empty()&&a.iter().all(rich)) }
 fn kinds(a:&[Value],child:bool)->Result<(),String>{for e in a {
  let t=text(e,"type")?;if (child&&t!="mind_child")||(!child&&t=="mind_child"){return Err("invalid_document: hierarchy".into())}
  if !t.starts_with("mind")&&e.get("children").is_some(){return Err("invalid_document: children".into())}
  if t=="group"{continue}
  if t.starts_with("mind"){
   if e.get("layout").is_some()&&!["right","left","standard","upward","downward","right-bottom-indented","right-top-indented","left-top-indented","left-bottom-indented"].contains(&e["layout"].as_str().unwrap_or("")){return Err("invalid_document: layout".into())}
   if e.get("shape").is_some()&&!["round-rectangle","underline"].contains(&e["shape"].as_str().unwrap_or("")){return Err("invalid_document: mind shape".into())}
   if !rich(&e["data"]["topic"]){return Err("invalid_document: topic".into())}
   kinds(e["children"].as_array().ok_or("invalid_document: children")?,true)?;if child{continue}
  }
  let points=e["points"].as_array().ok_or("invalid_document: points")?;
  if points.len()<if t.starts_with("mind"){1}else{2} || points.iter().any(|p|p.as_array().is_none_or(|p|p.len()!=2||p.iter().any(|n|!n.is_number()))) || (["geometry","image","table","swimlane"].contains(&t)&&points.len()!=2){return Err("invalid_document: points".into())}
  if t=="geometry" && !"rectangle ellipse diamond roundRectangle parallelogram text triangle leftArrow trapezoid rightArrow cross star pentagon hexagon octagon pentagonArrow processArrow twoWayArrow comment roundComment cloud process decision data connector terminal manualInput preparation manualLoop merge delay storedData or summingJunction predefinedProcess offPage document multiDocument database hardDisk internalStorage noteCurlyRight noteCurlyLeft noteSquare display actor useCase container note simpleClass activityClass branchMerge port package combinedFragment class interface object component componentBox template activation deletion assembly providedInterface requiredInterface".split(' ').any(|s|Some(s)==e["shape"].as_str()){return Err("invalid_document: shape".into())}
  if t=="vector-line"&&!["straight","curve"].contains(&e["shape"].as_str().unwrap_or("")){return Err("invalid_document: vector".into())}
  if t=="image"&&!e["url"].is_string(){return Err("invalid_document: image".into())}
  if t=="freehand"&&!["feltTipPen","nibPen","artisticBrush","markerHighlight"].contains(&e["shape"].as_str().unwrap_or("")){return Err("invalid_document: pen".into())}
  if e.get("text").is_some()&&!rich(&e["text"]){return Err("invalid_document: text".into())}
  if t=="table"&&["rows","columns","cells"].iter().any(|k|!e[k].is_array()){return Err("invalid_document: table".into())}
  if t=="arrow-line"{
   if !["straight","curve","elbow"].contains(&e["shape"].as_str().unwrap_or(""))||!e["texts"].is_array(){return Err("invalid_document: arrow".into())}
   for k in ["source","target"]{let end=&e[k];
    if !end.is_object()||!["none","arrow","open-triangle","solid-triangle","sharp-arrow","one-side-up","one-side-down","hollow-triangle","single-slash"].contains(&end["marker"].as_str().unwrap_or("")){return Err("invalid_document: endpoint".into())}
    if end.get("boundId").is_some()&&(!end["boundId"].is_string()||end["connection"].as_array().is_none_or(|a|a.len()!=2||a.iter().any(|n|!n.as_f64().is_some_and(|v|(0.0..=1.0).contains(&v))))){return Err("invalid_document: connection".into())}
   }
  }
 }Ok(())}kinds(a,false)?;
 let bound:HashSet<&str>=a.iter().filter(|e|["geometry","image","table","swimlane"].contains(&e["type"].as_str().unwrap_or(""))).filter_map(|e|e["id"].as_str()).collect();
 fn endpoints(v:&Value,ids:&HashSet<&str>)->Result<(),String>{if let Some(a)=v.as_array(){for e in a {for k in ["source","target"]{if let Some(id)=e[k]["boundId"].as_str(){if !ids.contains(id){return Err("invalid_document: unsupported bound endpoint".into())}}}endpoints(&e["children"],ids)?;}}Ok(())}endpoints(&v["elements"],&bound)?;Ok(())
}
