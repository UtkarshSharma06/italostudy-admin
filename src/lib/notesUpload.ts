/** Finds the chapter that belongs to a PDF by comparing its title with the chapter titles of the exam. */

export interface NoteChapter { id: string; title: string; subject: string }

const SMALL = new Set(['the', 'of', 'and', 'as', 'a', 'an', 'in', 'to', 'for', 'their', 'its', 'pdf', 'notes', 'short', 'revision', 'imat', 'chapter']);
const words = (text: string) => [...new Set(text.toLowerCase().replace(/['’]/g, '').split(/[^a-z0-9]+/).filter((w) => w && !SMALL.has(w) && !/^\d+$/.test(w)))];

/** 1 for the same word, less for words with the same stem ("living" and "life" stay different). */
const alike = (a: string, b: string) => {
    if (a === b) return 1;
    if (Math.min(a.length, b.length) >= 7 && (a.includes(b) || b.includes(a))) return 0.95;
    let n = 0;
    while (n < a.length && a[n] === b[n]) n++;
    return n >= 4 && n >= Math.min(a.length, b.length) - 2 ? 0.9 : 0;
};
const best = (w: string, list: string[]) => list.reduce((m, x) => Math.max(m, alike(w, x)), 0);

/** The title stored inside the PDF, or a readable form of the file name. */
export function pdfTitle(fileName: string, raw: string) {
    const inside = raw.match(/\/Title\s*\(((?:\\.|[^\\)])*)\)/)?.[1]
        ?.replace(/\\([0-7]{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8))).replace(/\\(.)/g, '$1').split('|')[0].trim();
    if (inside && /^[\x20-\x7e]{4,}$/.test(inside)) return inside;
    const name = fileName.replace(/\.pdf$/i, '').replace(/[-_]+/g, ' ').trim();
    return name.charAt(0).toUpperCase() + name.slice(1);
}

/** Ids of the matching chapters. A PDF that covers two whole chapters ("Algebra and numbers") gets both. */
export function matchChapters(title: string, chapters: NoteChapter[]) {
    const [head, ...rest] = title.split(':');
    const label = rest.length ? words(rest[rest.length - 1]) : [];
    const main = words(rest.length > 1 ? [head, ...rest.slice(0, -1)].join(' ') : head);
    const all = [...main, ...label];
    // If the title names a subject of the exam, only that subject can be meant.
    const named = chapters.filter((c) => words(c.subject).some((w) => best(w, label) >= 0.9));
    const scored = (named.length ? named : chapters).map((c) => {
        const cw = words(c.title);
        const covered = cw.reduce((s, w) => s + best(w, main), 0) / Math.max(1, cw.length);
        const used = main.reduce((s, w) => s + best(w, cw), 0) / Math.max(1, main.length);
        // The first word of a title weighs more: "Dynamics: forces and energy".
        const first = main.length ? best(main[0], cw) : 0;
        const subject = words(c.subject).some((w) => best(w, all) >= 0.9) ? 0.05 : 0;
        return { c, covered, score: covered * 0.5 + used * 0.3 + first * 0.2 + subject };
    }).sort((a, b) => b.score - a.score);
    if (!scored.length || scored[0].score < 0.4) return [];
    const whole = scored.filter((x) => x.covered === 1).map((x) => x.c.id);
    return whole.length > 1 && whole.includes(scored[0].c.id) ? whole : [scored[0].c.id];
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const isNew = (id: string) => id.startsWith('new:');

/**
 * All chapters to choose from: the saved ones plus those of the exam's syllabus that Notes & PDFs does not have yet,
 * in syllabus order. An exam whose note chapters differ from the syllabus keeps its own list. Of such an exam only
 * those saved subjects are filled up whose chapters agree with the syllabus, for example one that is still empty.
 */
export function withSyllabus(syllabus: unknown, sections: unknown, existing: NoteChapter[], subjects: string[]): NoteChapter[] {
    if (!syllabus || typeof syllabus !== 'object' || Array.isArray(syllabus)) return existing;
    const order = Array.isArray(sections) ? sections.map((x: any) => String(x?.name ?? '').trim().toLowerCase()) : [];
    const place = (subject: string) => { const i = order.indexOf(subject.trim().toLowerCase()); return i < 0 ? order.length : i; };
    const all = Object.entries(syllabus as Record<string, unknown>)
        .sort(([a], [b]) => place(a) - place(b))
        .flatMap(([subject, topics]) => (Array.isArray(topics) ? topics : [])
            .map((t: any) => String(typeof t === 'string' ? t : t?.name ?? '').trim())
            .filter(Boolean)
            .map((title) => ({ id: `new:${subject.trim()}|${title}`, title, subject: subject.trim() })));
    const saved = (c: NoteChapter) => existing.find((x) => same(x.title, c.title) && same(x.subject, c.subject));
    const merged = all.map((c) => saved(c) ?? c);
    if (all.filter(saved).length === existing.length) return merged;
    return subjects.flatMap((name) => {
        const mine = existing.filter((c) => same(c.subject, name));
        const planned = merged.filter((c) => same(c.subject, name));
        return mine.every((c) => planned.includes(c)) ? planned : mine;
    });
}
