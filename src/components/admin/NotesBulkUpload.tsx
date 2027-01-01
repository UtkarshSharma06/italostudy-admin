import { useRef, useState } from 'react';
import { CheckCircle2, Files, Loader2, TriangleAlert } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { BUCKET, noteLink, PRIVATE_FOLDER } from '@/lib/noteLink';
import { isNew, matchChapters, pdfTitle, withSyllabus, type NoteChapter } from '@/lib/notesUpload';

const db = supabase as any;
const MAX_MB = 20;

interface Exam { id: string; name: string; slug: string }
interface Subject { id: string; title: string; position: number | null }
interface Row { file: File; title: string; targets: string[]; url?: string; problem?: string }

const key = (chapterId: string, title: string) => `${chapterId}|${title.trim().toLowerCase()}`;

/** Saves the PDF in Supabase Storage. The random part of the name keeps two files with the same name apart. */
async function store(file: File, examSlug: string): Promise<string> {
    const name = file.name.toLowerCase().replace(/\.pdf$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'notes';
    const path = `${PRIVATE_FOLDER}/${examSlug}/${crypto.randomUUID()}/${name}.pdf`;
    const files = supabase.storage.from(BUCKET);
    const { error } = await files.upload(path, file, { contentType: 'application/pdf', cacheControl: '31536000' });
    if (error) {
        if (/bucket not found/i.test(error.message)) throw new Error('The storage for notes does not exist yet. Run supabase/notes-storage.sql once in the Supabase SQL editor, then press Upload again.');
        if (/row-level security/i.test(error.message)) throw new Error('Supabase did not allow the upload. Run supabase/notes-storage.sql in the Supabase SQL editor and check that your account has the role admin.');
        throw new Error(error.message);
    }
    return files.getPublicUrl(path).data.publicUrl;
}

/** The first file is opened once before anything is added. Note PDFs are private, so that needs a short-lived link. */
async function checkOpens(url: string) {
    const link = await noteLink(url);
    const ok = link && await fetch(link, { cache: 'no-store', headers: { Range: 'bytes=0-99' } }).then((r) => r.ok).catch(() => false);
    if (!ok) throw new Error('The file was saved, but it cannot be opened. Run supabase/notes-storage.sql in the Supabase SQL editor, then press Upload again.');
}

/** Uploads many PDFs at once and adds each one to the chapter its title belongs to. */
export default function NotesBulkUpload({ exam, onDone }: { exam?: Exam; onDone?: () => void }) {
    const input = useRef<HTMLInputElement>(null);
    const [open, setOpen] = useState(false);
    const [chapters, setChapters] = useState<NoteChapter[]>([]);
    const [subjects, setSubjects] = useState<Subject[]>([]);
    const [taken, setTaken] = useState<Set<string>>(new Set());
    const [next, setNext] = useState<Record<string, number>>({});
    const [rows, setRows] = useState<Row[]>([]);
    const [free, setFree] = useState(false);
    const [busy, setBusy] = useState<'reading' | 'saving' | null>(null);
    const [error, setError] = useState('');
    const [added, setAdded] = useState(0);

    const reset = () => { setRows([]); setError(''); setAdded(0); };

    /** The chapters of the exam and what is already in them. */
    const loadExam = async () => {
        const { data: subs, error: e1 } = await db.from('pdf_subjects').select('id, title, position').eq('exam_model_id', exam!.id).order('position');
        if (e1) throw e1;
        const { data: chaps, error: e2 } = await db.from('pdf_chapters').select('id, title, position, subject_id').in('subject_id', subs.map((s: any) => s.id)).order('position');
        if (e2) throw e2;
        const { data: mats, error: e3 } = await db.from('pdf_materials').select('title, position, chapter_id').in('chapter_id', chaps.map((c: any) => c.id));
        if (e3) throw e3;
        const { data: info, error: e4 } = await db.from('exams').select('syllabus, sections').eq('id', exam!.id).maybeSingle();
        if (e4) throw e4;
        const saved: NoteChapter[] = subs.flatMap((s: any) => chaps.filter((c: any) => c.subject_id === s.id).map((c: any) => ({ id: c.id, title: c.title.trim(), subject: s.title.trim() })));
        const list = withSyllabus(info?.syllabus, info?.sections, saved, subs.map((s: any) => s.title));
        if (!list.length) throw new Error(`${exam!.name} has no chapters yet. Add them first.`);
        setSubjects(subs);
        const positions: Record<string, number> = {};
        mats.forEach((m: any) => { positions[m.chapter_id] = Math.max(positions[m.chapter_id] ?? 0, (m.position ?? 0) + 1); });
        setChapters(list);
        setNext(positions);
        setTaken(new Set(mats.map((m: any) => key(m.chapter_id, m.title))));
        return list;
    };

    const pick = async (files: FileList | null) => {
        if (!files?.length || !exam) return;
        reset();
        setBusy('reading');
        try {
            const list = await loadExam();
            const pdfs = [...files].filter((f) => /\.pdf$/i.test(f.name)).sort((a, b) => a.name.localeCompare(b.name));
            if (!pdfs.length) throw new Error('Choose PDF files.');
            setRows(await Promise.all(pdfs.map(async (file) => {
                const title = pdfTitle(file.name, new TextDecoder('latin1').decode(await file.arrayBuffer()));
                const targets = matchChapters(title, list);
                return { file, title, targets: targets.length ? targets : [''], problem: file.size > MAX_MB * 1048576 ? `Larger than ${MAX_MB} MB` : undefined };
            })));
        } catch (e: any) {
            setError(e.message || 'The files could not be read.');
        } finally {
            setBusy(null);
            if (input.current) input.current.value = '';
        }
    };

    const change = (i: number, part: Partial<Row>) => setRows((all) => all.map((r, j) => (j === i ? { ...r, ...part } : r)));
    const todo = (r: Row) => (r.problem || !r.title.trim() ? [] : [...new Set(r.targets)].filter((c) => c && !taken.has(key(c, r.title))));
    const files = rows.filter((r) => todo(r).length);
    const entries = files.reduce((n, r) => n + todo(r).length, 0);

    /** Creates the subjects and chapters that the chosen files need. Returns the real id for every planned one. */
    const createChapters = async (needed: NoteChapter[]) => {
        const ids: Record<string, string> = {};
        const known = [...subjects];
        const lower = (t: string) => t.trim().toLowerCase();
        for (const name of [...new Set(needed.map((c) => c.subject))]) {
            let subject = known.find((s) => lower(s.title) === lower(name));
            if (!subject) {
                const position = known.reduce((m, s) => Math.max(m, (s.position ?? 0) + 1), 0);
                const { data, error: e } = await db.from('pdf_subjects').insert([{ title: name, exam_model_id: exam!.id, position }]).select('id, title, position').single();
                if (e) throw e;
                subject = data as Subject;
                known.push(subject);
                setSubjects([...known]);
            }
            const mine = needed.filter((c) => c.subject === name);
            // The place in the syllabus, so that chapters added later still land in the right order.
            const order = chapters.filter((c) => lower(c.subject) === lower(name));
            const { data, error: e } = await db.from('pdf_chapters').insert(mine.map((c) => ({ title: c.title, subject_id: subject!.id, position: order.indexOf(c) }))).select('id, title');
            if (e) throw e;
            const made: Record<string, string> = {};
            mine.forEach((c) => { const hit = data.find((d: any) => d.title === c.title); if (hit) made[c.id] = hit.id; });
            Object.assign(ids, made);
            setChapters((all) => all.map((c) => (made[c.id] ? { ...c, id: made[c.id] } : c)));
            setRows((all) => all.map((x) => ({ ...x, targets: x.targets.map((t) => made[t] ?? t) })));
        }
        return ids;
    };

    const fresh = new Set(rows.flatMap(todo).filter(isNew)).size;

    const save = async () => {
        setBusy('saving');
        setError('');
        const have = new Set(taken);
        const pos = { ...next };
        let count = 0;
        let checked = false;
        try {
            const wanted = new Set(rows.flatMap(todo).filter(isNew));
            const ids = await createChapters(chapters.filter((c) => wanted.has(c.id)));
            for (let i = 0; i < rows.length; i++) {
                const r = rows[i];
                const targets = todo(r).map((t) => ids[t] ?? t);
                if (!targets.length) continue;
                let url = r.url;
                if (!url) {
                    url = await store(r.file, exam!.slug);
                    // Kept, so that a second attempt does not upload the same file again.
                    change(i, { url });
                }
                if (!checked) { await checkOpens(url); checked = true; }
                const { error: e } = await db.from('pdf_materials').insert(targets.map((c) => ({ chapter_id: c, title: r.title.trim(), pdf_url: url, is_free: free, position: pos[c] ?? 0 })));
                if (e) throw e;
                targets.forEach((c) => { have.add(key(c, r.title)); pos[c] = (pos[c] ?? 0) + 1; });
                count += 1;
                setAdded((n) => n + 1);
                setTaken(new Set(have));
                setNext({ ...pos });
            }
        } catch (e: any) {
            setError(`${count} files were added before this problem: ${e.message}`);
        } finally {
            setBusy(null);
            onDone?.();
        }
    };

    return (
        <Dialog open={open} onOpenChange={(v) => { if (busy !== 'saving') { setOpen(v); if (!v) reset(); } }}>
            <DialogTrigger asChild>
                <Button variant="outline" disabled={!exam} title={exam ? undefined : 'Choose an exam first'}><Files className="w-4 h-4 mr-2" />Upload many PDFs</Button>
            </DialogTrigger>
            <DialogContent className="max-w-3xl max-h-[88vh] overflow-y-auto rounded-xl">
                <DialogHeader>
                    <DialogTitle>Upload many PDFs to {exam?.name}</DialogTitle>
                    <DialogDescription>Each file goes to the chapter its title belongs to. Check the list first. Nothing is uploaded until you press Upload.</DialogDescription>
                </DialogHeader>

                <input ref={input} type="file" accept=".pdf,application/pdf" multiple className="hidden" aria-label="PDF files" onChange={(e) => pick(e.target.files)} />

                {!rows.length && (
                    <button type="button" disabled={Boolean(busy)} onClick={() => input.current?.click()} className="w-full rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 py-12 text-base font-medium hover:border-indigo-500">
                        {busy === 'reading' ? <span className="inline-flex items-center gap-2"><Loader2 className="w-5 h-5 animate-spin" />Reading the files</span> : 'Choose all PDF files at once'}
                    </button>
                )}

                {error && <p role="alert" className="flex gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 p-4 text-sm text-rose-700 dark:text-rose-300"><TriangleAlert className="w-5 h-5 shrink-0" /><span>{error}</span></p>}

                {rows.length > 0 && (
                    <div className="space-y-5 text-sm">
                        <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                            {rows.map((r, i) => {
                                const chosen = r.targets.filter(Boolean);
                                const done = chosen.length > 0 && !todo(r).length && !r.problem;
                                return (
                                    <li key={r.file.name} className="py-3 grid gap-2 md:grid-cols-[1fr_1fr_5.5rem] md:items-start">
                                        <Input aria-label={`Title of ${r.file.name}`} value={r.title} disabled={Boolean(busy) || done} onChange={(e) => change(i, { title: e.target.value })} />
                                        <div className="space-y-2">
                                            {r.targets.map((t, j) => (
                                                <select key={j} aria-label={`Chapter for ${r.file.name}`} value={t} disabled={Boolean(busy) || done} onChange={(e) => change(i, { targets: r.targets.map((x, k) => (k === j ? e.target.value : x)) })} className="w-full h-10 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3">
                                                    <option value="">Don't add</option>
                                                    {[...new Set(chapters.map((c) => c.subject))].map((s) => <optgroup key={s} label={s}>{chapters.filter((c) => c.subject === s).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</optgroup>)}
                                                </select>
                                            ))}
                                        </div>
                                        <span className={`md:pt-2.5 ${r.problem || !chosen.length ? 'text-amber-600' : done ? 'text-emerald-600' : 'text-slate-500'}`}>{r.problem || (!chosen.length ? 'No chapter' : done ? 'Added' : 'Ready')}</span>
                                    </li>
                                );
                            })}
                        </ul>

                        <label className="flex items-center gap-3"><Switch checked={free} disabled={Boolean(busy)} onCheckedChange={setFree} />Free for everyone. When this is off, students need the Global plan.</label>

                        {fresh > 0 && <p className="text-slate-500">{fresh} of these chapters are not in Notes & PDFs yet. They are created from the exam's syllabus when you press Upload.</p>}

                        {!files.length && added > 0 ? (
                            <p role="status" className="flex items-center gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 p-4 font-medium text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="w-5 h-5" />Done. {added} files were added.</p>
                        ) : (
                            <div className="flex items-center gap-3">
                                <Button onClick={save} disabled={Boolean(busy) || !files.length} className="h-12 px-8 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold">
                                    {busy === 'saving' ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />{files.length} left</> : files.length ? `Upload ${files.length} files to ${entries} chapters` : 'Nothing new to add'}
                                </Button>
                                <Button variant="ghost" disabled={Boolean(busy)} onClick={reset} className="h-12 rounded-xl">Choose other files</Button>
                            </div>
                        )}
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
