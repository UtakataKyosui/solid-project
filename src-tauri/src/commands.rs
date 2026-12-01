//! Tauri commands exposed to the frontend.
//!
//! Every command carries `#[specta::specta]` next to `#[tauri::command]` and is
//! registered in [`crate::specta_builder`]; tauri-specta then generates the
//! typed `commands` object in `src/bindings.gen.ts`.

use serde::Serialize;
use specta::Type;

/// Static facts about the running app, shown by the frontend.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    /// `productName` from tauri.conf.json.
    pub name: String,
    /// The app version (tauri.conf.json `version`).
    pub version: String,
    /// The OS the app runs on (`linux`, `macos`, `windows`, `android`, `ios`).
    pub os: String,
    /// The CPU architecture (`x86_64`, `aarch64`, ...).
    pub arch: String,
}

/// Returns a greeting built in Rust.
#[tauri::command]
#[specta::specta]
pub fn greet(name: &str) -> String {
    format!("Hello, {name}! You've been greeted from Rust!")
}

/// Returns [`AppInfo`] for the running app.
#[tauri::command]
#[specta::specta]
pub fn app_info(app: tauri::AppHandle) -> AppInfo {
    let package = app.package_info();
    AppInfo {
        name: package.name.clone(),
        version: package.version.to_string(),
        os: std::env::consts::OS.to_owned(),
        arch: std::env::consts::ARCH.to_owned(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn greet_includes_name() {
        assert_eq!(
            greet("Solid"),
            "Hello, Solid! You've been greeted from Rust!"
        );
    }
}
