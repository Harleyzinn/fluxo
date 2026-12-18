#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    fluxo_installer::run(fluxo_installer::Mode::Uninstall, &[]);
}
