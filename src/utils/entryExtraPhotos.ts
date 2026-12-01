import { supabase } from '../lib/supabaseClient';

const BUCKET = 'entry-extra-photos';
export const MAX_EXTRA_PHOTOS = 3;

export type ExtraPhoto = { path: string; file?: File };

export async function signExtraPhoto(path: string) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 300);
  if (error) throw error;
  return data.signedUrl;
}

export async function removeExtraPhotos(paths: string[]) {
  if (!paths.length) return;
  try {
    const { error } = await supabase.storage.from(BUCKET).remove(paths);
    if (error) throw error;
  } catch (error) {
    console.error('Error removing extra entry photos', error);
  }
}

export async function uploadExtraPhotos(photos: ExtraPhoto[], savedPaths: string[], uploaded: string[]) {
  for (const { path, file } of photos) {
    if (!file || savedPaths.includes(path)) continue;
    const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
      contentType: 'image/jpeg',
      upsert: false,
    });
    if (error) throw error;
    uploaded.push(path);
  }
}
