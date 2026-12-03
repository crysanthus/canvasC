import { useEffect, useRef, useState } from 'react';
import { CanvasMiddleware, type EngineSnapshot } from '../engine';

export function useCanvasEngine() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<CanvasMiddleware | null>(null);

  if (!engineRef.current) {
    engineRef.current = new CanvasMiddleware();
  }

  const [snapshot, setSnapshot] = useState<EngineSnapshot>(() =>
    engineRef.current!.getSnapshot()
  );

  useEffect(() => {
    const engine = engineRef.current!;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const unsub = engine.on('change', (next) => {
      setSnapshot(next);
    });

    engine.mount(canvas);
    void engine.load().then((loaded) => {
      if (!loaded) {
        engine.zoomToFit(72);
      }
      setSnapshot(engine.getSnapshot());
    });

    return () => {
      unsub();
      engine.destroy();
    };
  }, []);

  return {
    canvasRef,
    engine: engineRef.current,
    snapshot,
  };
}
