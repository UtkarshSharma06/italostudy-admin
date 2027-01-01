import { useEffect, useState } from 'react';
import { CheckCircle2, Link2, Loader2, TriangleAlert } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { BUCKET, noteLink, PRIVATE_FOLDER } from '@/lib/noteLink';

const db = supabase as any;
const MARK = `/object/public/${BUCKET}/`;
const old = (url: string) => url.includes(MARK) && !url.includes(`${MARK}${PRIVATE_FOLDER}/`);

/**
 * Notes uploaded while the folder was public can still be open at their old address, because copies were saved by
 * Supabase's delivery network. This gives every one of them a new address and deletes the old file, which also ends
 * the saved copy. It can be stopped and started again at any point, and it disappears when nothing is left to do.
 */
export default function NotesNewLinks({ onDone }: { onDone?: () => void }) {
    const [todo, setTodo] = useState<string[]>([]);
    const [total, setTotal] = useState(0);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const load = async (): Promise<string[]> => {
        const { data, error: e } = await db.from('pdf_materials').select('pdf_url');
        if (e) throw e;
        return [...new Set<string>((data as { pdf_url: string }[]).map((m) => m.pdf_url).filter((u) => u && old(u)))];
    };
    useEffect(() => { load().then(setTodo).catch(() => setTodo([])); }, []);

    const renew = async (url: string) => {
        const files = supabase.storage.from(BUCKET);
        const from = decodeURIComponent(url.split(MARK)[1]);
        const parts = from.split('/');
        const to = [PRIVATE_FOLDER, parts.length > 1 ? parts[0] : 'notes', crypto.randomUUID(), parts[parts.length - 1]].join('/');
        const { error: copyError } = await files.copy(from, to);
        if (copyError) throw copyError;
        const next = files.getPublicUrl(to).data.publicUrl;
        // Students get the new address only once the new file really opens.
        const link = await noteLink(next);
        const opens = link && await fetch(link, { cache: 'no-store', headers: { Range: 'bytes=0-99' } }).then((r) => r.ok).catch(() => false);
        const { data: changed, error: saveError } = opens ? await db.from('pdf_materials').update({ pdf_url: next }).eq('pdf_url', url).select('id') : { data: null, error: null };
        if (!opens || saveError || !changed?.length) {
            await files.remove([to]);
            throw new Error(saveError?.message ?? (opens ? 'The new address could not be saved.' : 'The copied file did not open.'));
        }
        for (let i = 0; i < 3; i++) {
            const { data: gone } = await files.remove([from]);
            if (gone?.length) return;
        }
        throw new Error(`The file has its new address, but the old one is still there. Delete it by hand in Supabase Storage: ${BUCKET}/${from}`);
    };

    const run = async () => {
        setBusy(true);
        setError('');
        try {
            const list = await load();
            setTodo(list);
            setTotal(list.length);
            for (let i = 0; i < list.length; i++) {
                await renew(list[i]);
                setTodo(list.slice(i + 1));
            }
        } catch (e: any) {
            setError(e.message);
            load().then(setTodo).catch(() => undefined);
        } finally {
            setBusy(false);
            onDone?.();
        }
    };

    if (!todo.length && !total && !error) return null;
    return (
        <section aria-label="New links for old notes" className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-sm">
            {!todo.length && !busy && !error ? (
                <p role="status" className="flex items-center gap-2 font-medium text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="w-5 h-5" />Done. All {total} files have new links.</p>
            ) : (
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <p className="text-slate-600 dark:text-slate-300 max-w-2xl"><b className="text-slate-900 dark:text-white">{todo.length} files still have a link from before the notes were locked.</b> Give them new links so the old ones stop working. Students keep their notes. Leave this page open until it's finished.</p>
                    <Button onClick={run} disabled={busy} className="shrink-0">
                        {busy ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />{todo.length} left</> : <><Link2 className="w-4 h-4 mr-2" />Give {todo.length} files new links</>}
                    </Button>
                </div>
            )}
            {error && <p role="alert" className="flex gap-2 text-rose-700 dark:text-rose-300"><TriangleAlert className="w-5 h-5 shrink-0" /><span>{error} Press the button to go on with the rest.</span></p>}
        </section>
    );
}
