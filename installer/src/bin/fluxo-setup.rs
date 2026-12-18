#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

static PAYLOAD: &[u8] = include_bytes!(env!("FLUXO_PAYLOAD_PATH"));

fn main() {
    fluxo_installer::run(fluxo_installer::Mode::Install, PAYLOAD);
}
