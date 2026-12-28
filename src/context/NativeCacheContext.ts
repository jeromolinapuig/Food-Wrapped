import { createContext, useContext } from 'react';
import type { NativeCache } from '../lib/nativeCache';

export const NativeCacheContext = createContext<NativeCache | null>(null);
export const useNativeCache = () => useContext(NativeCacheContext);
