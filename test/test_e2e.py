"""Suite de pruebas End-to-End (EDT 5.2 — Alejandro Luna Hoyos).

Verifica:
1. Decodificador de tramas BLE de la bascula ONE PIXEL (0xC0).
2. Servidor HTTP local (server.py) y disponibilidad de todos los modulos web/js.
3. Endpoint /api/status y estructura base del proyecto PlatformIO.
"""

import json
from pathlib import Path
import subprocess
import sys
import time
import unittest
import urllib.request

ROOT = Path(__file__).resolve().parent.parent


def decode_one_pixel_frame(raw_bytes: bytes) -> dict:
    """Replica en Python la logica de tryDecodeOnePixelScale de ble_bridge.cpp."""
    if len(raw_bytes) < 15 or raw_bytes[0] != 0xC0 or raw_bytes[6] != 0x0A or raw_bytes[7] != 0x01:
        raise ValueError("Trama BLE invalida")
    raw_weight = (raw_bytes[2] << 8) | raw_bytes[3]
    raw_imp = (raw_bytes[4] << 8) | raw_bytes[5]
    return {
        "seq": raw_bytes[1],
        "weight_kg": raw_weight / 100.0,
        "impedance_ohm": raw_imp / 10.0,
        "stable": bool(raw_bytes[8] & 0x01),
    }


class TestBasculaE2E(unittest.TestCase):
    def test_decode_one_pixel_stable_frame(self):
        # Trama real capturada de la bascula ONE PIXEL: 68.15 kg, 600.0 ohm, estable
        frame = bytes.fromhex("C0 27 1A 9F 17 70 0A 01 25 F8 8F C8 17 F6 B5")
        decoded = decode_one_pixel_frame(frame)
        self.assertAlmostEqual(decoded["weight_kg"], 68.15, places=2)
        self.assertAlmostEqual(decoded["impedance_ohm"], 600.0, places=1)
        self.assertTrue(decoded["stable"])

    def test_decode_one_pixel_live_frame(self):
        frame = bytes.fromhex("C0 0E 1A 54 00 00 0A 01 24 F8 8F C8 17 F6 B5")
        decoded = decode_one_pixel_frame(frame)
        self.assertAlmostEqual(decoded["weight_kg"], 67.40, places=2)
        self.assertFalse(decoded["stable"])

    def test_firmware_modules_exist(self):
        for rel in [
            "platformio.ini",
            "include/scale_metrics.h",
            "include/ble_bridge.h",
            "src/scale_metrics.cpp",
            "src/ble_bridge.cpp",
            "src/main.cpp",
        ]:
            self.assertTrue((ROOT / rel).exists(), f"Falta archivo: {rel}")

    def test_web_server_and_modules(self):
        proc = subprocess.Popen(
            [sys.executable, str(ROOT / "server.py")],
            cwd=str(ROOT),
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        try:
            time.sleep(1.5)
            paths = [
                "/",
                "/styles.css",
                "/js/storage.js",
                "/js/prompts.js",
                "/js/charts.js",
                "/js/ble-client.js",
                "/js/gemini.js",
                "/js/main.js",
            ]
            for path in paths:
                with urllib.request.urlopen(f"http://127.0.0.1:8080{path}", timeout=5) as resp:
                    self.assertEqual(resp.status, 200, f"Error HTTP en {path}")

            with urllib.request.urlopen("http://127.0.0.1:8080/api/status", timeout=5) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                self.assertTrue(data["ok"])
        finally:
            proc.terminate()
            proc.wait(timeout=5)


if __name__ == "__main__":
    unittest.main(verbosity=2)
