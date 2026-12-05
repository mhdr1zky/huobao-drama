"""Measure visible lip opening against the clean voice track for one shot."""

import argparse
import json
import wave

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks.python import BaseOptions, vision


def mouth_series(video_path, model_path):
    capture = cv2.VideoCapture(video_path)
    fps = capture.get(cv2.CAP_PROP_FPS)
    if not capture.isOpened() or not fps:
        raise ValueError("Video tidak dapat dibaca.")
    openings = []
    options = vision.FaceLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=model_path),
        num_faces=3,
        running_mode=vision.RunningMode.IMAGE,
    )
    try:
        with vision.FaceLandmarker.create_from_options(options) as detector:
            while True:
                available, frame = capture.read()
                if not available:
                    break
                rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                result = detector.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb))
                if not result.face_landmarks:
                    openings.append(float("nan"))
                    continue
                face = max(result.face_landmarks, key=lambda marks: abs(marks[152].y - marks[10].y))
                height = max(abs(face[152].y - face[10].y), 1e-6)
                openings.append(abs(face[14].y - face[13].y) / height)
    finally:
        capture.release()
    return np.asarray(openings, dtype=float), fps


def measure(openings, fps, wav_path):
    with wave.open(wav_path, "rb") as source:
        rate = source.getframerate()
        pcm = np.frombuffer(source.readframes(source.getnframes()), dtype="<i2").astype(float)
    size = len(openings)
    starts = np.round(np.arange(size + 1) * rate / fps).astype(int)
    if size < 12 or len(pcm) < starts[-2]:
        raise ValueError("Trek dialog bersih terlalu pendek untuk shot.")
    pcm = np.pad(pcm, (0, max(0, starts[-1] - len(pcm))))
    energy = np.asarray([np.mean(pcm[start:end] ** 2) for start, end in zip(starts, starts[1:])])
    level = 10 * np.log10(energy + 1)
    visible = np.isfinite(openings)
    if np.count_nonzero(visible) < 12 or level.max() < 20:
        raise ValueError("Wajah atau suara penutur tidak cukup jelas untuk diukur.")
    speech = level > level.max() - 25

    def correlation(lag):
        mouth = openings[max(0, lag):size + min(0, lag)]
        sound = level[max(0, -lag):size - max(0, lag)]
        valid = np.isfinite(mouth)
        if valid.sum() < 12 or np.std(mouth[valid]) == 0 or np.std(sound[valid]) == 0:
            return None
        return float(np.corrcoef(mouth[valid], sound[valid])[0, 1])

    def mean(mask):
        values = openings[mask & visible]
        return round(float(values.mean()), 4) if values.size else None

    scores = [(lag, correlation(lag)) for lag in range(-12, 13)]
    best = max((entry for entry in scores if entry[1] is not None), key=lambda entry: entry[1], default=None)
    at_zero = correlation(0)
    return {
        "fps": fps, "frames": size, "faceCoverage": round(float(visible.mean()), 3),
        "speakingOpening": mean(speech), "silentOpening": mean(~speech),
        "correlation": round(at_zero, 3) if at_zero is not None else None,
        "bestLagFrames": best[0] if best else None,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("video")
    parser.add_argument("clean_wav")
    parser.add_argument("model")
    args = parser.parse_args()
    print(json.dumps(measure(*mouth_series(args.video, args.model), args.clean_wav), allow_nan=False))
