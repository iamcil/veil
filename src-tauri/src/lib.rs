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
fn log_cli(level: String, category: String, message: String, detail: Option<String>) {
    match detail.as_deref() {
        Some(d) if !d.is_empty() => {
            eprintln!("[veil] [{}] [{}] {} | {}", level.to_uppercase(), category, message, d);
        }
        _ => {
            eprintln!("[veil] [{}] [{}] {}", level.to_uppercase(), category, message);
        }
    }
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

#[cfg(target_os = "linux")]
fn configure_linux_media_permissions<R: tauri::Runtime>(window: &tauri::WebviewWindow<R>) {
    use webkit2gtk::{
        glib::prelude::{Cast, ObjectExt},
        PermissionRequestExt, SettingsExt, UserMediaPermissionRequest,
        UserMediaPermissionRequestExt, WebViewExt,
    };

    let label = window.label().to_string();
    let res = window.with_webview(move |platform_webview| {
        let wv = platform_webview.inner();

        if let Some(settings) = WebViewExt::settings(&wv) {
            settings.set_enable_media_stream(true);
            settings.set_media_playback_requires_user_gesture(false);
            eprintln!(
                "[veil] [INFO] [Linux] Enabled WebKitGTK enable-media-stream & autoplay on window \"{label}\""
            );
        } else {
            eprintln!(
                "[veil] [WARN] [Linux] WebKitGTK settings unavailable on window \"{label}\""
            );
        }

        wv.connect_permission_request(move |view, request| {
            let uri = view.uri().map(|u| u.to_string()).unwrap_or_default();
            let req_type = request.type_().name();
            let is_trusted_origin = uri.starts_with("tauri://localhost")
                || uri.starts_with("http://tauri.localhost")
                || uri.starts_with("https://tauri.localhost")
                || (cfg!(debug_assertions)
                    && (uri.starts_with("http://localhost:")
                        || uri.starts_with("http://127.0.0.1:")));

            if let Some(media_req) = request.downcast_ref::<UserMediaPermissionRequest>() {
                let for_audio = media_req.is_for_audio_device();
                let for_video = media_req.is_for_video_device();
                if is_trusted_origin && (for_audio || for_video) {
                    eprintln!(
                        "[veil] [INFO] [Linux] Granted WebKitGTK UserMediaPermissionRequest (audio={for_audio}, video={for_video}, uri={uri})"
                    );
                    request.allow();
                } else {
                    eprintln!(
                        "[veil] [WARN] [Linux] Denied WebKitGTK UserMediaPermissionRequest (trusted={is_trusted_origin}, audio={for_audio}, video={for_video}, uri={uri})"
                    );
                    request.deny();
                }
                return true;
            }

            if req_type == "WebKitDeviceInfoPermissionRequest" {
                if is_trusted_origin {
                    eprintln!(
                        "[veil] [INFO] [Linux] Granted WebKitGTK DeviceInfoPermissionRequest (uri={uri})"
                    );
                    request.allow();
                } else {
                    eprintln!(
                        "[veil] [WARN] [Linux] Denied WebKitGTK DeviceInfoPermissionRequest (uri={uri})"
                    );
                    request.deny();
                }
                return true;
            }

            eprintln!(
                "[veil] [WARN] [Linux] Unhandled WebKitGTK permission request (type={req_type}, uri={uri})"
            );
            false
        });
    });

    if let Err(err) = res {
        eprintln!("[veil] [ERROR] [Linux] Failed to configure WebKitGTK media permissions: {err}");
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "linux")]
    {
        // Do NOT disable WEBKIT_DISABLE_DMABUF_RENDERER globally on Mesa/Wayland
        // as it forces slow software compositing and can stall MediaPipe WebGL2.
        // Instead disable GStreamer's raw DMA-BUF video sink so drawImage(video) /
        // texImage2D(video) yield readable pixels while Three.js & WebGL stay fast.
        if std::env::var_os("WEBKIT_GST_DMABUF_SINK_DISABLED").is_none() {
            std::env::set_var("WEBKIT_GST_DMABUF_SINK_DISABLED", "1");
        }
    }

    let session_type = std::env::var("XDG_SESSION_TYPE").unwrap_or_else(|_| "unknown".into());
    let wayland = std::env::var("WAYLAND_DISPLAY").unwrap_or_else(|_| "none".into());
    let display = std::env::var("DISPLAY").unwrap_or_else(|_| "none".into());
    let gdk_backend = std::env::var("GDK_BACKEND").unwrap_or_else(|_| "auto".into());
    let dmabuf_off = std::env::var("WEBKIT_DISABLE_DMABUF_RENDERER").unwrap_or_else(|_| "0".into());
    let dmabuf_shm = std::env::var("WEBKIT_DMABUF_RENDERER_FORCE_SHM").unwrap_or_else(|_| "0".into());
    let gst_dmabuf_off = std::env::var("WEBKIT_GST_DMABUF_SINK_DISABLED").unwrap_or_else(|_| "0".into());
    eprintln!(
        "[veil] [INFO] [Runtime] Starting Veil v{} on {} (debug={}, session={}, wayland={}, x11={}, gdk={}, dmabuf_off={}, dmabuf_shm={}, gst_dmabuf_off={})",
        env!("CARGO_PKG_VERSION"),
        std::env::consts::OS,
        cfg!(debug_assertions),
        session_type,
        wayland,
        display,
        gdk_backend,
        dmabuf_off,
        dmabuf_shm,
        gst_dmabuf_off
    );

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            #[cfg(desktop)]
            {
                app.handle()
                    .plugin(tauri_plugin_global_shortcut::Builder::new().build())?;
            }

            #[cfg(target_os = "linux")]
            {
                if let Some(main_win) = app.get_webview_window("main") {
                    configure_linux_media_permissions(&main_win);
                } else {
                    eprintln!("[veil] [WARN] [Linux] Main window not found during setup");
                }
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_app_info,
            read_local_file,
            log_cli,
            open_obs_window,
            close_obs_window,
            is_obs_window_open
        ])
        .run(tauri::generate_context!())
        .expect("error while running Veil");
}
