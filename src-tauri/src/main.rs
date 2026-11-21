#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let args: Vec<_> = std::env::args_os().collect();
    if args.get(1).is_some_and(|arg| arg == "--mcp-stdio") {
        if args.len() != 3 { eprintln!("Usage: MosaicMind --mcp-stdio <enabled instance pipe>"); std::process::exit(2); }
        let Some(pipe) = args[2].to_str() else { std::process::exit(2) };
        if let Err(error) = mosaicmind_lib::stdio_bridge(pipe) {
            eprintln!("MosaicMind bridge unavailable: {error}");
            std::process::exit(1);
        }
        return;
    }
    mosaicmind_lib::run()
}
