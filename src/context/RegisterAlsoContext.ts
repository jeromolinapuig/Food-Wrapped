import { createContext } from 'react';
import type { Session } from '@supabase/supabase-js';

// Allows all social feeds to use the signed-in creation wizard without passing
// authentication and theme through every page that renders them.
export const RegisterAlsoContext = createContext<{
  session: Session;
  theme: 'light' | 'dark';
} | null>(null);
