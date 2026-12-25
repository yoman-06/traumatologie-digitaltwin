import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from hybrid.control import Z, axes, fracture, valid  # noqa: E402
from hybrid.station import Station  # noqa: E402


class Fake(Station):
    def __init__(self):
        super().__init__(None)
        self.phase = "HOME"
        self.q = Z.copy()
        self.armed = True
        self.a = np.random.default_rng(3).normal(size=(28, 5))

    def set(self, text):
        pass

    def send(self, q, arm=False):
        assert valid(q)
        self.q = q.copy()

    def measure(self, n=2):
        x = np.zeros((2, 2, 7, 2))
        x[:, 1] = (self.a @ self.q[axes]).reshape(2, 7, 2)
        return x


def test_identification_and_alignment_converge():
    s = Fake()
    s.ref = s.measure()
    s.calib()
    assert np.allclose(s.a, s.J)
    for pct in (30, 60, 85, 98):
        for _ in range(12):
            s.q = fracture(pct)
            s.phase = "FRACTURE"
            s.align(True)
            assert s.phase.startswith("ALIGNÉ")
    assert "onnxruntime" not in sys.modules


def test_envelope_rejects_unsafe_poses():
    unsafe = [
        np.array([8.0, 0, 0, 0, 0, 0]),       # X hors course
        np.array([0, 0, 0, 0, 0, 4.0]),       # yaw hors plage
        np.array([-1, 0.8, 0, 0, 0, 0]),      # X négatif avec jeu latéral
        np.array([0, 0, 0, 0, 0, np.nan]),    # non fini
    ]
    assert all(not valid(q) for q in unsafe)


class FakeCameras:
    devices = {"TOP": "top", "SIDE": "side", "ESP": "esp"}

    def __init__(self):
        self.status = ["ok", "ok"]

    def start(self):
        pass

    def stop(self):
        pass

    def live(self):
        return True


class FakePort:
    def __init__(self):
        self.written = []
        self.responses = iter([b"ACK\r\n", b"DONE 0.0000 0.0000 0.0000 0.0000 0.0000 0.0000\r\n"])

    def write(self, data):
        self.written.append(data.decode())

    def readline(self):
        return next(self.responses, b"")


def test_serial_arm_protocol():
    import time
    s = Station(FakeCameras())
    s.beat = time.monotonic()
    s.port = FakePort()
    s.send(Z, arm=True)
    assert s.armed and s.q is not None and np.allclose(s.q, Z)
    assert s.port.written[0] == "arm\n"


def test_visual_pose_and_live_plan():
    from hybrid import cad
    s = Fake()
    s.ref = s.measure()
    s.J = s.a
    q = np.array([3.5, 1.8, 1.0, 0, 0.35, -0.8])
    m = np.zeros((2, 2, 7, 2))
    m[:, 1] = (s.a @ q[axes]).reshape(2, 7, 2)
    s.q = np.zeros(6)
    s.update_visual_pose(m)
    assert np.allclose(s.visual_q, q, atol=0.02)
    assert np.allclose(s.bone_offset, q, atol=0.02)
    plan = cad.build_live_plan([3.5, 0, 0, 0, 0, 0], [0] * 6)
    assert plan["initial_transforms"]["T02"][0][3] == pytest.approx(0.0035, abs=1e-9)
    assert plan["steps"][0]["transforms"]["T02"][0][3] == pytest.approx(0.0, abs=1e-9)
    assert plan["platform_target_pose_mm_deg"]["x"] == pytest.approx(-152.0, abs=1e-6)
    assert plan["random_fracture"] is False
    plan = cad.build_live_plan([0] * 6, [3.5, 0, 0, 0, 0, 0])
    assert plan["platform_target_pose_mm_deg"]["x"] == pytest.approx(-155.5, abs=1e-6)
    assert plan["initial_gap_mm"] > plan["final_gap_mm"]
