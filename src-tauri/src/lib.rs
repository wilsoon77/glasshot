use arboard::{Clipboard, ImageData};
use base64::Engine;
use chrono::Local;
use image::codecs::png::{CompressionType, FilterType, PngEncoder};
use image::{ExtendedColorType, ImageEncoder, Rgba, RgbaImage};
use serde::Serialize;
use std::borrow::Cow;
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use std::thread;
use std::time::Duration;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, Manager, PhysicalPosition, PhysicalSize, Position, RunEvent, Size, WebviewUrl,
    WebviewWindowBuilder,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
use xcap::Monitor;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ScreenCapturePayload {
    pub width: u32,
    pub height: u32,
    pub origin_x: i32,
    pub origin_y: i32,
    pub data_url: String,
}

struct PendingCapture(Mutex<Option<ScreenCapturePayload>>);
struct ActiveShortcut(Mutex<String>);

fn decode_base64_png(input: &str) -> Result<Vec<u8>, String> {
    let trimmed = input
        .strip_prefix("data:image/png;base64,")
        .unwrap_or(input)
        .trim();
    base64::engine::general_purpose::STANDARD
        .decode(trimmed)
        .map_err(|e| format!("Error decodificando PNG base64: {e}"))
}

fn capture_all_monitors() -> Result<ScreenCapturePayload, String> {
    let monitors = Monitor::all().map_err(|e| format!("No se pudieron listar monitores: {e}"))?;
    if monitors.is_empty() {
        return Err("No se encontro ningun monitor activo".to_string());
    }

    let mut captured: Vec<(i32, i32, RgbaImage)> = Vec::with_capacity(monitors.len());
    for monitor in &monitors {
        if let Ok(img) = monitor.capture_image() {
            captured.push((monitor.x(), monitor.y(), img));
        }
    }

    if captured.is_empty() {
        return Err("No se pudo capturar ningun monitor".to_string());
    }

    let min_x = captured.iter().map(|(x, _, _)| *x).min().unwrap_or(0);
    let min_y = captured.iter().map(|(_, y, _)| *y).min().unwrap_or(0);
    let max_x = captured
        .iter()
        .map(|(x, _, img)| *x + img.width() as i32)
        .max()
        .unwrap_or(0);
    let max_y = captured
        .iter()
        .map(|(_, y, img)| *y + img.height() as i32)
        .max()
        .unwrap_or(0);

    let total_w = (max_x - min_x).max(1) as u32;
    let total_h = (max_y - min_y).max(1) as u32;

    let composite: RgbaImage = if captured.len() == 1 {
        captured.remove(0).2
    } else {
        let mut canvas = RgbaImage::from_pixel(total_w, total_h, Rgba([9, 13, 22, 255]));
        let dst_stride = (total_w as usize) * 4;
        let dst_raw = canvas.as_mut();

        for (mx, my, img) in captured {
            let ox = (mx - min_x).max(0) as u32;
            let oy = (my - min_y).max(0) as u32;
            let copy_w = img.width().min(total_w.saturating_sub(ox)) as usize;
            let copy_h = img.height().min(total_h.saturating_sub(oy)) as usize;
            let src_stride = (img.width() as usize) * 4;
            let src_raw = img.as_raw();
            let row_bytes = copy_w * 4;

            for row in 0..copy_h {
                let src_start = row * src_stride;
                let dst_start = ((oy as usize) + row) * dst_stride + (ox as usize) * 4;
                dst_raw[dst_start..dst_start + row_bytes]
                    .copy_from_slice(&src_raw[src_start..src_start + row_bytes]);
            }
        }
        canvas
    };

    let width = composite.width();
    let height = composite.height();

    let mut png_bytes = Vec::with_capacity((width * height) as usize);
    let encoder = PngEncoder::new_with_quality(
        &mut png_bytes,
        CompressionType::Fast,
        FilterType::NoFilter,
    );
    encoder
        .write_image(composite.as_raw(), width, height, ExtendedColorType::Rgba8)
        .map_err(|e| format!("Error codificando PNG: {e}"))?;

    let encoded = base64::engine::general_purpose::STANDARD.encode(&png_bytes);
    Ok(ScreenCapturePayload {
        width,
        height,
        origin_x: min_x,
        origin_y: min_y,
        data_url: format!("data:image/png;base64,{encoded}"),
    })
}

fn close_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.destroy();
    }
}

fn open_launcher_window(app: &AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.set_focus();
        return Ok(());
    }

    WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("Glasshot")
        .inner_size(500.0, 152.0)
        .resizable(false)
        .decorations(false)
        .transparent(false)
        .shadow(true)
        .always_on_top(true)
        .center()
        .visible(true)
        .build()
        .map_err(|e| format!("No se pudo abrir el lanzador: {e}"))?;
    Ok(())
}

fn trigger_capture_overlay(app: &AppHandle) -> Result<(), String> {
    // Destroy any existing window first so Glasshot is not visible in the screenshot
    close_main_window(app);

    // Brief pause so Windows DWM finishes removing the window before grabbing pixels
    thread::sleep(Duration::from_millis(160));

    let payload = capture_all_monitors()?;
    let origin_x = payload.origin_x;
    let origin_y = payload.origin_y;
    let total_w = payload.width;
    let total_h = payload.height;

    if let Ok(mut guard) = app.state::<PendingCapture>().0.lock() {
        *guard = Some(payload);
    }

    // Use a borderless window positioned & sized across the ENTIRE virtual desktop
    // (spanning all connected monitors) instead of single-monitor fullscreen.
    let window = WebviewWindowBuilder::new(
        app,
        "main",
        WebviewUrl::App("index.html?mode=editor".into()),
    )
    .title("Glasshot - Editor")
    .decorations(false)
    .transparent(false)
    .resizable(false)
    .skip_taskbar(true)
    .always_on_top(true)
    .visible(false)
    .build()
    .map_err(|e| format!("No se pudo abrir el editor de captura: {e}"))?;

    let _ = window.set_position(Position::Physical(PhysicalPosition::new(
        origin_x, origin_y,
    )));
    let _ = window.set_size(Size::Physical(PhysicalSize::new(total_w, total_h)));
    let _ = window.show();
    let _ = window.set_focus();
    Ok(())
}

#[tauri::command]
fn start_capture(app: AppHandle) -> Result<(), String> {
    thread::spawn(move || {
        let _ = trigger_capture_overlay(&app);
    });
    Ok(())
}

#[tauri::command]
fn take_pending_capture(app: AppHandle) -> Option<ScreenCapturePayload> {
    app.state::<PendingCapture>()
        .0
        .lock()
        .ok()
        .and_then(|mut guard| guard.take())
}

#[tauri::command]
fn get_active_shortcut(app: AppHandle) -> String {
    app.state::<ActiveShortcut>()
        .0
        .lock()
        .map(|s| s.clone())
        .unwrap_or_else(|_| "Alt+Shift+S".to_string())
}

#[tauri::command]
fn copy_png_to_clipboard(base64_png: String) -> Result<(), String> {
    let bytes = decode_base64_png(&base64_png)?;
    let img = image::load_from_memory(&bytes)
        .map_err(|e| format!("PNG invalido para portapapeles: {e}"))?
        .to_rgba8();

    let image_data = ImageData {
        width: img.width() as usize,
        height: img.height() as usize,
        bytes: Cow::Owned(img.into_raw()),
    };

    let mut clipboard =
        Clipboard::new().map_err(|e| format!("No se pudo abrir el portapapeles: {e}"))?;
    clipboard
        .set_image(image_data)
        .map_err(|e| format!("No se pudo copiar la imagen al portapapeles: {e}"))?;
    Ok(())
}

#[tauri::command]
fn save_png_to_path(base64_png: String, path: String) -> Result<String, String> {
    let bytes = decode_base64_png(&base64_png)?;
    let target = PathBuf::from(&path);
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("No se pudo crear la carpeta destino: {e}"))?;
    }
    fs::write(&target, bytes).map_err(|e| format!("Error guardando PNG: {e}"))?;
    Ok(target.to_string_lossy().to_string())
}

#[tauri::command]
fn save_png_quick(base64_png: String) -> Result<String, String> {
    let bytes = decode_base64_png(&base64_png)?;
    let base_dir = dirs::picture_dir()
        .or_else(dirs::home_dir)
        .unwrap_or_else(|| PathBuf::from("."))
        .join("Glasshot");
    fs::create_dir_all(&base_dir)
        .map_err(|e| format!("No se pudo crear la carpeta Glasshot: {e}"))?;

    let filename = format!("glasshot_{}.png", Local::now().format("%Y%m%d_%H%M%S"));
    let target = base_dir.join(filename);
    fs::write(&target, bytes).map_err(|e| format!("Error guardando PNG rapido: {e}"))?;
    Ok(target.to_string_lossy().to_string())
}

/// Destroys the WebView2 window so idle RAM drops to ~5-10 MB while keeping the tray alive.
#[tauri::command]
fn sleep_to_tray(app: AppHandle) -> Result<(), String> {
    close_main_window(&app);
    Ok(())
}

#[tauri::command]
fn open_file_in_fullscreen(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_fullscreen(true);
        let _ = window.set_always_on_top(true);
        let _ = window.set_focus();
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .manage(PendingCapture(Mutex::new(None)))
        .manage(ActiveShortcut(Mutex::new("Alt+Shift+S".to_string())))
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        let app_handle = app.clone();
                        thread::spawn(move || {
                            let _ = trigger_capture_overlay(&app_handle);
                        });
                    }
                })
                .build(),
        )
        .setup(|app| {
            // Try Alt+Shift+S first (avoids Windows/browser Ctrl+Shift+S & Win+Shift+S conflicts),
            // falling back to Ctrl+Alt+S if already bound.
            let candidates = [
                (
                    "Alt+Shift+S",
                    Shortcut::new(Some(Modifiers::ALT | Modifiers::SHIFT), Code::KeyS),
                ),
                (
                    "Ctrl+Alt+S",
                    Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::KeyS),
                ),
            ];

            let mut bound_label = "Solo bandeja".to_string();
            for (label, shortcut) in candidates {
                if app.global_shortcut().register(shortcut).is_ok() {
                    bound_label = label.to_string();
                    break;
                }
            }

            if let Ok(mut guard) = app.state::<ActiveShortcut>().0.lock() {
                *guard = bound_label.clone();
            }

            // System tray menu
            let capture_label = format!("Nueva captura ({bound_label})");
            let capture_i = MenuItem::with_id(app, "capture", capture_label, true, None::<&str>)?;
            let launcher_i = MenuItem::with_id(
                app,
                "launcher",
                "Mostrar ventana de bienvenida",
                true,
                None::<&str>,
            )?;
            let quit_i = MenuItem::with_id(app, "quit", "Salir", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&capture_i, &launcher_i, &quit_i])?;

            if let Some(icon) = app.default_window_icon().cloned() {
                let tooltip = format!("Glasshot - Captura de pantalla ({bound_label})");
                let _ = TrayIconBuilder::new()
                    .icon(icon)
                    .tooltip(tooltip)
                    .menu(&menu)
                    .on_menu_event(|app, event| match event.id.as_ref() {
                        "capture" => {
                            let app_handle = app.clone();
                            thread::spawn(move || {
                                let _ = trigger_capture_overlay(&app_handle);
                            });
                        }
                        "launcher" => {
                            let _ = open_launcher_window(app);
                        }
                        "quit" => {
                            app.exit(0);
                        }
                        _ => {}
                    })
                    .on_tray_icon_event(|tray, event| {
                        if let TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        } = event
                        {
                            let app_handle = tray.app_handle().clone();
                            thread::spawn(move || {
                                let _ = trigger_capture_overlay(&app_handle);
                            });
                        }
                    })
                    .build(app);
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            start_capture,
            take_pending_capture,
            get_active_shortcut,
            copy_png_to_clipboard,
            save_png_to_path,
            save_png_quick,
            sleep_to_tray,
            open_file_in_fullscreen,
        ])
        .build(tauri::generate_context!())
        .expect("error al construir Glasshot");

    // Keep the Rust tray process alive (~5-10 MB) when the WebView2 window is closed/destroyed.
    app.run(|_app_handle, event| {
        if let RunEvent::ExitRequested { api, code, .. } = event {
            if code.is_none() {
                api.prevent_exit();
            }
        }
    });
}
