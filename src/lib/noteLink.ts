import { supabase } from '@/integrations/supabase/client';

export const BUCKET = 'notes-pdfs';

/** Note PDFs are in a private folder, so opening one needs a link from Supabase. It works for one hour. */
export async function noteLink(url: string): Promise<string | null> {
    const path = url.split(`/object/public/${BUCKET}/`)[1];
    if (!path) return url;
    const { data } = await supabase.storage.from(BUCKET).createSignedUrl(decodeURIComponent(path), 3600);
    return data?.signedUrl ?? null;
}
