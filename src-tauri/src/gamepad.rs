//! PlayStation controller (DualSense, DualShock 4) read straight over HID,
//! so it works with no Steam Input or DS4Windows, and while the game has the
//! focus. Read-only: nothing is ever sent to the controller (no rumble, no
//! light bar), so the game keeps it exactly as it had it.
//!
//! Buttons also reach the game, so they only drive the map in a "map mode"
//! the PS button turns on and off (the game doesn't use that button on PC).
//! The mode ends by itself after a while without input. Keyboard shortcuts
//! keep working alongside, and the setting can switch the controller off.

use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

const SONY: u16 = 0x054c;
const DUALSENSE: [u16; 2] = [0x0ce6, 0x0df2];
const DUALSHOCK4: [u16; 2] = [0x05c4, 0x09cc];
/// Map mode ends after this long with no button or stick input.
const IDLE_EXIT: Duration = Duration::from_secs(12);
const DEADZONE: f32 = 0.22;

pub static ENABLED: AtomicBool = AtomicBool::new(true);
static STATUS: Mutex<Option<GamepadStatus>> = Mutex::new(None);

#[derive(Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GamepadStatus {
    pub enabled: bool,
    /// Controller name when one is connected and readable.
    pub connected: Option<String>,
    pub map_mode: bool,
}

pub fn status() -> GamepadStatus {
    STATUS.lock().unwrap().clone().unwrap_or(GamepadStatus {
        enabled: ENABLED.load(Ordering::SeqCst),
        connected: None,
        map_mode: false,
    })
}

fn set_status(app: &AppHandle, s: GamepadStatus) {
    let mut cur = STATUS.lock().unwrap();
    if cur.as_ref() != Some(&s) {
        *cur = Some(s.clone());
        let _ = app.emit("gamepad-status", s);
    }
}

#[derive(Default, Clone, Copy, PartialEq)]
struct Pad {
    /// 0 up, 2 right, 4 down, 6 left (odd = diagonals), 8 = released.
    hat: u8,
    cross: bool,
    circle: bool,
    triangle: bool,
    l2: bool,
    r2: bool,
    ps: bool,
    rx: f32,
    ry: f32,
}

fn axis(v: u8) -> f32 {
    (v as f32 - 128.0) / 128.0
}

/// One USB input report (id 0x01) into buttons and the right stick.
fn parse(report: &[u8], dualsense: bool) -> Option<Pad> {
    if report.first() != Some(&0x01) {
        return None;
    }
    // DualSense: sticks 1-4, triggers 5-6, buttons 8-10.
    // DualShock 4: sticks 1-4, buttons 5-7, triggers 8-9.
    let (b0, b1, b2) = if dualsense { (8, 9, 10) } else { (5, 6, 7) };
    if report.len() <= b2 {
        return None;
    }
    Some(Pad {
        hat: report[b0] & 0x0f,
        cross: report[b0] & 0x20 != 0,
        circle: report[b0] & 0x40 != 0,
        triangle: report[b0] & 0x80 != 0,
        l2: report[b1] & 0x04 != 0,
        r2: report[b1] & 0x08 != 0,
        ps: report[b2] & 0x01 != 0,
        rx: axis(report[3]),
        ry: axis(report[4]),
    })
}

#[derive(Clone, Serialize)]
struct Pan {
    x: f32,
    y: f32,
}

pub fn spawn(app: AppHandle) {
    thread::spawn(move || {
        let mut api: Option<hidapi::HidApi> = None;
        loop {
            if !ENABLED.load(Ordering::SeqCst) {
                set_status(&app, GamepadStatus { enabled: false, connected: None, map_mode: false });
                thread::sleep(Duration::from_secs(1));
                continue;
            }
            let hid = match api.as_mut() {
                Some(h) => {
                    let _ = h.refresh_devices();
                    h
                }
                None => match hidapi::HidApi::new() {
                    Ok(h) => api.insert(h),
                    Err(_) => {
                        thread::sleep(Duration::from_secs(5));
                        continue;
                    }
                },
            };
            let found = hid
                .device_list()
                .find(|d| d.vendor_id() == SONY && (DUALSENSE.contains(&d.product_id()) || DUALSHOCK4.contains(&d.product_id())))
                .map(|d| (d.clone(), DUALSENSE.contains(&d.product_id())));
            let Some((info, dualsense)) = found else {
                set_status(&app, GamepadStatus { enabled: true, connected: None, map_mode: false });
                thread::sleep(Duration::from_secs(2));
                continue;
            };
            let Ok(device) = info.open_device(hid) else {
                set_status(&app, GamepadStatus { enabled: true, connected: None, map_mode: false });
                thread::sleep(Duration::from_secs(3));
                continue;
            };
            let name = if dualsense { "Manette PS5 (DualSense)" } else { "Manette PS4 (DualShock 4)" };
            read_loop(&app, &device, dualsense, name);
            // Unplugged, disabled or unreadable: look again shortly.
            thread::sleep(Duration::from_millis(500));
        }
    });
}

fn read_loop(app: &AppHandle, device: &hidapi::HidDevice, dualsense: bool, name: &str) {
    let mut buf = [0u8; 128];
    let mut prev = Pad { hat: 8, ..Pad::default() };
    let mut map_mode = false;
    let mut last_input = Instant::now();
    let mut last_pan = Instant::now();
    let status = |mode: bool| GamepadStatus { enabled: true, connected: Some(name.to_string()), map_mode: mode };
    set_status(app, status(false));
    while ENABLED.load(Ordering::SeqCst) {
        let n = match device.read_timeout(&mut buf, 50) {
            Ok(n) => n,
            Err(_) => break,
        };
        if map_mode && last_input.elapsed() > IDLE_EXIT {
            map_mode = false;
            set_status(app, status(false));
        }
        if n == 0 {
            continue;
        }
        let Some(pad) = parse(&buf[..n], dualsense) else { continue };
        let pressed = |now: bool, before: bool| now && !before;

        if pressed(pad.ps, prev.ps) {
            map_mode = !map_mode;
            last_input = Instant::now();
            set_status(app, status(map_mode));
        }
        if map_mode {
            let stick = pad.rx.abs() > DEADZONE || pad.ry.abs() > DEADZONE;
            if pad != prev || stick {
                last_input = Instant::now();
            }
            if pad.hat != prev.hat {
                match pad.hat {
                    2 => drop(app.emit("route-shortcut", "next")),
                    6 => drop(app.emit("route-shortcut", "prev")),
                    4 => drop(app.emit("route-shortcut", "done")),
                    0 => drop(app.emit("gamepad-action", "center")),
                    _ => {}
                }
            }
            if pressed(pad.cross, prev.cross) {
                let _ = app.emit("gamepad-action", "collect");
            }
            if pressed(pad.triangle, prev.triangle) {
                crate::open_build(app);
            }
            if pressed(pad.l2, prev.l2) {
                let _ = app.emit("gamepad-action", "zoom-out");
            }
            if pressed(pad.r2, prev.r2) {
                let _ = app.emit("gamepad-action", "zoom-in");
            }
            if pressed(pad.circle, prev.circle) {
                map_mode = false;
                set_status(app, status(false));
            }
            if stick && last_pan.elapsed() >= Duration::from_millis(33) {
                last_pan = Instant::now();
                let _ = app.emit("gamepad-pan", Pan { x: pad.rx, y: pad.ry });
            }
        }
        prev = pad;
    }
    set_status(app, GamepadStatus { enabled: ENABLED.load(Ordering::SeqCst), connected: None, map_mode: false });
}
