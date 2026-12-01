import { useEffect, useRef, useState } from 'react';
import OpenInFull from '@mui/icons-material/OpenInFull';
import { useTranslation } from 'react-i18next';
import { signExtraPhoto } from '../../utils/entryExtraPhotos';
import { LoadingSpinner } from './LoadingSpinner';

type Props = {
  path: string;
  active?: boolean;
  preload?: boolean;
  onOpen?: (url: string) => void;
  alt: string;
};

export function LocalExtraPhotoImage({ file, alt }: { file: File; alt: string }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const url = URL.createObjectURL(file);
    element.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return <img ref={ref} alt={alt} />;
}

export function ExtraPhotoImage({ path, active = true, preload = false, onOpen, alt }: Props) {
  const { t } = useTranslation();
  const [result, setResult] = useState<{ url: string | null; requestedAt: number }>();
  const [retry, setRetry] = useState(0);
  const shouldLoad = active || preload;

  useEffect(() => {
    if (!shouldLoad) return;
    let cancelled = false;
    const requestedAt = Date.now();
    void signExtraPhoto(path).then(
      (url) => { if (!cancelled) setResult({ url, requestedAt }); },
      () => { if (!cancelled) setResult({ url: null, requestedAt }); },
    );
    return () => { cancelled = true; };
  }, [path, retry, shouldLoad]);

  if (result?.url) {
    const { url, requestedAt } = result;
    const image = (
      <img src={url} alt={alt} loading="eager" fetchPriority={active ? 'auto' : 'low'}
        onError={() => setResult({ url: null, requestedAt })} draggable={false} />
    );
    return onOpen ? (
      <button type="button" className="bw-feed-photo" aria-label={t('common.viewPhoto')}
        onClick={() => {
          if (Date.now() - requestedAt < 240_000) onOpen(url);
          else void signExtraPhoto(path).then((freshUrl) => {
            setResult({ url: freshUrl, requestedAt: Date.now() });
            onOpen(freshUrl);
          }, () => setResult({ url: null, requestedAt: Date.now() }));
        }}>
        {image}
        <span className="bw-feed-photo-affordance" aria-hidden="true"><OpenInFull fontSize="small" /></span>
      </button>
    ) : image;
  }

  if (result) {
    return active ? <button type="button" className="bw-btn bw-btn-ghost" onClick={() => {
      setResult(undefined);
      setRetry((value) => value + 1);
    }}>{t('burgerCatalog.retry')}</button> : null;
  }

  return active ? <LoadingSpinner label={t('addEntry.processingPhoto')} /> : null;
}
