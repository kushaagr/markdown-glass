#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::env;
use std::fs;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::path::Path;
use std::time::Duration;
use serde::Serialize;
use tauri::{Emitter, Listener, LogicalSize, Manager, WebviewWindow};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};


static STEALTH_ACTIVE: AtomicBool = AtomicBool::new(false);

#[cfg(target_os = "windows")]
#[repr(C)]
struct POINT {
    x: i32,
    y: i32,
}

#[cfg(target_os = "windows")]
extern "system" {
    fn GetCursorPos(lpPoint: *mut POINT) -> i32;
}

#[derive(Serialize, Clone)]
struct AppInitData {
    content: String,
    file_path: Option<String>,
    start_readonly: bool,
    start_stealth: bool,
}

#[derive(Serialize)]
struct FileData {
    path: String,
    content: String,
}

fn get_preset_size(preset: &str) -> Option<(f64, f64)> {
    match preset.to_lowercase().as_str() {
        "portrait-tiny" => Some((320.0, 480.0)),
        "portrait-small" => Some((400.0, 600.0)),
        "portrait-medium" => Some((500.0, 750.0)),
        "portrait-large" => Some((600.0, 900.0)),
        "landscape-tiny" => Some((480.0, 320.0)),
        "landscape-small" => Some((600.0, 400.0)),
        "landscape-medium" => Some((750.0, 500.0)),
        "landscape-large" => Some((900.0, 600.0)),
        _ => None,
    }
}

#[tauri::command]
fn set_always_on_top(window: WebviewWindow, always_on_top: bool) -> Result<(), String> {
    window.set_always_on_top(always_on_top).map_err(|e| e.to_string())
}

#[tauri::command]
fn set_stealth_mode(window: WebviewWindow, enable: bool) -> Result<(), String> {
    if enable {
        window.set_always_on_top(true).map_err(|e| e.to_string())?;

        if !STEALTH_ACTIVE.swap(true, Ordering::SeqCst) {
            let win_clone = window.clone();
            thread::spawn(move || {
                let mut currently_ignoring = false;
                while STEALTH_ACTIVE.load(Ordering::SeqCst) {
                    if let (Ok(pos), Ok(size)) = (win_clone.outer_position(), win_clone.outer_size()) {
                        #[cfg(target_os = "windows")]
                        {
                            let mut pt = POINT { x: 0, y: 0 };
                            unsafe { GetCursorPos(&mut pt); }

                            let in_titlebar = pt.x >= pos.x 
                                && pt.x <= (pos.x + size.width as i32)
                                && pt.y >= pos.y 
                                && pt.y <= (pos.y + 32);

                            if in_titlebar {
                                if currently_ignoring {
                                    let _ = win_clone.set_ignore_cursor_events(false);
                                    currently_ignoring = false;
                                }
                            } else {
                                if !currently_ignoring {
                                    let _ = win_clone.set_ignore_cursor_events(true);
                                    currently_ignoring = true;
                                }
                            }
                        }
                    }
                    thread::sleep(Duration::from_millis(30));
                }
                let _ = win_clone.set_ignore_cursor_events(false);
            });
        }
    } else {
        STEALTH_ACTIVE.store(false, Ordering::SeqCst);
        let _ = window.set_always_on_top(false);
        let _ = window.set_ignore_cursor_events(false);
    }
    Ok(())
}

#[tauri::command]
fn close_window(window: WebviewWindow) -> Result<(), String> {
    window.close().map_err(|e| e.to_string())
}

#[tauri::command]
fn open_file() -> Result<Option<FileData>, String> {
    let file = rfd::FileDialog::new()
        .add_filter("Markdown", &["md", "markdown", "txt"])
        .pick_file();

    if let Some(path) = file {
        let path_str = path.to_string_lossy().to_string();
        let content = fs::read_to_string(&path).map_err(|e| e.to_string())?;
        Ok(Some(FileData { path: path_str, content }))
    } else {
        Ok(None)
    }
}

#[tauri::command]
fn read_file_from_path(path: String) -> Result<FileData, String> {
    let path_buf = std::path::PathBuf::from(&path);
    if path_buf.exists() {
        let content = fs::read_to_string(&path_buf).map_err(|e| e.to_string())?;
        let canonical_path = path_buf.canonicalize()
            .unwrap_or(path_buf)
            .to_string_lossy()
            .to_string();
        Ok(FileData { path: canonical_path, content })
    } else {
        Err(format!("File not found: {}", path))
    }
}

#[tauri::command]
fn save_file(path: String, content: String) -> Result<(), String> {
    fs::write(path, content).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_file_as(content: String) -> Result<Option<String>, String> {
    let file = rfd::FileDialog::new()
        .add_filter("Markdown", &["md"])
        .save_file();

    if let Some(path) = file {
        let path_str = path.to_string_lossy().to_string();
        fs::write(&path, content).map_err(|e| e.to_string())?;
        Ok(Some(path_str))
    } else {
        Ok(None)
    }
}


fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            set_always_on_top,
            set_stealth_mode,
            close_window,
            open_file,
            read_file_from_path,
            save_file,
            save_file_as
        ])
        .setup(|app| {
            let window = app.get_webview_window("main").unwrap();
            let args: Vec<String> = env::args().collect();

            let mut width: Option<f64> = None;
            let mut height: Option<f64> = None;
            let mut stealth_mode = false;
            let mut raw_file_path: Option<String> = None;

            let mut i = 1;
            while i < args.len() {
                match args[i].as_str() {
                    "--stealth" => stealth_mode = true,
                    "--size" if i + 1 < args.len() => {
                        if let Some((w, h)) = get_preset_size(&args[i + 1]) {
                            width = Some(w);
                            height = Some(h);
                        }
                        i += 1;
                    }
                    "--width" if i + 1 < args.len() => {
                        if let Ok(w) = args[i + 1].parse::<f64>() {
                            width = Some(w);
                        }
                        i += 1;
                    }
                    "--height" if i + 1 < args.len() => {
                        if let Ok(h) = args[i + 1].parse::<f64>() {
                            height = Some(h);
                        }
                        i += 1;
                    }
                    arg if !arg.starts_with("--") => {
                        // Capture the first non-flag positional arg as file path
                        if raw_file_path.is_none() {
                            raw_file_path = Some(arg.to_string());
                        }
                    }
                    _ => {}
                }
                i += 1;
            }

            // Apply window dimensions if flags were passed
            if let (Some(w), Some(h)) = (width, height) {
                let _ = window.set_size(LogicalSize::new(w, h));
            }

            if stealth_mode {
                let _ = window.set_always_on_top(true);
            }

            // Path & Content Resolution
            let mut content = String::new();
            let mut resolved_file_path: Option<String> = None;

            if let Some(ref path_str) = raw_file_path {
                let path = Path::new(path_str);
                
                // Convert relative path to clean absolute path
                let absolute_path = if path.is_absolute() {
                    path.to_path_buf()
                } else {
                    env::current_dir().unwrap_or_default().join(path)
                };

                if absolute_path.exists() {
                    // Normalize path and strip Windows UNC prefix (\\?\)
                    let clean_path_str = absolute_path
                        .canonicalize()
                        .map(|p| {
                            let s = p.to_string_lossy().to_string();
                            s.strip_prefix(r"\\?\").unwrap_or(&s).to_string()
                        })
                        .unwrap_or_else(|_| absolute_path.to_string_lossy().to_string());

                    if let Ok(file_content) = fs::read_to_string(&clean_path_str) {
                        content = file_content;
                        resolved_file_path = Some(clean_path_str);
                    }
                }
            }

            let start_readonly = resolved_file_path.is_some();

            let init_data = AppInitData {
                content,
                file_path: resolved_file_path,
                start_readonly,
                start_stealth: stealth_mode,
            };

            // Listen for JS readiness signal
            let handle = app.handle().clone();
            let init_data_clone = init_data.clone();

            window.listen("app-ready", move |_| {
                let _ = handle.emit("init-config", &init_data_clone);
            });

            // Safe Global Shortcut Registration
            if let Ok(shortcut) = "CommandOrControl+Shift+H".parse::<Shortcut>() {
                let handle_shortcut = app.handle().clone();
                
                // Notice `let _ =`: We intentionally ignore errors if another instance already holds the hotkey
                let _ = app.global_shortcut().on_shortcut(shortcut, move |_, _, _| {
                    if let Some(win) = handle_shortcut.get_webview_window("main") {
                        if win.is_visible().unwrap_or(true) {
                            let _ = win.hide();
                        } else {
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                    }
                });
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}