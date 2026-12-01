import { useEffect, useRef, useState, type ReactNode } from 'react';
import ChevronLeftRounded from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import { useTranslation } from 'react-i18next';
import { ExtraPhotoImage } from '../common/ExtraPhotoImage';
import './PostPhotoGallery.css';

type Props = {
  cover: ReactNode;
  paths: string[];
  alt: string;
  onOpen: (url: string) => void;
};

export function PostPhotoGallery({ cover, paths, alt, onOpen }: Props) {
  const { t, i18n } = useTranslation();
  const track = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [index, setIndex] = useState(0);
  const [controlsVisible, setControlsVisible] = useState(false);
  const [preload, setPreload] = useState(false);
  const count = paths.length + Number(Boolean(cover));
  const format = new Intl.NumberFormat(i18n?.language);

  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    const element = track.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      setPreload(true);
      observer.disconnect();
    }, { rootMargin: '200px 0px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const revealControls = () => {
    if (count < 2) return;
    setControlsVisible(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setControlsVisible(false), 1400);
  };

  const goTo = (target: number) => {
    const element = track.current;
    if (!element || target < 0 || target >= count) return;
    revealControls();
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    element.scrollTo({ left: target * element.clientWidth, behavior: reducedMotion ? 'instant' : 'smooth' });
  };

  return (
    <div className={`bw-post-gallery${controlsVisible ? ' is-showing-controls' : ''}`}
      role="group" aria-label={t('addEntry.photoLabel')}
      tabIndex={count > 1 ? 0 : undefined}
      onPointerEnter={revealControls}
      onPointerMove={(event) => {
        if (event.pointerType === 'mouse') revealControls();
      }}
      onKeyDown={(event) => {
        if (count < 2 || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
        event.preventDefault();
        if (track.current?.contains(event.target as Node)) {
          event.currentTarget.focus({ preventScroll: true });
        }
        goTo(index + (event.key === 'ArrowRight' ? 1 : -1));
      }}>
      <div ref={track} className="bw-post-gallery-track"
        onScroll={(event) => {
          const { scrollLeft, clientWidth } = event.currentTarget;
          if (!clientWidth) return;
          setIndex(Math.max(0, Math.min(count - 1, Math.round(scrollLeft / clientWidth))));
          revealControls();
        }}>
        {cover && <div className="bw-post-gallery-slide" inert={index !== 0}>{cover}</div>}
        {paths.map((path, offset) => {
          const slide = offset + Number(Boolean(cover));
          return (
            <div className="bw-post-gallery-slide" key={path} inert={index !== slide}>
              <ExtraPhotoImage path={path} alt={alt} active={index === slide} preload={preload} onOpen={onOpen} />
            </div>
          );
        })}
      </div>
      {count > 1 && (
        <>
          <span className="bw-post-gallery-counter"
            aria-live="polite">{format.format(index + 1)}/{format.format(count)}</span>
          <button type="button" className="bw-post-gallery-arrow is-previous"
            aria-label={t('addEntry.previousPhoto')} aria-disabled={index === 0}
            onClick={() => goTo(index - 1)}>
            <ChevronLeftRounded />
          </button>
          <button type="button" className="bw-post-gallery-arrow is-next"
            aria-label={t('addEntry.nextPhoto')} aria-disabled={index === count - 1}
            onClick={() => goTo(index + 1)}>
            <ChevronRightRounded />
          </button>
          <div className="bw-post-gallery-dots" aria-hidden="true">
            {Array.from({ length: count }, (_, slide) => (
              <span key={slide} className={slide === index ? 'is-active' : undefined} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
