/**
 * Phase 6 & 7 — useProctor hook
 * Captures webcam frames: proctoring every 5s, emotion every 10s.
 * Detects tab switching via visibilitychange event.
 */
import { useEffect, useRef, useCallback } from "react";
import { api } from "../lib/api";

export function useProctor({
  interviewId,
  questionId,
  videoRef,
  onFlag,
  onStatus,
  enabled = true,
}) {
  const proctorRef = useRef(null);
  const emotionRef = useRef(null);
  const frameCount = useRef(0);
  const canvasRef = useRef(document.createElement("canvas"));

  const captureFrame = useCallback(async () => {
    if (!videoRef?.current || !enabled || !interviewId || interviewId === "pending") return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth || 320;
    canvas.height = video.videoHeight || 240;
    canvas.getContext("2d").drawImage(video, 0, 0);

    frameCount.current += 1;
    const isEmotionFrame = frameCount.current % 2 === 0;

    canvas.toBlob(async (blob) => {
      if (!blob) return;
      try {
        const fd = new FormData();
        fd.append("file", blob, "frame.jpg");

        if (isEmotionFrame && questionId) {
          const { data } = await api.post(
            `/api/scoring/emotion-frame?interview_id=${interviewId}&question_id=${questionId}`,
            fd
          );
          onStatus?.({ emotion: data.dominant, confidence: data.confidence_score });
        } else {
          const { data } = await api.post(
            `/api/scoring/proctor-frame?interview_id=${interviewId}`,
            fd
          );
          onStatus?.({
            faceDetected: data.face_detected,
            lookingAway: data.looking_away,
          });
          if (data.flags_added > 0) onFlag?.(data);
        }
      } catch {}
    }, "image/jpeg", 0.7);
  }, [interviewId, questionId, videoRef, enabled, onFlag, onStatus]);

  useEffect(() => {
    if (!enabled) return;
    proctorRef.current = setInterval(captureFrame, 5000);

    const handleVisibility = () => {
      if (document.hidden) {
        onFlag?.({ type: "tab_switch", severity: "high", detail: "Candidate switched tab" });
        api.post(`/api/interviews/${interviewId}/flag`, null, {
          params: { flag_type: "tab_switch", severity: "high" },
        }).catch(() => {});
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      clearInterval(proctorRef.current);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [enabled, captureFrame, interviewId, onFlag]);
}
