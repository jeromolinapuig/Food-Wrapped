import { useState, type ComponentPropsWithoutRef } from 'react';
import { useNativeCache } from '../../context/NativeCacheContext';
import type { ImageKind } from '../../lib/nativeCache';

type Props = ComponentPropsWithoutRef<'img'> & { src: string; kind: ImageKind; allowForeign?: boolean };

export function CachedImage({ src, kind, allowForeign = false, onError, onLoad, ...props }: Props) {
  const cache = useNativeCache();
  const local = cache?.getImage(src, kind, allowForeign);
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const cachedSource = local && local !== failedSource ? local : null;

  return <img {...props} src={cachedSource ?? src}
    onError={event => {
      if (cachedSource && cache) {
        cache.invalidateImage(src, cachedSource);
        setFailedSource(cachedSource);
      } else onError?.(event);
    }}
    onLoad={event => {
      void cache?.rememberImage(src, kind, allowForeign);
      onLoad?.(event);
    }} />;
}
