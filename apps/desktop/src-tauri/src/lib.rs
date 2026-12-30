use serde::Serialize;

#[derive(Serialize)]
pub struct DesktopRuntimeInfo {
    pub os: &'static str,
    pub arch: &'static str,
    pub version: &'static str,
}

#[tauri::command]
fn get_desktop_runtime() -> DesktopRuntimeInfo {
    DesktopRuntimeInfo {
        os: std::env::consts::OS,
        arch: std::env::consts::ARCH,
        version: env!("CARGO_PKG_VERSION"),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![get_desktop_runtime])
        .run(tauri::generate_context!())
        .expect("error while running ZeroCloud P2P Tauri application");
}
