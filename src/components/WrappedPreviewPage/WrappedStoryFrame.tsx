import { useLayoutEffect, useRef, type ReactNode } from 'react';

export function WrappedStoryFrame({ children }: Readonly<{ children: ReactNode }>) {
  const stageRef = useRef<HTMLDivElement>(null);
  const slideRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    const slide = slideRef.current;
    if (!stage || !slide) return;

    const fit = () => {
      if (!stage.clientHeight || !slide.offsetHeight) return;
      const scale = Math.min(1, stage.clientHeight / slide.offsetHeight);
      stage.style.setProperty('--bw-wrapped-story-scale', String(scale));
    };
    fit();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', fit);
      return () => window.removeEventListener('resize', fit);
    }
    const observer = new ResizeObserver(fit);
    observer.observe(stage);
    observer.observe(slide);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={stageRef} className="bw-wrapped-stage">
      <div className="bw-wrapped-fit">
        <section ref={slideRef} className="bw-wrapped-slide">{children}</section>
      </div>
    </div>
  );
}
