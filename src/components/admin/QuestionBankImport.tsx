import { useRef, useState } from 'react';
import { CheckCircle2, FileUp, Loader2, TriangleAlert } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { buildPlan, readBank, sameQuestion, type Bank, type ExamRow, type Plan } from '@/lib/questionBank';

const db = supabase as any;
const BATCH = 100;
const PAGE = 1000;
const LEVELS = ['easy', 'medium', 'hard'] as const;

/** All questions the exam already has, so that a second import never adds anything twice. */
async function savedKeys(slug: string) {
    const keys = new Set<string>();
    for (let from = 0; ; from += PAGE) {
        const { data, error } = await db.from('practice_questions')
            .select('id, subject, topic, difficulty, question_text, options, correct_index, passage, media')
            .eq('exam_type', slug).order('id').range(from, from + PAGE - 1);
        if (error) throw error;
        data.forEach((q: any) => keys.add(sameQuestion(q)));
        if (data.length < PAGE) return keys;
    }
}

/** Adds a whole question file: chapters, subtopics, scoring and every question with its own chapter and level. */
export default function QuestionBankImport({ onDone }: { onDone?: (examSlug: string) => void }) {
    const input = useRef<HTMLInputElement>(null);
    const [open, setOpen] = useState(false);
    const [bank, setBank] = useState<Bank | null>(null);
    const [plan, setPlan] = useState<Plan | null>(null);
    const [busy, setBusy] = useState<'reading' | 'saving' | null>(null);
    const [added, setAdded] = useState(0);
    const [finished, setFinished] = useState(false);
    const [error, setError] = useState('');

    const reset = () => { setBank(null); setPlan(null); setAdded(0); setFinished(false); setError(''); };

    const makePlan = async (b: Bank) => {
        const { data, error: e } = await db.from('exams').select('id, slug, name, is_live, sections, syllabus, scoring').eq('slug', b.exam).maybeSingle();
        if (e) throw e;
        if (!data) throw new Error(`There is no exam with the slug "${b.exam}". Create it under Exams first.`);
        return buildPlan(b, data as ExamRow, await savedKeys(b.exam));
    };

    const pick = async (file?: File) => {
        if (!file) return;
        reset();
        setBusy('reading');
        try {
            const b = readBank(await file.text());
            setPlan(await makePlan(b));
            setBank(b);
        } catch (e: any) {
            setError(e.message || 'This file could not be read.');
        } finally {
            setBusy(null);
            if (input.current) input.current.value = '';
        }
    };

    const save = async () => {
        if (!bank || !plan) return;
        setBusy('saving');
        setError('');
        setAdded(0);
        let done = 0;
        try {
            if (plan.examChanges) {
                const { data, error: e } = await db.from('exams').update(plan.examChanges).eq('id', plan.exam.id).select('id');
                if (e) throw e;
                if (!data?.length) throw new Error('The exam was not changed. Your account may not be allowed to edit exams.');
            }
            for (let i = 0; i < plan.toAdd.length; i += BATCH) {
                const part = plan.toAdd.slice(i, i + BATCH);
                const { error: e } = await db.from('practice_questions').insert(part);
                if (e) throw e;
                done += part.length;
                setAdded(done);
            }
            setFinished(true);
            onDone?.(plan.exam.slug);
        } catch (e: any) {
            setError(`${done} of ${plan.toAdd.length} questions were saved before this error: ${e.message}`);
            // Work out again what is still missing, so that the button only adds the rest.
            await makePlan(bank).then(setPlan).catch(() => setPlan(null));
        } finally {
            setBusy(null);
        }
    };

    const total = plan?.toAdd.length ?? 0;

    return (
        <Dialog open={open} onOpenChange={(v) => { if (busy !== 'saving') { setOpen(v); if (!v) reset(); } }}>
            <DialogTrigger asChild>
                <Button variant="outline" className="h-12 px-6 rounded-xl text-sm font-semibold"><FileUp className="w-4 h-4 mr-2" />Import question file</Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl max-h-[88vh] overflow-y-auto rounded-xl">
                <DialogHeader>
                    <DialogTitle>Import a question file</DialogTitle>
                    <DialogDescription>One file with the chapters, the subtopics and all questions. Nothing is saved until you press Add.</DialogDescription>
                </DialogHeader>

                <input ref={input} type="file" accept=".json,application/json" className="hidden" aria-label="Question file" onChange={(e) => pick(e.target.files?.[0])} />

                {!plan && (
                    <button type="button" disabled={Boolean(busy)} onClick={() => input.current?.click()} className="w-full rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 py-12 text-base font-medium hover:border-indigo-500">
                        {busy === 'reading' ? <span className="inline-flex items-center gap-2"><Loader2 className="w-5 h-5 animate-spin" />Checking the file</span> : 'Choose the .json file'}
                    </button>
                )}

                {error && <p role="alert" className="flex gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 p-4 text-sm text-rose-700 dark:text-rose-300"><TriangleAlert className="w-5 h-5 shrink-0" /><span className="whitespace-pre-line">{error}</span></p>}

                {plan && (
                    <div className="space-y-5 text-sm">
                        <div>
                            <p className="text-lg font-semibold">{plan.exam.name}</p>
                            <p className="text-slate-500">{plan.exam.is_live ? 'This exam is live, so students see the new questions at once.' : 'This exam is not live yet. Students see the questions once you switch it on.'}</p>
                        </div>

                        {plan.chapters.length > 0 && <table className="w-full text-left">
                            <thead><tr className="text-slate-500"><th className="py-2 font-medium">Chapter</th>{LEVELS.map((l) => <th key={l} className="py-2 font-medium text-right capitalize">{l}</th>)}</tr></thead>
                            <tbody>
                                {plan.chapters.map((c) => (
                                    <tr key={`${c.subject}|${c.topic}`} className="border-t border-slate-200 dark:border-slate-800">
                                        <td className="py-2 pr-3"><span className="font-medium">{c.topic}</span> <span className="text-slate-500">{c.subject}</span></td>
                                        {LEVELS.map((l) => <td key={l} className="py-2 text-right tabular-nums">{c[l]}</td>)}
                                    </tr>
                                ))}
                            </tbody>
                        </table>}

                        <ul className="space-y-1">
                            <li>{total} new questions.{plan.skipped > 0 && ` ${plan.skipped} are already there and will be skipped.`}</li>
                            {plan.newChapters > 0 && <li>{plan.newChapters} new chapters with their subtopics. Existing chapters stay as they are.</li>}
                            {plan.scoringNote && <li>{plan.scoringNote}</li>}
                        </ul>

                        {finished ? (
                            <p role="status" className="flex items-center gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 p-4 font-medium text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="w-5 h-5" />Done. {added} questions were added.</p>
                        ) : (
                            <div className="flex items-center gap-3">
                                <Button onClick={save} disabled={busy === 'saving' || (!total && !plan.examChanges)} className="h-12 px-8 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold">
                                    {busy === 'saving' ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />{added} of {total}</> : total ? `Add ${total} questions` : plan.examChanges ? 'Update the exam' : 'Nothing new to add'}
                                </Button>
                                <Button variant="ghost" disabled={busy === 'saving'} onClick={reset} className="h-12 rounded-xl">Choose another file</Button>
                            </div>
                        )}
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
