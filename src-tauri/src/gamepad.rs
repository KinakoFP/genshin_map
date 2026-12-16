//! PlayStation controller (DualSense, DualShock 4) read straight over HID,
//! so it works with no Steam Input or DS4Windows, and while the game has the
//! focus. Read-only: nothing is ever sent to the controller (no rumble, no
//! light bar), so the game keeps it exactly as it had it.
//!
//! Buttons also reach the game, so they only drive the map in a "map mode"
//! the PS button turns on and off (the game doesn't use that button on PC).
//! What each button does is the renderer's business (PadNavigator.tsx): this
//! only reads, repeats a held d-pad direction and sends button names.
//! The mode ends by itself after a while without input. Keyboard shortcuts
//! keep working alongside, and the setting can switch the controller off.

use crate::panels;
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
const IDLE_EXIT: Duration = Duration::from_secs(20);
/// Same while a menu or panel is being browsed: time to read it.
const IDLE_EXIT_MENU: Duration = Duration::from_secs(180);
/// A held d-pad direction: first repeat, then pace.
const REPEAT_DELAY: Duration = Duration::from_millis(380);
const REPEAT_EVERY: Duration = Duration::from_millis(95);
const DEADZONE: f32 = 0.22;

pub static ENABLED: AtomicBool = AtomicBool::new(true);
/// The renderer is browsing the menus, not the map.
pub static IN_MENU: AtomicBool = AtomicBool::new(false);
/// The renderer asked to leave map mode (○ on the map).
pub static LEAVE: AtomicBool = AtomicBool::new(false);
static STATUS: Mutex<Option<GamepadStatus>> = Mutex::new(None);
/// Window the buttons go to: the main one, or a detached panel (panels.rs).
static TARGET: Mutex<String> = Mutex::new(String::new());

#[derive(Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GamepadStatus {
    pub enabled: bool,
    /// Controller name when one is connected and readable.
    pub connected: Option<String>,
    pub map_mode: bool,
    /// Window driven, and how many there are to go through.
    pub window: String,
    pub windows: usize,
}

impl GamepadStatus {
    fn new(enabled: bool, connected: Option<String>, map_mode: bool) -> Self {
        let windows = panels::windows();
        Self { enabled, connected, map_mode, window: target(), windows: windows.len() }
    }
}

/// The window driven, or the first one when it has gone.
fn target() -> String {
    let windows = panels::windows();
    let mut t = TARGET.lock().unwrap();
    if !windows.contains(&t) {
        *t = windows.first().cloned().unwrap_or_else(|| "main".into());
    }
    t.clone()
}

/// A window was opened, closed or hidden: tell which one is driven now.
pub fn retarget(app: &AppHandle) {
    let s = status();
    set_status(app, GamepadStatus::new(s.enabled, s.connected, s.map_mode));
}

pub fn focus_window(app: &AppHandle, label: &str) {
    *TARGET.lock().unwrap() = label.to_string();
    retarget(app);
}

/// L1/R1 past the last area of a window: on to the next window.
pub fn next_window(app: &AppHandle, by: i32) {
    let windows = panels::windows();
    let Some(at) = windows.iter().position(|w| *w == target()) else { return };
    let next = (at as i32 + by).rem_euclid(windows.len() as i32) as usize;
    focus_window(app, &windows[next]);
}

pub fn status() -> GamepadStatus {
    STATUS.lock().unwrap().clone().unwrap_or_else(|| GamepadStatus::new(ENABLED.load(Ordering::SeqCst), None, false))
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
    square: bool,
    triangle: bool,
    l1: bool,
    r1: bool,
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
        square: report[b0] & 0x10 != 0,
        cross: report[b0] & 0x20 != 0,
        circle: report[b0] & 0x40 != 0,
        triangle: report[b0] & 0x80 != 0,
        l1: report[b1] & 0x01 != 0,
        r1: report[b1] & 0x02 != 0,
        l2: report[b1] & 0x04 != 0,
        r2: report[b1] & 0x08 != 0,
        ps: report[b2] & 0x01 != 0,
        rx: axis(report[3]),
        ry: axis(report[4]),
    })
}

impl Pad {
    fn buttons(&self) -> [(&'static str, bool); 8] {
        [
            ("cross", self.cross),
            ("circle", self.circle),
            ("square", self.square),
            ("triangle", self.triangle),
            ("l1", self.l1),
            ("r1", self.r1),
            ("l2", self.l2),
            ("r2", self.r2),
        ]
    }

    /// Diagonals are ignored: one step at a time.
    fn direction(&self) -> Option<&'static str> {
        match self.hat {
            0 => Some("up"),
            2 => Some("right"),
            4 => Some("down"),
            6 => Some("left"),
            _ => None,
        }
    }
}

#[derive(Clone, Serialize)]
struct Button {
    button: &'static str,
    /// Held d-pad direction, sent again.
    repeat: bool,
    window: String,
}

#[derive(Clone, Serialize)]
struct Pan {
    x: f32,
    y: f32,
    window: String,
}

pub fn spawn(app: AppHandle) {
    thread::spawn(move || {
        let mut api: Option<hidapi::HidApi> = None;
        loop {
            if !ENABLED.load(Ordering::SeqCst) {
                set_status(&app, GamepadStatus::new(false, None, false));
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
                set_status(&app, GamepadStatus::new(true, None, false));
                // Listing HID devices isn't free: not too often.
                thread::sleep(Duration::from_secs(4));
                continue;
            };
            let Ok(device) = info.open_device(hid) else {
                set_status(&app, GamepadStatus::new(true, None, false));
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
    let mut next_repeat = Instant::now();
    let mut was_stick = false;
    let send = |button: &'static str, repeat: bool| drop(app.emit("gamepad-button", Button { button, repeat, window: target() }));
    let status = |mode: bool| GamepadStatus::new(true, Some(name.to_string()), mode);
    set_status(app, status(false));
    LEAVE.store(false, Ordering::SeqCst);
    while ENABLED.load(Ordering::SeqCst) {
        let n = match device.read_timeout(&mut buf, 50) {
            Ok(n) => n,
            Err(_) => break,
        };
        let idle = if IN_MENU.load(Ordering::SeqCst) { IDLE_EXIT_MENU } else { IDLE_EXIT };
        if LEAVE.swap(false, Ordering::SeqCst) || last_input.elapsed() > idle {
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
            match (pad.direction(), prev.direction()) {
                (Some(d), before) if before != Some(d) => {
                    next_repeat = Instant::now() + REPEAT_DELAY;
                    send(d, false);
                }
                (Some(d), _) if Instant::now() >= next_repeat => {
                    next_repeat = Instant::now() + REPEAT_EVERY;
                    last_input = Instant::now();
                    send(d, true);
                }
                // Let go: a held direction moves the map until then.
                (None, Some(_)) => send("release", false),
                _ => {}
            }
            for ((name, now), (_, before)) in pad.buttons().into_iter().zip(prev.buttons()) {
                if pressed(now, before) {
                    send(name, false);
                }
            }
            // A speed, not a step: the renderer moves smoothly between two of
            // these (lib/padMotion.ts), and stops on the final zero.
            if stick && last_pan.elapsed() >= Duration::from_millis(33) {
                last_pan = Instant::now();
                let _ = app.emit("gamepad-pan", Pan { x: pad.rx, y: pad.ry, window: target() });
            } else if !stick && was_stick {
                let _ = app.emit("gamepad-pan", Pan { x: 0.0, y: 0.0, window: target() });
            }
            was_stick = stick;
        }
        prev = pad;
    }
    set_status(app, GamepadStatus::new(ENABLED.load(Ordering::SeqCst), None, false));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_both_report_layouts() {
        let mut ds5 = [0u8; 64];
        ds5[..11].copy_from_slice(&[1, 128, 128, 255, 128, 0, 0, 0, 0x14, 0x03, 0]);
        let p = parse(&ds5, true).unwrap();
        assert!(p.square && p.l1 && p.r1 && !p.cross && p.direction() == Some("down") && p.rx > 0.9);
        let mut ds4 = [0u8; 64];
        ds4[..8].copy_from_slice(&[1, 128, 128, 128, 128, 0x28, 0x04, 1]);
        let p = parse(&ds4, false).unwrap();
        assert!(p.cross && p.l2 && p.ps && p.direction().is_none());
    }
}
