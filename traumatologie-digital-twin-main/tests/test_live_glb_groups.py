"""Groupes GLB attendus par la synchronisation temps réel (sans WebGL)."""
from __future__ import annotations

import json
import struct
from pathlib import Path

MODEL = Path(__file__).resolve().parents[1] / "public" / "models" / "ORTHOALIGN_AI_P6_Hexapode_Fixe_XZ_optimized.glb"


def glb_node_names() -> set[str]:
    data = MODEL.read_bytes()
    magic, version, length = struct.unpack("<4sII", data[:12])
    assert magic == b"glTF" and version == 2
    offset = 12
    while offset < length:
        chunk_length, chunk_type = struct.unpack("<I4s", data[offset:offset + 8])
        chunk = data[offset + 8:offset + 8 + chunk_length]
        offset += 8 + chunk_length
        if chunk_type == b"JSON":
            document = json.loads(chunk)
            return {node.get("name", "") for node in document.get("nodes", [])}
    raise AssertionError("chunk JSON absent")


def test_required_mechanical_groups_exist():
    names = glb_node_names()
    required = [
        # T01 et chariot
        "T01", "P04", "P25", "P26", "P27", "S54", "P07_chariot",
        "Palonnier_translation", "P06",
        # T02 et plateforme
        "T02", "P11", "P28", "P29", "S55",
        "P12_ancrage_1", "P13_mobile_1",
        # Six actionneurs
        "Palonnier_Stewart_1", "Palonnier_Stewart_6",
        "P13_base_1", "P14_bielle_1", "P15_bielle_1",
    ]
    missing = [name for name in required if name not in names]
    assert missing == [], f"groupes manquants : {missing}"


def test_room_and_maquette_glb_are_present():
    public = MODEL.parent
    assert MODEL.is_file() and MODEL.stat().st_size > 1_000_000
    room = public / "ORTHOALIGN_AI_ROOM.glb"
    assert room.is_file() and room.stat().st_size > 1_000_000
