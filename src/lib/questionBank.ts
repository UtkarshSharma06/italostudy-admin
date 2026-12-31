/** Reads and checks a question file, and works out what it would change. No database access here. */

type Level = 'easy' | 'medium' | 'hard';
export interface Chapter { id: string; name: string; subtopics?: string[] }
export interface Question {
    subject: string; topic: string; difficulty: Level; question_text: string; options: string[];
    correct_index: number; explanation: string; passage?: string | null; media?: any;
}
export interface Bank { exam: string; scoring?: Record<string, number>; syllabus: Record<string, Chapter[]>; questions: Question[] }
export interface ExamRow { id: string; slug: string; name: string; is_live?: boolean; sections: { name: string }[]; syllabus: Record<string, Chapter[]> | null; scoring: Record<string, any> | null }
export interface Plan {
    exam: ExamRow;
    toAdd: any[];
    skipped: number;
    chapters: { subject: string; topic: string; easy: number; medium: number; hard: number }[];
    newChapters: number;
    scoringNote: string;
    examChanges: { syllabus?: Record<string, Chapter[]>; scoring?: Record<string, any> } | null;
}

const LEVELS = ['easy', 'medium', 'hard'];
const text = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0;

// Postgres returns jsonb objects with their keys in another order, so sort them before comparing.
const sorted = (x: any): any => Array.isArray(x) ? x.map(sorted)
    : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sorted(x[k])])) : x;

/** Two questions are the same when a student would see the same thing. */
export const sameQuestion = (q: any) => JSON.stringify([
    q.subject, q.topic, String(q.difficulty).toLowerCase(), q.question_text, q.options, q.correct_index, q.passage || '', sorted(q.media ?? null),
]);

export function readBank(raw: string): Bank {
    let b: any;
    try { b = JSON.parse(raw); } catch { throw new Error('This is not a valid JSON file.'); }
    if (b?.format !== 'italostudy-question-bank' || !text(b.exam) || !b.syllabus || !Array.isArray(b.questions) || !b.questions.length) {
        throw new Error('This is not an ItaloStudy question file. For a short list of questions, use the JSON box under Add.');
    }
    const problems: string[] = [];
    b.questions.forEach((q: any, i: number) => {
        const say = (m: string) => problems.push(`Question ${i + 1}: ${m}`);
        if (!text(q?.question_text)) return say('no text');
        if (!Array.isArray(q.options) || q.options.length < 2 || !q.options.every(text)) return say('fewer than two options, or an empty one');
        if (new Set(q.options).size !== q.options.length) say('two options are the same');
        if (!Number.isInteger(q.correct_index) || q.correct_index < 0 || q.correct_index >= q.options.length) say('the right answer is not one of the options');
        if (!LEVELS.includes(q.difficulty)) say(`unknown level "${q.difficulty}"`);
        if (!b.syllabus[q.subject]?.some((c: Chapter) => c.name === q.topic)) say(`the chapter "${q.topic}" is not in the syllabus of "${q.subject}"`);
    });
    if (problems.length) throw new Error(`${problems.length} problems in this file:\n${problems.slice(0, 8).join('\n')}`);
    return b;
}

export function buildPlan(bank: Bank, exam: ExamRow, saved: Set<string>): Plan {
    const sections = (exam.sections || []).map((s) => s.name);
    const unknown = Object.keys(bank.syllabus).filter((s) => !sections.includes(s));
    if (unknown.length) throw new Error(`"${exam.name}" has no section called ${unknown.map((s) => `"${s}"`).join(', ')}. Add it under Exams first.`);

    // Keep every chapter the exam already has. Add the missing ones, and missing subtopics.
    const syllabus: Record<string, Chapter[]> = { ...(exam.syllabus || {}) };
    let newChapters = 0;
    let changed = false;
    Object.entries(bank.syllabus).forEach(([subject, chapters]) => {
        const list = [...(syllabus[subject] || [])];
        chapters.forEach((c) => {
            const at = list.findIndex((x) => x.name === c.name);
            if (at < 0) { list.push(c); newChapters += 1; changed = true; return; }
            const missing = (c.subtopics || []).filter((s) => !(list[at].subtopics || []).includes(s));
            if (missing.length) { list[at] = { ...list[at], subtopics: [...(list[at].subtopics || []), ...missing] }; changed = true; }
        });
        syllabus[subject] = list;
    });

    const old = exam.scoring || {};
    const scoreChanges = Object.entries(bank.scoring || {}).filter(([k, v]) => old[k] !== v);
    const label: Record<string, string> = { correct: 'right answer', incorrect: 'wrong answer', skipped: 'skipped question' };
    const sign = (x: any) => typeof x === 'number' ? (x > 0 ? `+${x}` : String(x).replace('-', '−')) : 'not set';

    const seen = new Set(saved);
    const toAdd: any[] = [];
    const chapters = new Map<string, Plan['chapters'][number]>();
    bank.questions.forEach((q) => {
        const key = sameQuestion(q);
        if (seen.has(key)) return;
        seen.add(key);
        toAdd.push({
            exam_type: exam.slug, subject: q.subject, topic: q.topic, difficulty: q.difficulty, question_text: q.question_text,
            options: q.options, correct_index: q.correct_index, explanation: q.explanation || '', passage: q.passage || '', media: q.media ?? null,
        });
        const id = `${q.subject}|${q.topic}`;
        const row = chapters.get(id) || { subject: q.subject, topic: q.topic, easy: 0, medium: 0, hard: 0 };
        row[q.difficulty] += 1;
        chapters.set(id, row);
    });

    // Show the chapters in the order of the syllabus.
    const order = Object.entries(bank.syllabus).flatMap(([subject, list]) => list.map((c) => chapters.get(`${subject}|${c.name}`)));

    const examChanges = {
        ...(changed ? { syllabus } : {}),
        ...(scoreChanges.length ? { scoring: { ...old, ...Object.fromEntries(scoreChanges) } } : {}),
    };
    return {
        exam, toAdd, skipped: bank.questions.length - toAdd.length, chapters: order.filter((c) => c !== undefined), newChapters,
        scoringNote: scoreChanges.map(([k, v]) => `Points for a ${label[k] || k} change from ${sign(old[k])} to ${sign(v)}.`).join(' '),
        examChanges: Object.keys(examChanges).length ? examChanges : null,
    };
}
