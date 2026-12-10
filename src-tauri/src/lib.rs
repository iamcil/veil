use serde::Serialize;
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppInfo {
    name: &'static str,
    version: &'static str,
    platform: &'static str,
}

#[tauri::command]
fn get_app_info() -> AppInfo {
    AppInfo {
        name: "Veil",
        version: env!("CARGO_PKG_VERSION"),
        platform: std::env::consts::OS,
    }
}

#[tauri::command]
fn read_local_file(path: String) -> Result<tauri::ipc::Response, String> {
    let bytes = std::fs::read(&path).map_err(|err| format!("Failed to read file: {err}"))?;
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
fn open_obs_window(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(existing) = app.get_webview_window("obs-output") {
        let _ = existing.show();
        let _ = existing.set_focus();
        return Ok(());
    }

    WebviewWindowBuilder::new(&app, "obs-output", WebviewUrl::App("index.html?obs=1".into()))
        .title("Veil — OBS Output")
        .inner_size(1280.0, 720.0)
        .min_inner_size(320.0, 240.0)
        .transparent(true)
        .decorations(false)
        .resizable(true)
        .shadow(false)
        .center()
        .build()
        .map_err(|err| format!("Failed to open OBS output window: {err}"))?;

    Ok(())
}

#[tauri::command]
fn close_obs_window(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(existing) = app.get_webview_window("obs-output") {
        existing
            .close()
            .map_err(|err| format!("Failed to close OBS output window: {err}"))?;
    }
    Ok(())
}

#[tauri::command]
fn is_obs_window_open(app: tauri::AppHandle) -> bool {
    app.get_webview_window("obs-output").is_some()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            #[cfg(desktop)]
            {
                app.handle()
                    .plugin(tauri_plugin_global_shortcut::Builder::new().build())?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_app_info,
            read_local_file,
            open_obs_window,
            close_obs_window,
            is_obs_window_open
        ])
        .run(tauri::generate_context!())
        .expect("error while running Veil");
}
