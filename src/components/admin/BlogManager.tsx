import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import {
 Trash2,
 Loader2,
 Pencil,
 Eye,
 Plus,
 Sparkles,
 Search
} from 'lucide-react';
import { format } from 'date-fns';
import BlogAdminDashboard from './blog/BlogAdminDashboard';
import { Link } from 'react-router-dom';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';

interface BlogPostSummary {
 id: string;
 title: string;
 slug: string;
 status: 'draft' | 'published';
 featured_image: string;
 category_id?: string;
 created_at: string;
 views: number;
}

interface BlogManagerProps {
 permissions?: {
 can_edit: boolean;
 can_delete: boolean;
 can_export: boolean;
 };
 isSuperAdmin?: boolean;
}

export default function BlogManager({ permissions, isSuperAdmin = true }: BlogManagerProps) {
 const [posts, setPosts] = useState<BlogPostSummary[]>([]);
 const [isLoading, setIsLoading] = useState(true);
 const [isDashboardOpen, setIsDashboardOpen] = useState(false);
 const [editingPost, setEditingPost] = useState<any | null>(null);
 const [searchQuery, setSearchQuery] = useState('');
 const [activeTab, setActiveTab] = useState('all');
 const [currentPage, setCurrentPage] = useState(1);
 const [totalPosts, setTotalPosts] = useState(0);
 const itemsPerPage = 10;
 const { toast } = useToast();

 const canEdit = isSuperAdmin || permissions?.can_edit === true;
 const canDelete = isSuperAdmin || permissions?.can_delete === true;

 // Reset pagination when searching or changing tabs
 useEffect(() => {
 setCurrentPage(1);
 }, [searchQuery, activeTab]);

 useEffect(() => {
 if (!isDashboardOpen) {
 fetchPosts();
 }
 }, [currentPage, searchQuery, activeTab, isDashboardOpen]);

 const fetchPosts = async () => {
 setIsLoading(true);
 try {
 let query = supabase
 .from('blog_posts')
 .select('id, title, slug, status, featured_image, created_at, views, category_id', { count: 'exact' });

 if (activeTab !== 'all') {
 query = query.eq('status', activeTab);
 }

 if (searchQuery) {
 query = query.ilike('title', `%${searchQuery}%`);
 }

 const from = (currentPage - 1) * itemsPerPage;
 const to = from + itemsPerPage - 1;

 const { data, count, error } = await query
 .order('created_at', { ascending: false })
 .range(from, to);

 if (error) throw error;
 
 setPosts((data as any) || []);
 setTotalPosts(count || 0);
 } catch (error: any) {
 toast({
 title: "Error fetching posts",
 description: error.message,
 variant: "destructive",
 });
 } finally {
 setIsLoading(false);
 }
 };

 const handleDeletePost = async (id: string) => {
 if (!confirm("Are you sure you want to delete this post? 🙊")) return;

 const { error } = await supabase
 .from('blog_posts')
 .delete()
 .eq('id', id);

 if (error) {
 toast({
 title: "Error deleting post",
 description: error.message,
 variant: "destructive",
 });
 } else {
 toast({
 title: "Post Deleted 🗑️",
 });
 fetchPosts();
 }
 };

 const handleEditPost = async (postSummary: BlogPostSummary) => {
 if (!canEdit) {
 toast({ title: "Access Denied", description: "Modifying blog posts is not allowed by super admin.", variant: "destructive" });
 return;
 }

 setIsLoading(true);
 // Fetch full post including content and all SEO metadata
 const { data, error } = await supabase
 .from('blog_posts')
 .select('*')
 .eq('id', postSummary.id)
 .single();

 if (error) {
 toast({
 title: "Error fetching full post",
 description: error.message,
 variant: "destructive"
 });
 setIsLoading(false);
 return;
 }

 setEditingPost(data);
 setIsDashboardOpen(true);
 setIsLoading(false);
 };

 const handleToggleStatus = async (id: string, currentStatus: string) => {
 if (!canEdit) return;
 const newStatus = currentStatus === 'published' ? 'draft' : 'published';
 
 const { error } = await supabase
 .from('blog_posts')
 .update({ status: newStatus })
 .eq('id', id);
 
 if (error) {
 toast({ title: "Error", description: error.message, variant: "destructive" });
 } else {
 toast({ title: "Status Updated", description: `Post marked as ${newStatus}` });
 fetchPosts();
 }
 };

 if (isDashboardOpen) {
 return (
 <BlogAdminDashboard
 post={editingPost}
 onBack={() => {
 setIsDashboardOpen(false);
 setEditingPost(null);
 }}
 onSaveSuccess={() => {
 setIsDashboardOpen(false);
 setEditingPost(null);
 fetchPosts();
 }}
 />
 );
 }

 const totalPages = Math.ceil(totalPosts / itemsPerPage);

 return (
 <div className="space-y-8">
 <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-12">
 <div>
 <h1 className="text-3xl font-black text-slate-900 dark:text-white flex items-center gap-4">
 <Sparkles className="w-8 h-8 text-indigo-600" />
 Blog Authority
 </h1>
 <p className="text-slate-500 dark:text-slate-400 font-bold text-sm">Design search-engine friendly and conversion-oriented content.</p>
 </div>
 <Button
 onClick={() => {
 if (!canEdit) {
 toast({ title: "Access Denied", description: "Writing blog posts is not allowed by super admin.", variant: "destructive" });
 return;
 }
 setEditingPost(null);
 setIsDashboardOpen(true);
 }}
 className="bg-slate-900 hover:bg-slate-800 text-white rounded-xl h-14 px-8 font-black uppercase gap-3 shadow-xl shadow-slate-200"
 >
 <Plus className="w-5 h-5" />
 Create New Entry
 </Button>
 </div>

 <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 shadow-sm">
 <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
 <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6 mb-8">
 <TabsList className="bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
 <TabsTrigger value="all" className="rounded-xl px-6 data-[state=active]:bg-white dark:bg-slate-900 data-[state=active]:shadow-sm">All Posts</TabsTrigger>
 <TabsTrigger value="published" className="rounded-xl px-6 data-[state=active]:bg-white dark:bg-slate-900 data-[state=active]:shadow-sm">Published</TabsTrigger>
 <TabsTrigger value="draft" className="rounded-xl px-6 data-[state=active]:bg-white dark:bg-slate-900 data-[state=active]:shadow-sm">Drafts</TabsTrigger>
 </TabsList>
 
 <div className="flex items-center gap-4 w-full lg:w-auto">
 <div className="relative flex-1 lg:w-72">
 <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
 <Input 
 placeholder="Search articles..." 
 value={searchQuery}
 onChange={(e) => setSearchQuery(e.target.value)}
 className="pl-11 h-12 bg-slate-50 dark:bg-slate-800 border-transparent focus:bg-white dark:bg-slate-900 rounded-xl font-bold" 
 />
 </div>
 </div>
 </div>

 <TabsContent value={activeTab} className="mt-0 outline-none">
 <div className="rounded-xl border border-slate-100 dark:border-slate-800 overflow-hidden">
 <div className="overflow-x-auto">
 <table className="w-full text-sm text-left">
 <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider text-[10px]">
 <tr>
 <th className="px-6 py-4 rounded-tl-2xl">Article</th>
 <th className="px-6 py-4">Status</th>
 <th className="px-6 py-4">Metrics</th>
 <th className="px-6 py-4">Date</th>
 <th className="px-6 py-4 text-right rounded-tr-2xl">Actions</th>
 </tr>
 </thead>
 <tbody className="divide-y divide-slate-100">
 {isLoading ? (
 <tr>
 <td colSpan={5} className="py-20 text-center">
 <Loader2 className="w-8 h-8 animate-spin text-indigo-500 mx-auto mb-4" />
 <p className="font-bold text-slate-400">Loading articles...</p>
 </td>
 </tr>
 ) : posts.length === 0 ? (
 <tr>
 <td colSpan={5} className="py-20 text-center">
 <Sparkles className="w-8 h-8 text-yellow-500 mx-auto mb-4 opacity-30" />
 <p className="font-bold text-slate-400">No articles found.</p>
 </td>
 </tr>
 ) : (
 posts.map((post) => (
 <tr key={post.id} className="hover:bg-slate-50 dark:bg-slate-800 transition-colors group">
 <td className="px-6 py-4">
 <div className="flex items-center gap-4">
 <div className="w-16 h-16 rounded-xl bg-slate-100 dark:bg-slate-800 flex-shrink-0 overflow-hidden border border-slate-200 dark:border-slate-800">
 {post.featured_image ? (
 <img src={post.featured_image} alt="" className="w-full h-full object-cover" />
 ) : (
 <div className="w-full h-full flex items-center justify-center text-2xl grayscale opacity-50">
 📚
 </div>
 )}
 </div>
 <div>
 <p className="font-black text-slate-900 dark:text-white group-hover:text-indigo-600 transition-colors line-clamp-1">{post.title}</p>
 <p className="text-xs font-bold text-slate-400">/blog/{post.slug}</p>
 </div>
 </div>
 </td>
 <td className="px-6 py-4">
 <Badge 
 variant="secondary"
 className={`cursor-pointer hover:opacity-80 text-xs font-semibold font-black border ${
 post.status === 'published' 
 ? 'bg-emerald-50 text-emerald-600 border-emerald-200' 
 : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-800'
 }`}
 onClick={() => handleToggleStatus(post.id, post.status)}
 >
 {post.status}
 </Badge>
 </td>
 <td className="px-6 py-4">
 <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
 <Eye className="w-4 h-4 opacity-50" />
 <span className="font-black text-xs">{post.views || 0}</span>
 </div>
 </td>
 <td className="px-6 py-4">
 <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
 {format(new Date(post.created_at), 'MMM d, yyyy')}
 </span>
 </td>
 <td className="px-6 py-4">
 <div className="flex items-center justify-end gap-2">
 <Link to={`/blog/${post.slug}`} target="_blank">
 <Button size="icon" variant="ghost" className="rounded-xl w-8 h-8 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50">
 <Eye className="w-4 h-4" />
 </Button>
 </Link>
 <Button 
 size="icon" 
 variant="ghost" 
 className="rounded-xl w-8 h-8 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50"
 onClick={() => handleEditPost(post)}
 >
 <Pencil className="w-4 h-4" />
 </Button>
 <Button 
 size="icon" 
 variant="ghost" 
 className="rounded-xl w-8 h-8 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
 onClick={() => {
 if (!canDelete) {
 toast({ title: "Access Denied", description: "Deleting blog posts is not allowed by super admin.", variant: "destructive" });
 return;
 }
 handleDeletePost(post.id);
 }}
 >
 <Trash2 className="w-4 h-4" />
 </Button>
 </div>
 </td>
 </tr>
 ))
 )}
 </tbody>
 </table>
 </div>
 </div>

 {/* Pagination */}
 {!isLoading && totalPages > 1 && (
 <div className="flex items-center justify-between mt-6">
 <p className="text-sm font-bold text-slate-400">
 Showing <span className="text-slate-900 dark:text-white">{(currentPage - 1) * itemsPerPage + 1}</span> to <span className="text-slate-900 dark:text-white">{Math.min(currentPage * itemsPerPage, totalPosts)}</span> of <span className="text-slate-900 dark:text-white">{totalPosts}</span> posts
 </p>
 <div className="flex gap-2">
 <Button
 variant="outline"
 onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
 disabled={currentPage === 1}
 className="rounded-xl font-bold border-slate-200 dark:border-slate-800"
 >
 Previous
 </Button>
 <Button
 variant="outline"
 onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
 disabled={currentPage === totalPages}
 className="rounded-xl font-bold border-slate-200 dark:border-slate-800"
 >
 Next
 </Button>
 </div>
 </div>
 )}
 </TabsContent>
 </Tabs>
 </div>
 </div>
 );
}
