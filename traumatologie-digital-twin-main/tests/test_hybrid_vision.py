import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from hybrid.vision import decode, features, letterbox  # noqa: E402


def fake(kind, n):
    raw = np.zeros((1, n, 3), np.float32)
    raw[0, :4] = [[220, 540, 220], [380] * 3, [150] * 3, [60] * 3]
    raw[0, 4] = [.9, .9 if kind == "seg" else 0, .55]
    if kind == "seg":
        raw[0, 7:] = 1
        return [raw, np.ones((1, 32, 192, 192), np.float32)]
    raw[0, 5, 1] = .95
    for j in range(7):
        raw[0, 6 + 3 * j:9 + 3 * j] = [[220 + j, 540 + j, 220 + j], [380] * 3, [.9] * 3]
    return [raw]


def meta():
    _, m = letterbox(np.zeros((540, 960, 3), np.uint8))
    return m


def test_decode_pairing_and_rejections():
    s = decode("seg", fake("seg", 39), meta())
    p = decode("pose", fake("pose", 27), meta())
    assert features(s, p, 0).shape == (2, 7, 2)
    for a, b, c in [(s, p, 1), (s[:1], p, 0), (s, [p[0], p[0]], 0)]:
        try:
            features(a, b, c)
        except ValueError:
            continue
        raise AssertionError("association invalide acceptée")
    assert "onnxruntime" not in sys.modules


def test_letterbox_keeps_aspect_and_maps_back():
    img = np.zeros((480, 640, 3), np.uint8)
    canvas, m = letterbox(img)
    assert canvas.shape == (768, 768, 3)
    assert m["scale"] == 768 / 640
    assert m["nw"] == 768 and m["nh"] == 576
    assert m["py"] == 96
    assert canvas[0, 0].tolist() == [114, 114, 114]
