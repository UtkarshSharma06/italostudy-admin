import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase as _supabase } from '@/integrations/supabase/client';
const supabase = _supabase as any;

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import {
 Plus, Trash2, Pencil, Loader2, Play,
 CheckCircle, XCircle, Search, RefreshCw, Image as ImageIcon, Video
} from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { EXAMS } from '@/config/exams';

interface Exam { id: string; name: string; }
interface Course { id: string; title: string; }

interface ShowcaseVideo {
 id: string;
 exam_id: string;
 course_id: string | null;
 title: string;
 description: string;
 youtube_video_id: string;
 thumbnail_url: string;
 position: number;
 is_active: boolean;
 placement: 'dashboard' | 'practice_result' | 'mock_result';
 subject: string | null;
 topic: string | null;
 created_at: string;
}

const PLACEMENT_LABELS: Record<string, { label: string; color: string }> = {
 dashboard: { label: 'Dashboard', color: 'bg-indigo-100 text-indigo-700' },
 practice_result: { label: 'Practice Result', color: 'bg-emerald-100 text-emerald-700' },
 mock_result: { label: 'Mock Result', color: 'bg-amber-100 text-amber-700' },
};

const EMPTY_VIDEO: Omit<ShowcaseVideo, 'id' | 'created_at'> = {
 exam_id: '', course_id: null, title: '', description: '',
 youtube_video_id: '', thumbnail_url: '', position: 0, is_active: true,
 placement: 'dashboard', subject: null, topic: null,
};

export default function ShowcaseManager() {
 const { toast } = useToast();
 const [exams, setExams] = useState<Exam[]>([]);
 const [courses, setCourses] = useState<Course[]>([]);
 const [selectedExamId, setSelectedExamId] = useState<string>('');
 
 const [videos, setVideos] = useState<ShowcaseVideo[]>([]);
 const [loading, setLoading] = useState(true);
 
 const [showForm, setShowForm] = useState(false);
 const [form, setForm] = useState(EMPTY_VIDEO);
 const [editingVideo, setEditingVideo] = useState<ShowcaseVideo | null>(null);
 const [saving, setSaving] = useState(false);
 
 // For selecting existing videos from a course
 const [availableLectures, setAvailableLectures] = useState<{id:string, title:string, youtube_video_id:string, thumbnail_url:string}[]>([]);
 const [loadingLectures, setLoadingLectures] = useState(false);

 useEffect(() => {
 fetchMetadata();
 }, []);

 useEffect(() => {
 if (selectedExamId) {
 fetchVideos(selectedExamId);
 } else {
 setVideos([]);
 setLoading(false);
 }
 }, [selectedExamId]);

 // ── Derive subjects and topics from EXAMS config based on selected exam ──
 // We match the learning_exams DB name to an EXAMS config key by name substring
 const selectedExamConfig = useMemo(() => {
 if (!selectedExamId || exams.length === 0) return null;
 const examName = exams.find(e => e.id === selectedExamId)?.name?.toLowerCase() || '';
 return Object.values(EXAMS).find(cfg =>
 examName.includes(cfg.id.replace('-prep', '').replace('-', ' ')) ||
 cfg.name.toLowerCase().includes(examName.split(' ')[0]) ||
 examName.includes(cfg.name.toLowerCase().split(' ')[0])
 ) || null;
 }, [selectedExamId, exams]);

 // Subjects = section names from config
 const availableSubjects = useMemo(() => {
 if (!selectedExamConfig) return [];
 return selectedExamConfig.sections.map(s => s.name);
 }, [selectedExamConfig]);

 // Topics = syllabus topic names under the chosen subject
 const availableTopics = useMemo(() => {
 if (!selectedExamConfig || !form.subject) return [];
 const syllabusKey = Object.keys(selectedExamConfig.syllabus).find(
 k => k.toLowerCase() === (form.subject || '').toLowerCase()
 );
 if (!syllabusKey) return [];
 return selectedExamConfig.syllabus[syllabusKey].map(t => t.name);
 }, [selectedExamConfig, form.subject]);

 const fetchMetadata = async () => {
 const [examsRes, coursesRes] = await Promise.all([
 supabase.from('learning_exams').select('id, name').order('name'),
 supabase.from('courses').select('id, title').order('title')
 ]);
 if (examsRes.data) {
 setExams(examsRes.data);
 if (examsRes.data.length > 0) setSelectedExamId(examsRes.data[0].id);
 }
 if (coursesRes.data) setCourses(coursesRes.data);
 };

 const fetchVideos = async (examId: string) => {
 setLoading(true);
 const { data, error } = await supabase
 .from('exam_showcase_videos')
 .select('*')
 .eq('exam_id', examId)
 .order('position', { ascending: true });
 
 if (error) {
 if (error.code !== '42P01') { // Ignore relation does not exist
 toast({ title: "Error fetching videos", description: error.message, variant: "destructive" });
 }
 setVideos([]);
 } else {
 setVideos(data || []);
 }
 setLoading(false);
 };

 const handleSave = async (e: React.FormEvent) => {
 e.preventDefault();
 setSaving(true);
 
 try {
 const payload = {
 title: form.title,
 description: form.description,
 youtube_video_id: form.youtube_video_id,
 thumbnail_url: form.thumbnail_url,
 course_id: (form.course_id && form.course_id !== '' && form.course_id !== 'null') ? form.course_id : null,
 position: form.position,
 is_active: form.is_active,
 placement: form.placement,
 subject: form.placement === 'practice_result' && form.subject ? form.subject.trim() : null,
 topic: form.placement === 'practice_result' && form.topic ? form.topic.trim() : null,
 };

 if (editingVideo) {
 const { error } = await supabase
 .from('exam_showcase_videos')
 .update(payload)
 .eq('id', editingVideo.id);
 if (error) throw error;
 toast({ title: "Success", description: "Showcase video updated" });
 } else {
 const { error } = await supabase
 .from('exam_showcase_videos')
 .insert([{
 ...payload,
 exam_id: selectedExamId
 }]);
 if (error) throw error;
 toast({ title: "Success", description: "Showcase video created" });
 }
 
 setShowForm(false);
 fetchVideos(selectedExamId);
 } catch (error: any) {
 toast({ title: "Error", description: error.message, variant: "destructive" });
 } finally {
 setSaving(false);
 }
 };

 const handleDelete = async (id: string) => {
 if (!confirm("Are you sure you want to delete this showcase video?")) return;
 
 const { error } = await supabase.from('exam_showcase_videos').delete().eq('id', id);
 if (error) {
 toast({ title: "Error deleting video", description: error.message, variant: "destructive" });
 } else {
 toast({ title: "Success", description: "Video deleted successfully" });
 fetchVideos(selectedExamId);
 }
 };

 const openCreateForm = () => {
 setForm({ ...EMPTY_VIDEO, exam_id: selectedExamId, position: videos.length });
 setEditingVideo(null);
 setShowForm(true);
 };

 const openEditForm = (video: ShowcaseVideo) => {
 setForm(video);
 setEditingVideo(video);
 setShowForm(true);
 if (video.course_id) {
 fetchCourseLectures(video.course_id);
 } else {
 setAvailableLectures([]);
 }
 };

 const fetchCourseLectures = async (courseId: string) => {
 setLoadingLectures(true);
 try {
 // We need to fetch course -> subjects -> chapters -> lectures
 // This can be done via a custom RPC, but we'll just do a simpler query if we can
 // For now, let's just do a join if possible, or fetch all lectures that match
 // Wait, we can fetch subjects for course, chapters for subjects, lectures for chapters
 const { data: subjects, error: subjErr } = await supabase.from('course_subjects').select('id').eq('course_id', courseId);
 if (subjErr) throw subjErr;
 if (!subjects || subjects.length === 0) {
 setAvailableLectures([]);
 return;
 }
 
 const subjectIds = subjects.map((s: any) => s.id);
 const { data: chapters, error: chapErr } = await supabase.from('course_chapters').select('id').in('subject_id', subjectIds);
 if (chapErr) throw chapErr;
 if (!chapters || chapters.length === 0) {
 setAvailableLectures([]);
 return;
 }
 
 const chapterIds = chapters.map((c: any) => c.id);
 const { data: lectures, error: lecErr } = await supabase.from('course_lectures')
 .select('id, title, youtube_video_id, thumbnail_url')
 .in('chapter_id', chapterIds)
 .order('position');
 if (lecErr) throw lecErr;
 
 setAvailableLectures(lectures || []);
 } catch (error: any) {
 console.error("Error fetching lectures:", error);
 setAvailableLectures([]);
 } finally {
 setLoadingLectures(false);
 }
 };

 const handleCourseChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
 const courseId = e.target.value;
 setForm({...form, course_id: courseId || null});
 if (courseId) {
 fetchCourseLectures(courseId);
 } else {
 setAvailableLectures([]);
 }
 };

 const handleLectureSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
 const lectureId = e.target.value;
 if (!lectureId) return;
 const lecture = availableLectures.find(l => l.id === lectureId);
 if (lecture) {
 setForm({
 ...form,
 title: lecture.title,
 youtube_video_id: lecture.youtube_video_id,
 thumbnail_url: lecture.thumbnail_url || `https://img.youtube.com/vi/${lecture.youtube_video_id}/maxresdefault.jpg`
 });
 }
 };

 const extractYouTubeId = (url: string) => {
 if (!url) return '';
 if (url.includes('youtube.com/watch')) {
 const urlParams = new URL(url).searchParams;
 return urlParams.get('v') || '';
 }
 if (url.includes('youtu.be/')) {
 return url.split('youtu.be/')[1].split('?')[0];
 }
 return url;
 };

 return (
 <div className="space-y-6">
 <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white dark:bg-slate-900 p-6 rounded-xl border shadow-sm">
 <div>
 <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
 <Video className="w-5 h-5 text-[#5A4BDA]" />
 Showcase Videos
 </h2>
 <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">Manage highly converting showcase videos displayed on the dashboard.</p>
 </div>

 <div className="flex gap-4 items-center w-full sm:w-auto">
 <select
 className="w-full sm:w-48 px-3 py-2 rounded-lg border bg-white dark:bg-slate-900"
 value={selectedExamId}
 onChange={(e) => setSelectedExamId(e.target.value)}
 >
 <option value="" disabled>Select Exam Context</option>
 {exams.map(ex => (
 <option key={ex.id} value={ex.id}>{ex.name}</option>
 ))}
 </select>

 <Button onClick={openCreateForm} disabled={!selectedExamId} className="bg-[#5A4BDA] hover:bg-[#4a3bca]">
 <Plus className="w-4 h-4 mr-2" /> Add Video
 </Button>
 </div>
 </div>

 {loading ? (
 <div className="flex justify-center p-12"><Loader2 className="w-8 h-8 animate-spin text-slate-400" /></div>
 ) : videos.length === 0 ? (
 <div className="text-center p-12 bg-white dark:bg-slate-900 rounded-xl border border-dashed">
 <Video className="w-12 h-12 text-slate-300 mx-auto mb-4" />
 <h3 className="text-lg font-semibold text-slate-900 dark:text-white">No showcase videos yet</h3>
 <p className="text-slate-500 dark:text-slate-400 mt-2 mb-6 max-w-md mx-auto">Add a promotional video to showcase to students on the {exams.find(e => e.id === selectedExamId)?.name || 'dashboard'} interface.</p>
 <Button onClick={openCreateForm} disabled={!selectedExamId} variant="outline"><Plus className="w-4 h-4 mr-2" /> Create First Video</Button>
 </div>
 ) : (
 <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
 {videos.map(video => (
 <div key={video.id} className="bg-white dark:bg-slate-900 rounded-xl border shadow-sm overflow-hidden flex flex-col group relative">
 {!video.is_active && (
 <div className="absolute top-3 right-3 bg-red-100 text-red-700 text-xs font-bold px-2 py-1 rounded-md z-10">Inactive</div>
 )}
 {/* Placement badge */}
 <div className={`absolute top-3 left-3 text-[10px] font-bold px-2 py-0.5 rounded-md z-10 ${PLACEMENT_LABELS[video.placement]?.color || 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'}`}>
 {PLACEMENT_LABELS[video.placement]?.label || video.placement}
 {video.subject && <span> · {video.subject}{video.topic ? ` / ${video.topic}` : ''}</span>}
 </div>
 <div className="relative aspect-video bg-slate-100 dark:bg-slate-800">
 <img 
 src={video.thumbnail_url || `https://img.youtube.com/vi/${video.youtube_video_id}/maxresdefault.jpg`} 
 alt={video.title}
 className={cn("w-full h-full object-cover", !video.is_active && "opacity-50 grayscale")}
 onError={(e) => { (e.target as HTMLImageElement).src = `https://img.youtube.com/vi/${video.youtube_video_id}/hqdefault.jpg`; }}
 />
 <div className="absolute inset-0 bg-black/30 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
 <Play className="w-12 h-12 text-white fill-white" />
 </div>
 </div>
 <div className="p-5 flex-1 flex flex-col">
 <h3 className="font-bold text-slate-900 dark:text-white line-clamp-2 mb-2">{video.title}</h3>
 {video.course_id && (
 <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5A4BDA] bg-[#5A4BDA]/10 px-2.5 py-1 rounded-md mb-3 self-start">
 Linked Course
 </div>
 )}
 <p className="text-sm text-slate-500 dark:text-slate-400 line-clamp-3 mb-4 flex-1">{video.description}</p>
 
 <div className="flex gap-2 mt-auto pt-4 border-t">
 <Button onClick={() => openEditForm(video)} variant="outline" size="sm" className="flex-1">
 <Pencil className="w-4 h-4 mr-2" /> Edit
 </Button>
 <Button onClick={() => handleDelete(video.id)} variant="ghost" size="sm" className="text-red-500 hover:text-red-600 hover:bg-red-50 px-3">
 <Trash2 className="w-4 h-4" />
 </Button>
 </div>
 </div>
 </div>
 ))}
 </div>
 )}

 <Dialog open={showForm} onOpenChange={setShowForm}>
 <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto">
 <DialogHeader>
 <DialogTitle>{editingVideo ? 'Edit Showcase Video' : 'Add Showcase Video'}</DialogTitle>
 </DialogHeader>

 <form onSubmit={handleSave} className="space-y-6 mt-4">
 <div className="space-y-4">
 <div>
 <Label>Video Title</Label>
 <Input 
 required 
 value={form.title} 
 onChange={e => setForm({...form, title: e.target.value})} 
 placeholder="e.g. Master Biology for IMAT"
 />
 </div>

 <div className="grid grid-cols-2 gap-4">
 <div>
 <Label>YouTube Video ID or URL</Label>
 <Input 
 required 
 value={form.youtube_video_id} 
 onChange={e => setForm({...form, youtube_video_id: extractYouTubeId(e.target.value)})} 
 placeholder="e.g. dQw4w9WgXcQ"
 />
 <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Paste the full URL or just the ID.</p>
 </div>
 <div>
 <Label>Custom Thumbnail URL (Optional)</Label>
 <Input 
 value={form.thumbnail_url} 
 onChange={e => setForm({...form, thumbnail_url: e.target.value})} 
 placeholder="Defaults to YouTube thumbnail"
 />
 </div>
 </div>

 <div>
 <Label>Linked Course (CTA Target)</Label>
 <select
 className="w-full px-3 py-2 rounded-lg border bg-white dark:bg-slate-900 focus:ring-2 focus:ring-[#5A4BDA] focus:outline-none"
 value={form.course_id || ''}
 onChange={handleCourseChange}
 >
 <option value="">No linked course (Informational Video Only)</option>
 {courses.map(c => (
 <option key={c.id} value={c.id}>{c.title}</option>
 ))}
 </select>
 <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">If linked, clicking the video CTA will prompt the user to enroll.</p>
 </div>

 {form.course_id && (
 <div className="p-4 bg-slate-50 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
 <Label className="text-[#5A4BDA] font-bold mb-2 flex items-center gap-2">
 <Video className="w-4 h-4" /> Import existing course video
 </Label>
 {loadingLectures ? (
 <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
 <Loader2 className="w-4 h-4 animate-spin" /> Loading videos...
 </div>
 ) : availableLectures.length > 0 ? (
 <select
 className="w-full px-3 py-2 text-sm rounded-lg border bg-white dark:bg-slate-900 focus:ring-2 focus:ring-[#5A4BDA] focus:outline-none"
 onChange={handleLectureSelect}
 defaultValue=""
 >
 <option value="" disabled>Select a video to auto-fill details...</option>
 {availableLectures.map(l => (
 <option key={l.id} value={l.id}>{l.title}</option>
 ))}
 </select>
 ) : (
 <p className="text-sm text-slate-500 dark:text-slate-400 italic">No videos found in this course.</p>
 )}
 </div>
 )}

 <div>
 <Label>Short Description</Label>
 <Textarea 
 value={form.description} 
 onChange={e => setForm({...form, description: e.target.value})} 
 placeholder="Engage students with a brief hook..."
 rows={3}
 />
 </div>

 {/* Placement */}
 <div>
 <Label>Placement</Label>
 <select
 className="w-full px-3 py-2 rounded-lg border bg-white dark:bg-slate-900 focus:ring-2 focus:ring-[#5A4BDA] focus:outline-none"
 value={form.placement}
 onChange={e => setForm({...form, placement: e.target.value as any, subject: null, topic: null})}
 >
 <option value="dashboard">📊 Dashboard — shown on the main dashboard</option>
 <option value="practice_result">📝 Practice Result — shown after a practice session</option>
 <option value="mock_result">🏆 Mock Result — shown after a mock exam</option>
 </select>
 <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Where this video carousel will appear.</p>
 </div>

 {/* Subject + Topic dropdowns (practice_result only) */}
 {form.placement === 'practice_result' && (
 <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg space-y-3">
 <p className="text-xs font-bold text-emerald-700 uppercase tracking-wide">
 🎯 Targeting — show this video only when the student just practiced:
 </p>
 <div className="grid grid-cols-2 gap-4">
 {/* Subject */}
 <div>
 <Label className="text-emerald-800">Subject <span className="font-normal text-slate-500 dark:text-slate-400">(optional)</span></Label>
 <select
 className="w-full px-3 py-2 rounded-lg border bg-white dark:bg-slate-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none text-sm"
 value={form.subject || ''}
 onChange={e => setForm({...form, subject: e.target.value || null, topic: null})}
 >
 <option value="">— Any subject (catch-all) —</option>
 {availableSubjects.map(s => (
 <option key={s} value={s}>{s}</option>
 ))}
 {/* If the existing saved value isn't in current list, still show it */}
 {form.subject && !availableSubjects.includes(form.subject) && (
 <option value={form.subject}>{form.subject} (saved)</option>
 )}
 </select>
 <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Leave blank to show for all subjects.</p>
 </div>

 {/* Topic */}
 <div>
 <Label className="text-emerald-800">Topic <span className="font-normal text-slate-500 dark:text-slate-400">(optional)</span></Label>
 <select
 className="w-full px-3 py-2 rounded-lg border bg-white dark:bg-slate-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none text-sm disabled:opacity-50 disabled:cursor-not-allowed"
 value={form.topic || ''}
 onChange={e => setForm({...form, topic: e.target.value || null})}
 disabled={!form.subject}
 >
 <option value="">— Any topic within subject —</option>
 {availableTopics.map(t => (
 <option key={t} value={t}>{t}</option>
 ))}
 {/* Preserve saved value if not in current list */}
 {form.topic && !availableTopics.includes(form.topic) && (
 <option value={form.topic}>{form.topic} (saved)</option>
 )}
 </select>
 <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{form.subject ? 'Optional — leave blank for all topics in this subject.' : 'Choose a subject first.'}</p>
 </div>
 </div>
 </div>
 )}

 <div className="grid grid-cols-2 gap-4">
 <div>
 <Label>Sort Position</Label>
 <Input
 type="number"
 min="0"
 value={form.position}
 onChange={e => setForm({...form, position: parseInt(e.target.value) || 0})}
 />
 </div>
 <div className="flex items-center gap-3 pt-6">
 <Switch
 checked={form.is_active}
 onCheckedChange={checked => setForm({...form, is_active: checked})}
 />
 <Label className="cursor-pointer font-normal" onClick={() => setForm({...form, is_active: !form.is_active})}>
 Active
 </Label>
 </div>
 </div>

 </div>

 <div className="flex justify-end gap-3 pt-4 border-t">
 <Button type="button" variant="outline" onClick={() => setShowForm(false)}>Cancel</Button>
 <Button type="submit" disabled={saving} className="bg-[#5A4BDA] hover:bg-[#4a3bca]">
 {saving ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <CheckCircle className="w-4 h-4 mr-2" />}
 Save Video
 </Button>
 </div>
 </form>
 </DialogContent>
 </Dialog>
 </div>
 );
}
