// Sem janela de console extra no Windows (no Linux não faz diferença).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    estoa_lib::run()
}
