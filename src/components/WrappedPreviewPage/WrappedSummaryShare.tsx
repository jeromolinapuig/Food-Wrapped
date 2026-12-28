import { useEffect, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { captureWrappedSummary } from '../../utils/captureWrappedSummary';
import { downloadImageFile, shareImageFile } from '../../utils/imageSharing';
import { isNativeApp } from '../../lib/platform';
import { LoadingSpinner } from '../common/LoadingSpinner';

type Props = { pageRef: RefObject<HTMLElement | null>; year: number };

export function WrappedSummaryShare({ pageRef, year }: Readonly<Props>) {
  const { t } = useTranslation();
  const [image, setImage] = useState<Blob | 'error' | null>(null);
  const [retry, setRetry] = useState(0);
  const [sharing, setSharing] = useState(false);
  const [shareFailed, setShareFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      if (!pageRef.current) return;
      void captureWrappedSummary(pageRef.current).then(
        (blob) => { if (!cancelled) setImage(blob); },
        () => { if (!cancelled) setImage('error'); },
      );
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pageRef, retry, year]);

  const handleShare = async () => {
    if (!image || sharing) return;
    if (image === 'error') {
      setImage(null);
      setRetry((value) => value + 1);
      return;
    }

    const fileName = `burger-wrapped-${year}.png`;
    setShareFailed(false);
    setSharing(true);
    try {
      if (await shareImageFile(image, fileName)) return;
      downloadImageFile(image, fileName);
    } catch (error) {
      if (isNativeApp()) {
        setShareFailed(true);
      } else if (!(error instanceof DOMException && error.name === 'AbortError')) {
        downloadImageFile(image, fileName);
      }
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="bw-wrapped-share" data-html2canvas-ignore>
      {image === 'error' && <span role="alert">{t('wrapped.shareError')}</span>}
      {shareFailed && <span role="alert">{t('common.shareError')}</span>}
      <button type="button" className="bw-btn bw-wrapped-share-button" disabled={!image || sharing}
        aria-label={image === 'error' ? t('burgerCatalog.retry') : t('wrapped.shareSummary')}
        onClick={() => void handleShare()}>
        {!image || sharing ? <LoadingSpinner inline label={t('wrapped.shareSummary')} />
          : t(image === 'error' ? 'burgerCatalog.retry' : 'wrapped.shareSummary')}
      </button>
    </div>
  );
}
