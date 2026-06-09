/**
 * Phase 4 — useSTT (Speech-to-Text) hook
 * Uses Web Speech API (browser-native) for real-time transcript.
 * Falls back gracefully if unsupported.
 */
import { useState, useRef, useCallback, useEffect } from "react";

export function useSTT({ onTranscript, language = "en-US" }) {
  const [listening, setListening]     = useState(false);
  const [transcript, setTranscript]   = useState("");
  const [supported, setSupported]     = useState(true);
  const recognitionRef = useRef(null);

  useEffect(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { setSupported(false); return; }

    const recognition = new SR();
    recognition.continuous      = true;
    recognition.interimResults  = true;
    recognition.lang            = language;

    recognition.onresult = (event) => {
      let full = "";
      for (let i = 0; i < event.results.length; i++) {
        full += event.results[i][0].transcript;
      }
      setTranscript(full);
      onTranscript?.(full);
    };

    recognition.onerror = () => setListening(false);
    recognition.onend   = () => setListening(false);
    recognitionRef.current = recognition;

    return () => recognition.abort();
  }, [language, onTranscript]);

  const start = useCallback(() => {
    if (!recognitionRef.current) return;
    setTranscript("");
    recognitionRef.current.start();
    setListening(true);
  }, []);

  const stop = useCallback(() => {
    recognitionRef.current?.stop();
    setListening(false);
  }, []);

  const reset = useCallback(() => {
    stop();
    setTranscript("");
  }, [stop]);

  return { listening, transcript, supported, start, stop, reset };
}
