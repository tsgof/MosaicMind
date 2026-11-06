// Audit-only candidate: copied locked SQL plugin, separate native crate and Vite output.
// No installed app, registry setting, production source or migration is rewritten.
// Build this copied crate with --release --features tauri/custom-protocol;
// plain cargo --release still embeds devUrl and is not a desktop acceptance build.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const project = process.cwd();
const [round] = process.argv.slice(2);
const audit = path.join(project, 'docs', 'audit');
if (!round || path.dirname(path.resolve(round)) !== audit || !/^D02-[a-zA-Z0-9-]+$/.test(path.basename(round))) throw Error('D02 evidence root required');
const root = fs.realpathSync(round);
if (root !== path.resolve(round)) throw Error('D02 real path mismatch');
for (let cursor = root; cursor.length >= project.length; cursor = path.dirname(cursor)) {
  if (fs.lstatSync(cursor).isSymbolicLink()) throw Error('D02 reparse path forbidden');
}
const put = (name, value) => fs.writeFileSync(path.join(root, name), value, { flag: 'wx' });
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const candidate = path.join(root, 'candidate');
fs.mkdirSync(candidate);
const native = path.join(candidate, 'src-tauri');
fs.mkdirSync(native);
for (const item of ['src', 'migrations', 'capabilities', 'icons', 'Cargo.toml', 'Cargo.lock', 'build.rs']) {
  fs.cpSync(path.join(project, 'src-tauri', item), path.join(native, item), { recursive: true });
}
const metadata = JSON.parse(execFileSync('cargo', ['metadata', '--manifest-path', 'src-tauri/Cargo.toml', '--format-version', '1', '--locked'], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }));
const locked = metadata.packages.find(p => p.name === 'tauri-plugin-sql');
if (locked?.version !== '2.5.0') throw Error('Review instrumentation for changed SQL plugin');
const plugin = path.join(root, 'sql-plugin');
fs.cpSync(path.dirname(locked.manifest_path), plugin, { recursive: true });
const appId = 'com.mosaicmind.releasesmoke.d02.run' + path.basename(root).replace(/\D/g, '') + crypto.randomBytes(3).toString('hex');
const storage = path.join(root, 'storage');
const webview = path.join(root, 'webview');
const temp = path.join(root, 'temp');
for (const dir of [storage, webview, temp, path.join(root, 'logs'), path.join(root, 'cache'), path.join(root, 'bin')]) fs.mkdirSync(dir);
const config = JSON.parse(fs.readFileSync('src-tauri/tauri.conf.json', 'utf8'));
config.identifier = appId;
config.productName = 'MosaicMind D02 Isolation';
config.app.appDirectoriesOverride = { config: storage, data: storage, localData: webview, cache: path.join(root, 'cache'), log: path.join(root, 'logs') };
config.app.windows[0].dataDirectory = webview;
config.build.frontendDist = '../dist';
delete config.build.beforeBuildCommand;
fs.writeFileSync(path.join(native, 'tauri.conf.json'), JSON.stringify(config, null, 2));
fs.appendFileSync(path.join(native, 'Cargo.toml'), '\n[patch.crates-io]\ntauri-plugin-sql = { path = ' + JSON.stringify(plugin.replaceAll('\\', '/')) + ' }\n');

// Record the real connect/migrate futures, never a second probe connection.
const helper = `
fn d02_record(stage: &str, state: &str, started: std::time::Instant, error: Option<&crate::Error>) {
    use std::io::Write;
    let Some(file) = std::env::var_os("MOSAICMIND_D02_LOG") else { return; };
    let mut chain = Vec::new();
    if let Some(error) = error {
        chain.push(error.to_string());
        let mut source = std::error::Error::source(error);
        while let Some(e) = source { chain.push(e.to_string()); source = e.source(); }
    }
    let code = match error {
        Some(crate::Error::Sql(sqlx::Error::Database(e))) => e.code().map(|s|s.to_string()),
        Some(crate::Error::Migration(_)) => Some("MIGRATION_FAILED".into()),
        Some(_) => Some("SQL_PRELOAD_FAILED".into()), None => None,
    };
    let record = serde_json::json!({"pid":std::process::id(),"stage":stage,"state":state,"elapsedMs":started.elapsed().as_secs_f64()*1000.0,"code":code,"chain":chain,"debug":error.map(|e|format!("{e:?}"))});
    let mut log = std::fs::OpenOptions::new().create(true).append(true).open(file).expect("D02 diagnostic log");
    writeln!(log,"{record}").expect("D02 diagnostic write");
}
`;
const wrapperFile = path.join(plugin, 'src', 'wrapper.rs');
let wrapper = fs.readFileSync(wrapperFile, 'utf8');
const connectStart = "        match conn_url\n            .split_once(':')";
if (!wrapper.includes(connectStart)) throw Error('SQL connect source drift');
wrapper = wrapper.replace(connectStart, '        let started = std::time::Instant::now();\n        d02_record("database-open", "start", started, None);\n        let result = async {\n' + connectStart);
const migrateStart = '    pub(crate) async fn migrate(';
const endConnect = '\n    }\n\n' + migrateStart;
if (!wrapper.includes(endConnect)) throw Error('SQL connect boundary drift');
wrapper = wrapper.replace(endConnect, '\n        }.await;\n        d02_record("database-open", if result.is_ok(){"ok"}else{"error"}, started, result.as_ref().err());\n        result\n    }\n\n' + migrateStart);
const matchMigration = '        match self {\n            #[cfg(feature = "sqlite")]\n            DbPool::Sqlite(pool) => _migrator.run(pool).await?,';
if (!wrapper.includes(matchMigration)) throw Error('SQL migrate source drift');
wrapper = wrapper.replace(matchMigration, '        let started = std::time::Instant::now();\n        d02_record("migration", "start", started, None);\n        let result = async {\n' + matchMigration);
const migrationEnd = wrapper.indexOf('\n    }', wrapper.indexOf(migrateStart));
wrapper = wrapper.slice(0, migrationEnd) + '\n        }.await;\n        d02_record("migration", if result.is_ok(){"ok"}else{"error"}, started, result.as_ref().err());\n        result' + wrapper.slice(migrationEnd);
fs.writeFileSync(wrapperFile, wrapper + helper);

// Runs before SQL setup: fail closed on any actual Tauri path escaping the round.
const libFile = path.join(native, 'src', 'lib.rs');
let lib = fs.readFileSync(libFile, 'utf8');
lib = lib.replace('    tauri::Builder::default()', `    tauri::Builder::default()
        .plugin(tauri::plugin::Builder::<tauri::Wry>::new("d02-boundary")
            .setup(|app, _| {
                use tauri::Manager;
                use std::io::Write;
                let root = std::path::PathBuf::from(${JSON.stringify(root.replaceAll('\\', '/'))}).canonicalize()?;
                let paths = [app.path().app_config_dir()?, app.path().app_data_dir()?, app.path().app_local_data_dir()?, app.path().app_cache_dir()?, app.path().app_log_dir()?, app.path().temp_dir()?, std::env::current_exe()?];
                for p in &paths { if !p.canonicalize()?.starts_with(&root) { return Err(format!("D02 path escapes isolation: {}",p.display()).into()); } }
                if app.config().identifier != ${JSON.stringify(appId)} { return Err("D02 appId mismatch".into()); }
                for name in ["TEMP", "TMP", "WEBVIEW2_USER_DATA_FOLDER"] { if !std::path::PathBuf::from(std::env::var(name)?).canonicalize()?.starts_with(&root) { return Err(format!("D02 environment escapes: {name}").into()); } }
                use sha2::Digest;
                let mut executable = std::fs::File::open(std::env::current_exe()?)?;
                let mut digest = sha2::Sha256::new();
                std::io::copy(&mut executable, &mut digest)?;
                let sha256 = format!("{:x}", digest.finalize());
                let mut created = windows::Win32::Foundation::FILETIME::default();
                let mut exited = windows::Win32::Foundation::FILETIME::default();
                let mut kernel = windows::Win32::Foundation::FILETIME::default();
                let mut user = windows::Win32::Foundation::FILETIME::default();
                unsafe { windows::Win32::System::Threading::GetProcessTimes(windows::Win32::System::Threading::GetCurrentProcess(), &mut created, &mut exited, &mut kernel, &mut user)?; }
                let started_filetime = ((created.dwHighDateTime as u64) << 32) | created.dwLowDateTime as u64;
                let record = serde_json::json!({"stage":"native-readiness","state":"ok","pid":std::process::id(),"startedFiletime":started_filetime.to_string(),"sha256":sha256,"appId":app.config().identifier,"paths":paths,"database":paths[0].join("mosaicmind.db"),"temp":std::env::var("TEMP").ok(),"tmp":std::env::var("TMP").ok(),"webview":app.config().app.windows[0].data_directory,"exe":std::env::current_exe()?});
                let mut log=std::fs::OpenOptions::new().create(true).append(true).open(std::env::var("MOSAICMIND_D02_LOG")?)?;
                writeln!(log,"{record}")?;
                Ok(())
            }).build())`);
fs.writeFileSync(libFile, lib);

// Build-time instrumentation only; source semantics/SQL/migrations remain unchanged.
const vite = `import base from ${JSON.stringify(pathToFileURL(path.join(project, 'vite.config.ts')).href)};
export default {...base, plugins:[...base.plugins, {name:'d02-stages',enforce:'pre',transform(code,id){
if(id.replaceAll('\\\\','/').endsWith('/@tauri-apps/api/event.js')) {
if(!code.includes('async function listen(event, handler, options)')) throw Error('D02 event source drift');
code=code.replace('async function listen(event, handler, options)', 'async function d02OriginalListen(event, handler, options)');
code+=\`\\nasync function listen(event, handler, options) {
globalThis.__d02Listeners ??= {active:{},adds:0,removes:0,faults:0,next:0}; const audit=globalThis.__d02Listeners;
if(event==='document-backup-progress' && sessionStorage.getItem('d02-fault')==='close-protection') {sessionStorage.removeItem('d02-fault');audit.faults++;throw Object.assign(new Error('D02 controlled listener rejection'),{code:'D02_LISTENER_REJECTED'});}
const dispose=await d02OriginalListen(event,handler,options);const id=++audit.next;audit.active[id]=event;audit.adds++;let removed=false;
return async()=>{await dispose();if(!removed){removed=true;delete audit.active[id];audit.removes++;}};
}\`;
return {code,map:null};}
if(!id.replaceAll('\\\\','/').endsWith('/src/startup/bootstrapRuntime.ts')) return;
code=code.replace('    const started = performance.now();', '    const started = performance.now();\\n    globalThis.__d02 ??= {events: [], owners: 0};\\n    const audit = (state, code) => globalThis.__d02.events.push({stage:phase.stage,state,code,elapsedMs:performance.now()-started});\\n    audit("start");');
code=code.replace('      if (phase.stage ===', '      audit("ok");\\n      if (phase.stage ===');
code=code.replace('      throw new StartupFailure({ ...diagnostic', '      audit("error", diagnostic.code);\\n      throw new StartupFailure({ ...diagnostic');
code=code.replace('    else this.disposers.push(dispose);', '    else { this.disposers.push(dispose); globalThis.__d02 ??= {events:[],owners:0};globalThis.__d02.owners++; }');
code=code.replace('    await Promise.allSettled(disposers.map(dispose => Promise.resolve().then(dispose)));', '    await Promise.allSettled(disposers.map(dispose => Promise.resolve().then(dispose))); globalThis.__d02.owners -= disposers.length;');
return {code,map:null};}}],build:{...base.build,outDir:${JSON.stringify(path.join(candidate, 'dist'))}}};`;
put('vite.d02.config.mjs', vite);
const manifest = { appId, root, storage, database: path.join(storage, 'mosaicmind.db'), config: storage, webview, temp, executable: path.join(root, 'bin', 'mosaicmind.exe'), native, plugin, sourceHead: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), instrumentation: { pluginVersion: locked.version, originalWrapperSha: sha(fs.readFileSync(path.join(path.dirname(locked.manifest_path), 'src', 'wrapper.rs'))), instrumentedWrapperSha: sha(wrapper + helper), sourceLibSha: sha(fs.readFileSync('src-tauri/src/lib.rs')), instrumentedLibSha: sha(lib) } };
put('candidate.json', JSON.stringify(manifest, null, 2));
console.log(JSON.stringify(manifest, null, 2));
