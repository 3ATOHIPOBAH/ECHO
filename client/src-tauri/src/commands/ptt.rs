use std::sync::{Arc, atomic::{AtomicU64, Ordering}};
use tauri::{Emitter, State, WebviewWindow};

#[derive(Default)]
pub struct PttMonitor(Arc<AtomicU64>);

#[derive(Clone, serde::Serialize)]
struct PttEvent {
    monitor_id: u64,
    pressed: bool,
}

#[cfg(windows)]
#[link(name = "user32")]
unsafe extern "system" {
    fn GetAsyncKeyState(key: i32) -> i16;
}

#[tauri::command]
pub fn start_ptt(window: WebviewWindow, state: State<'_, PttMonitor>, monitor_id: u64, key: i32) -> Result<(), String> {
    if window.label() != "main" || monitor_id == 0 || !matches!(key, 0x41..=0x5a | 0x70..=0x7b | 0xa2..=0xa5) {
        return Err("Недопустимая горячая клавиша".into());
    }
    #[cfg(not(windows))]
    return Err("Глобальная клавиша доступна на Windows".into());
    #[cfg(windows)]
    {
        let signal = Arc::clone(&state.0);
        signal.store(monitor_id, Ordering::Release);
        std::thread::spawn(move || {
            let mut armed = false;
            let mut previous = false;
            while signal.load(Ordering::Acquire) == monitor_id {
                let down = unsafe { GetAsyncKeyState(key) } < 0;
                armed |= !down;
                let pressed = armed && down;
                if pressed != previous {
                    if window.emit_to(window.label(), "echo-ptt", PttEvent { monitor_id, pressed }).is_err() {
                        break;
                    }
                    previous = pressed;
                }
                std::thread::sleep(std::time::Duration::from_millis(25));
            }
        });
        Ok(())
    }
}

#[tauri::command]
pub fn stop_ptt(state: State<'_, PttMonitor>, monitor_id: u64) {
    let _ = state.0.compare_exchange(monitor_id, 0, Ordering::AcqRel, Ordering::Acquire);
}
