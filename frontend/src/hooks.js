import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Tracks the frame shown by a <video> element. Uses requestVideoFrameCallback where the browser
 * has it: it reports the exact media time of the frame on screen, so the court and the video can't
 * disagree by a frame. Falls back to polling currentTime on animation frames.
 */
export function useVideoFrame(match) {
  const videoRef = useRef(null);
  const [frame, setFrame] = useState(0);

  useEffect(() => {
    if (!match) return undefined;
    const fps = match.source.fps;
    const last = match.frames.length - 1;
    const toFrame = (t) => Math.min(last, Math.max(0, Math.floor(t * fps + 1e-3)));
    let raf;
    let vfc;
    let stopped = false;
    let el = null;

    const viaRaf = () => {
      const v = videoRef.current;
      if (v) setFrame(toFrame(v.currentTime));
      raf = requestAnimationFrame(viaRaf);
    };
    const viaVfc = (_, meta) => {
      if (stopped) return;
      setFrame(toFrame(meta.mediaTime));
      vfc = el.requestVideoFrameCallback(viaVfc);
    };
    const onSeeked = () => videoRef.current && setFrame(toFrame(videoRef.current.currentTime));

    // The <video> may remount (switching feeds), so re-attach whenever the element changes.
    const attach = () => {
      const v = videoRef.current;
      if (v === el) return;
      if (el) { el.removeEventListener('seeked', onSeeked); if (vfc != null && el.cancelVideoFrameCallback) el.cancelVideoFrameCallback(vfc); }
      el = v;
      if (!el) return;
      el.addEventListener('seeked', onSeeked);
      if ('requestVideoFrameCallback' in el) vfc = el.requestVideoFrameCallback(viaVfc);
    };
    const supportsVfc = typeof HTMLVideoElement !== 'undefined' && 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
    const poll = setInterval(attach, 200);
    attach();
    if (!supportsVfc) raf = requestAnimationFrame(viaRaf);
    return () => {
      stopped = true;
      clearInterval(poll);
      cancelAnimationFrame(raf);
      if (el) { el.removeEventListener('seeked', onSeeked); if (vfc != null && el.cancelVideoFrameCallback) el.cancelVideoFrameCallback(vfc); }
    };
  }, [match]);

  const seek = useCallback((f) => {
    if (!videoRef.current || !match) return;
    videoRef.current.currentTime = (f + 0.5) / match.source.fps;
    setFrame(f);
  }, [match]);

  const seekSeconds = useCallback((t) => match && seek(Math.round(t * match.source.fps)), [match, seek]);

  return { videoRef, frame, seek, seekSeconds };
}
