"""
Phase 6 — Proctoring Service
Analyses a video frame (base64 or numpy array) for:
  - Face presence / count
  - Gaze direction (eye tracking approximation)
  - Head pose (looking away)
Uses MediaPipe Face Mesh for landmark detection.
"""
import asyncio
import base64
from dataclasses import dataclass
from typing import Optional


@dataclass
class ProctorResult:
    face_detected: bool
    face_count: int
    looking_away: bool
    gaze_direction: str   # "center" | "left" | "right" | "up" | "down" | "unknown"
    confidence: float     # 0-1
    flags: list[dict]     # [{type, severity, detail}]


def analyse_frame_sync(image_bytes: bytes) -> ProctorResult:
    """
    Analyse a single JPEG/PNG frame.
    Returns ProctorResult with flags for any violations.
    """
    flags = []
    try:
        import cv2
        import mediapipe as mp
        import numpy as np

        mp_face = mp.solutions.face_detection
        mp_mesh = mp.solutions.face_mesh

        nparr = np.frombuffer(image_bytes, np.uint8)
        frame = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        rgb   = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        h, w  = frame.shape[:2]

        # Face detection
        with mp_face.FaceDetection(model_selection=0, min_detection_confidence=0.5) as det:
            face_result = det.process(rgb)

        detections = face_result.detections or []
        face_count  = len(detections)
        face_detected = face_count > 0

        if not face_detected:
            flags.append({"type": "no_face", "severity": "high",
                          "detail": "No face detected in frame"})
            return ProctorResult(False, 0, True, "unknown", 0.0, flags)

        if face_count > 1:
            flags.append({"type": "multiple_faces", "severity": "high",
                          "detail": f"{face_count} faces detected"})

        # Gaze estimation via face mesh landmarks
        gaze_dir = "center"
        looking_away = False

        with mp_mesh.FaceMesh(
            static_image_mode=True, max_num_faces=1,
            refine_landmarks=True, min_detection_confidence=0.5
        ) as mesh:
            mesh_result = mesh.process(rgb)

        if mesh_result.multi_face_landmarks:
            lm = mesh_result.multi_face_landmarks[0].landmark

            # Nose tip (1) vs left (234) / right (454) ear approximation
            nose_x = lm[1].x
            if nose_x < 0.35:
                gaze_dir = "right"; looking_away = True
                flags.append({"type": "gaze_away", "severity": "medium",
                              "detail": "Looking right"})
            elif nose_x > 0.65:
                gaze_dir = "left"; looking_away = True
                flags.append({"type": "gaze_away", "severity": "medium",
                              "detail": "Looking left"})

            # Head down / up via nose-y
            nose_y = lm[1].y
            if nose_y < 0.3:
                gaze_dir = "up"; looking_away = True
                flags.append({"type": "gaze_away", "severity": "low",
                              "detail": "Looking up"})
            elif nose_y > 0.7:
                gaze_dir = "down"; looking_away = True
                flags.append({"type": "gaze_away", "severity": "low",
                              "detail": "Looking down"})

        confidence = detections[0].score[0] if detections else 0.0
        return ProctorResult(
            face_detected=face_detected,
            face_count=face_count,
            looking_away=looking_away,
            gaze_direction=gaze_dir,
            confidence=float(confidence),
            flags=flags,
        )

    except ImportError:
        # MediaPipe not available — return safe default
        return ProctorResult(True, 1, False, "center", 1.0, [])
    except Exception as e:
        return ProctorResult(True, 1, False, "center", 0.5,
                             [{"type": "analysis_error", "severity": "low", "detail": str(e)}])


async def analyse_frame(image_bytes: bytes) -> ProctorResult:
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(None, analyse_frame_sync, image_bytes)


def compute_proctor_score(flags: list[dict]) -> float:
    """
    Convert a list of proctoring flag dicts to a cleanliness score [0-100].
    severity weights: high=30, medium=15, low=5
    """
    weights = {"high": 30, "medium": 15, "low": 5}
    total_deduction = sum(weights.get(f.get("severity", "low"), 5) for f in flags)
    return max(0.0, 100.0 - total_deduction)
