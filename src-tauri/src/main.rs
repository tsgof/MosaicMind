#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.get(1).map(String::as_str) == Some("--mcp-stdio") {
        if args.len() != 3 { eprintln!("Usage: MosaicMind --mcp-stdio <enabled instance pipe>"); std::process::exit(2); }
        if let Err(error) = mosaicmind_lib::stdio_bridge(&args[2]) {
            eprintln!("MosaicMind bridge unavailable: {error}");
            std::process::exit(1);
        }
        return;
    }
    mosaicmind_lib::run()
}
