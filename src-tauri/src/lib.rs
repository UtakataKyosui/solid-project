mod commands;

use tauri_specta::{Builder, collect_commands};

/// Where the generated TypeScript bindings live (relative to this crate).
// Export runs only in desktop debug builds and tests; release and mobile
// builds don't compile it (otherwise it would be dead code there).
#[cfg(any(test, all(debug_assertions, desktop)))]
const BINDINGS_PATH: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../src/bindings.gen.ts");

/// The single list of commands (and, later, events and extra types) the
/// frontend can reach. Both the IPC handler and the TypeScript exporter are
/// built from it, so the bindings can't drift from what Rust registers.
fn specta_builder() -> Builder<tauri::Wry> {
    Builder::<tauri::Wry>::new().commands(collect_commands![commands::greet, commands::app_info])
}

/// Writes `src/bindings.gen.ts` from [`specta_builder`].
#[cfg(any(test, all(debug_assertions, desktop)))]
fn export_bindings(builder: &Builder<tauri::Wry>) {
    builder
        .export(specta_typescript::Typescript::default(), BINDINGS_PATH)
        .expect("failed to export TypeScript bindings");
}

// Shared entry point for every target: the desktop binary (src/main.rs) calls
// `run()`, and the mobile builds (Android/iOS) enter through the generated
// `mobile_entry_point` wrapper around the same function.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = specta_builder();

    // Regenerate the bindings on every desktop dev run (`tauri dev`); release
    // builds and devices (no source tree there) skip it. CI regenerates them
    // through the `export_bindings` test and fails on a diff.
    #[cfg(all(debug_assertions, desktop))]
    export_bindings(&builder);

    tauri::Builder::default()
        .invoke_handler(builder.invoke_handler())
        .setup(move |app| {
            builder.mount_events(app);
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    /// `cargo test` keeps `src/bindings.gen.ts` in sync with the commands.
    #[test]
    fn export_bindings() {
        super::export_bindings(&super::specta_builder());
    }
}
