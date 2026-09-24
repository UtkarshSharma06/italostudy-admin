import { useState, useEffect, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import ReactMarkdown from 'react-markdown';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Send, CheckCircle2, Circle, MessageSquare, Search, ArrowLeft, AlertCircle } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { formatDistanceToNow } from 'date-fns';

interface Ticket {
 id: string;
 subject: string;
 status: 'open' | 'closed';
 created_at: string;
 user_id: string;
 has_unread_admin_reply: boolean;
 has_unread_user_reply: boolean;
 is_important: boolean;
 profiles?: {
 display_name?: string;
 email?: string;
 avatar_url?: string;
 };
}

interface Message {
 id: string;
 message: string;
 sender_type: 'user' | 'admin';
 created_at: string;
 sender_id: string;
}

export default function SupportTickets() {
 const { user } = useAuth();
 const { toast } = useToast();
 const [tickets, setTickets] = useState<Ticket[]>([]);
 const [isLoading, setIsLoading] = useState(true);
 const [searchTerm, setSearchTerm] = useState('');
 const [filter, setFilter] = useState<'action_needed' | 'replied' | 'queue' | 'all' | 'closed'>('action_needed');
 const [currentPage, setCurrentPage] = useState(1);
 const [totalTickets, setTotalTickets] = useState(0);
 const itemsPerPage = 20;
 
 const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);
 const [messages, setMessages] = useState<Message[]>([]);
 const [isMessagesLoading, setIsMessagesLoading] = useState(false);
 const [newMessage, setNewMessage] = useState('');
 const [isSending, setIsSending] = useState(false);
 const messagesEndRef = useRef<HTMLDivElement>(null);

 useEffect(() => {
 fetchTickets();
 
 // Subscription for new tickets
 const channel = supabase.channel('admin_tickets')
 .on('postgres_changes', { event: '*', schema: 'public', table: 'support_tickets' }, () => {
 fetchTickets();
 })
 .subscribe();

 return () => {
 supabase.removeChannel(channel);
 };
 }, [currentPage, filter, searchTerm]); // re-fetch when page/filter/search changes

 // Reset page when filter or search changes
 useEffect(() => {
 setCurrentPage(1);
 }, [filter, searchTerm]);

 useEffect(() => {
 if (selectedTicket) {
 fetchMessages(selectedTicket.id);
 
 if (selectedTicket.has_unread_user_reply) {
 markTicketAsReadAdmin(selectedTicket.id);
 }
 
 const channel = supabase.channel(`ticket_messages_${selectedTicket.id}`)
 .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'support_messages', filter: `ticket_id=eq.${selectedTicket.id}` }, (payload) => {
 setMessages(prev => {
 if (prev.some(m => m.id === payload.new.id)) return prev;
 return [...prev, payload.new as Message];
 });
 scrollToBottom();
 })
 .subscribe();

 return () => {
 supabase.removeChannel(channel);
 };
 }
 }, [selectedTicket]);

 const scrollToBottom = () => {
 setTimeout(() => {
 messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
 }, 100);
 };

 const markTicketAsReadAdmin = async (ticketId: string) => {
 await (supabase as any).from('support_tickets').update({ has_unread_user_reply: false }).eq('id', ticketId);
 setTickets(prev => prev.map(t => t.id === ticketId ? { ...t, has_unread_user_reply: false } : t));
 };

 const fetchTickets = async () => {
 setIsLoading(true);
 
 try {
 if (filter === 'closed') {
 let query = (supabase as any)
 .from('support_tickets')
 .select('*', { count: 'exact' })
 .eq('status', 'closed');

 if (searchTerm) {
 query = query.ilike('subject', `%${searchTerm}%`);
 }

 const from = (currentPage - 1) * itemsPerPage;
 const to = from + itemsPerPage - 1;

 const { data: ticketsData, count, error: ticketsError } = await query
 .order('created_at', { ascending: false })
 .range(from, to);

 if (ticketsError) throw ticketsError;

 setTotalTickets(count || 0);
 await loadProfilesAndSetTickets(ticketsData);
 } else {
 // Fetch open tickets with their messages to determine exact reply state
 let query = (supabase as any)
 .from('support_tickets')
 .select('*, support_messages(sender_type)')
 .eq('status', 'open')
 .order('created_at', { ascending: false });

 if (searchTerm) {
 query = query.ilike('subject', `%${searchTerm}%`);
 }

 const { data: allOpenTickets, error: ticketsError } = await query;

 if (ticketsError) throw ticketsError;

 let filtered = allOpenTickets || [];

 if (filter !== 'all') {
 filtered = filtered.filter((ticket: any) => {
 const hasAdminReply = ticket.support_messages?.some((m: any) => m.sender_type === 'admin');
 
 if (filter === 'action_needed') {
 return !hasAdminReply;
 }
 if (filter === 'replied') {
 return hasAdminReply && ticket.has_unread_user_reply;
 }
 if (filter === 'queue') {
 return hasAdminReply && !ticket.has_unread_user_reply;
 }
 return true;
 });
 }

 setTotalTickets(filtered.length);
 const from = (currentPage - 1) * itemsPerPage;
 const pageData = filtered.slice(from, from + itemsPerPage);

 await loadProfilesAndSetTickets(pageData);
 }
 } catch (error: any) {
 console.error('Error fetching tickets:', error);
 toast({ variant: 'destructive', title: 'Error', description: 'Failed to load tickets.' });
 setIsLoading(false);
 }
 };

 const loadProfilesAndSetTickets = async (ticketsData: any[]) => {
 if (ticketsData && ticketsData.length > 0) {
 const userIds = [...new Set(ticketsData.map(t => t.user_id))];
 const { data: profilesData } = await supabase
 .from('profiles')
 .select('id, display_name, email, avatar_url')
 .in('id', userIds as string[]);

 const profileMap = new Map();
 if (profilesData) {
 profilesData.forEach(p => profileMap.set(p.id, p));
 }

 const ticketsWithProfiles = ticketsData.map(t => ({
 ...t,
 profiles: profileMap.get(t.user_id) || null
 }));
 setTickets(ticketsWithProfiles as any[]);
 } else {
 setTickets([]);
 }
 setIsLoading(false);
 };

 const fetchMessages = async (ticketId: string) => {
 setIsMessagesLoading(true);
 const { data, error } = await (supabase as any)
 .from('support_messages')
 .select('*')
 .eq('ticket_id', ticketId)
 .order('created_at', { ascending: true });
 
 if (error) {
 toast({ variant: 'destructive', title: 'Error', description: 'Failed to load messages.' });
 } else {
 setMessages(data || []);
 scrollToBottom();
 }
 setIsMessagesLoading(false);
 };

 const handleSendMessage = async (e: React.FormEvent) => {
 e.preventDefault();
 if (!newMessage.trim() || !selectedTicket || !user) return;
 
 setIsSending(true);
 const { data, error } = await (supabase as any)
 .from('support_messages')
 .insert([{
 ticket_id: selectedTicket.id,
 sender_id: user.id,
 sender_type: 'admin',
 message: newMessage.trim()
 }])
 .select()
 .single();
 
 if (error) {
 toast({ variant: 'destructive', title: 'Error', description: error.message });
 } else {
 setNewMessage('');
 setMessages(prev => [...prev, data as Message]);
 scrollToBottom();
 
 await (supabase as any)
 .from('support_tickets')
 .update({ has_unread_admin_reply: true, updated_at: new Date().toISOString() })
 .eq('id', selectedTicket.id);
 }
 setIsSending(false);
 };

 const toggleTicketStatus = async (ticket: Ticket) => {
 const newStatus = ticket.status === 'open' ? 'closed' : 'open';
 const { error } = await (supabase as any)
 .from('support_tickets')
 .update({ status: newStatus, updated_at: new Date().toISOString() })
 .eq('id', ticket.id);
 
 if (error) {
 toast({ variant: 'destructive', title: 'Error', description: error.message });
 } else {
 toast({ title: 'Success', description: `Ticket marked as ${newStatus}.` });
 if (selectedTicket?.id === ticket.id) {
 setSelectedTicket({ ...selectedTicket, status: newStatus });
 }
 fetchTickets();
 }
 };

 const toggleTicketImportant = async (ticket: Ticket) => {
 const newImportant = !ticket.is_important;
 const { error } = await (supabase as any)
 .from('support_tickets')
 .update({ is_important: newImportant, updated_at: new Date().toISOString() })
 .eq('id', ticket.id);
 
 if (error) {
 toast({ variant: 'destructive', title: 'Error', description: error.message });
 } else {
 if (selectedTicket?.id === ticket.id) {
 setSelectedTicket({ ...selectedTicket, is_important: newImportant });
 }
 setTickets(prev => prev.map(t => t.id === ticket.id ? { ...t, is_important: newImportant } : t));
 }
 };

 const totalPages = Math.ceil(totalTickets / itemsPerPage);

 return (
 <div className="flex flex-col lg:flex-row gap-6 h-[calc(100vh-140px)] w-full">
 {/* Left Column: Ticket List */}
 <div className={`w-full lg:w-[400px] shrink-0 flex-col bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden h-full ${selectedTicket ? 'hidden lg:flex' : 'flex'}`}>
 {/* Header */}
 <div className="p-4 border-b border-slate-100 dark:border-slate-800 space-y-4 bg-slate-50 dark:bg-[#0A0A0A] z-10">
 <div className="relative w-full">
 <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
 <Input 
 placeholder="Search tickets..."
 value={searchTerm}
 onChange={e => setSearchTerm(e.target.value)}
 className="pl-9 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 rounded-xl h-10 shadow-sm"
 />
 </div>
 {/* Segmented Control */}
 <div className="flex bg-slate-100 dark:bg-[#0A0A0A] p-1 rounded-xl shadow-inner">
 {['action_needed', 'queue', 'replied', 'all', 'closed'].map(f => (
 <button 
 key={f}
 onClick={() => setFilter(f as any)}
 className={`flex-1 text-xs font-semibold py-1.5 px-2 rounded-lg transition-all capitalize whitespace-nowrap ${
 filter === f 
 ? 'bg-white dark:bg-slate-700 shadow-sm text-indigo-600 dark:text-indigo-400' 
 : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:text-slate-300 dark:hover:text-slate-300'
 }`}
 >
 {f.replace('_', ' ')}
 </button>
 ))}
 </div>
 </div>

 {/* List */}
 <div className="flex-1 overflow-y-auto flex flex-col">
 {isLoading ? (
 <div className="flex justify-center items-center h-32"><Loader2 className="w-6 h-6 animate-spin text-indigo-500" /></div>
 ) : tickets.length === 0 ? (
 <div className="flex flex-col items-center justify-center h-48 text-slate-400 text-sm">
 <MessageSquare className="w-8 h-8 mb-3 opacity-30" />
 <p>No tickets found in this view.</p>
 </div>
 ) : (
 <div className="divide-y divide-slate-100 dark:divide-slate-800/50 flex-1">
 {tickets.map(ticket => {
 const isSelected = selectedTicket?.id === ticket.id;
 return (
 <div 
 key={ticket.id} 
 onClick={() => setSelectedTicket(ticket)}
 className={`p-4 cursor-pointer transition-colors flex items-start gap-3 group relative ${
 isSelected 
 ? 'bg-indigo-50 dark:bg-indigo-900 dark:bg-indigo-50 dark:bg-indigo-900' 
 : 'hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-50 dark:bg-slate-800'
 }`}
 >
 {isSelected && (
 <div className="absolute left-0 top-0 bottom-0 w-1 bg-indigo-500 rounded-r" />
 )}
 <div className="relative mt-1">
 <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 shadow-sm ${
 ticket.status === 'open' 
 ? ticket.has_unread_user_reply 
 ? 'bg-amber-100 text-amber-600 dark:bg-amber-50 dark:bg-amber-900 dark:text-amber-400'
 : 'bg-indigo-100 text-indigo-600 dark:bg-indigo-50 dark:bg-indigo-900 dark:text-indigo-400'
 : 'bg-emerald-100 text-emerald-600 dark:bg-emerald-50 dark:bg-emerald-900 dark:text-emerald-400'
 }`}>
 <MessageSquare className="w-4 h-4" />
 </div>
 {/* Status Dot */}
 <div className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 border-2 border-white dark:border-slate-900 rounded-full ${
 ticket.status === 'open' 
 ? ticket.has_unread_user_reply ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-600'
 : 'bg-emerald-500'
 }`} />
 </div>
 <div className="min-w-0 flex-1">
 <div className="flex items-start justify-between gap-2 mb-1">
 <h3 className={`truncate text-sm transition-colors flex items-center gap-1.5 ${
 ticket.has_unread_user_reply 
 ? 'font-bold text-slate-900 dark:text-white' 
 : 'font-semibold text-slate-700 dark:text-slate-300'
 }`}>
 {ticket.subject || 'No Subject'}
 {ticket.is_important && (
 <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
 )}
 </h3>
 <span className="text-[10px] text-slate-400 shrink-0 whitespace-nowrap pt-0.5">
 {formatDistanceToNow(new Date(ticket.created_at), { addSuffix: true }).replace('about ', '')}
 </span>
 </div>
 <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
 <span className="truncate">{ticket.profiles?.display_name || ticket.profiles?.email || 'Unknown User'}</span>
 </div>
 </div>
 </div>
 );
 })}
 </div>
 )}
 
 {/* Pagination Controls */}
 {totalPages > 1 && (
 <div className="p-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-[#0A0A0A] mt-auto">
 <Button 
 variant="outline" 
 size="sm" 
 onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
 disabled={currentPage === 1 || isLoading}
 >
 Previous
 </Button>
 <span className="text-xs text-slate-500 dark:text-slate-400">
 Page {currentPage} of {totalPages}
 </span>
 <Button 
 variant="outline" 
 size="sm" 
 onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
 disabled={currentPage === totalPages || isLoading}
 >
 Next
 </Button>
 </div>
 )}
 </div>
 </div>

 {/* Right Column: Ticket Detail */}
 <div className={`flex-1 flex-col bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden h-full relative ${!selectedTicket ? 'hidden lg:flex' : 'flex'}`}>
 {selectedTicket ? (
 <>
 {/* Detail Header */}
 <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-[#0A0A0A] shrink-0">
 <div className="flex items-center gap-3">
 {/* Back button for mobile */}
 <Button variant="ghost" size="icon" className="lg:hidden shrink-0 h-9 w-9" onClick={() => setSelectedTicket(null)}>
 <ArrowLeft className="w-5 h-5 text-slate-500 dark:text-slate-400" />
 </Button>
 
 <div className="min-w-0">
 <div className="flex items-center gap-2">
 <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
 {selectedTicket.subject}
 </h2>
 {selectedTicket.is_important && (
 <AlertCircle className="w-4 h-4 text-rose-500 fill-rose-50 shrink-0" />
 )}
 {selectedTicket.status === 'closed' && (
 <span className="px-2 py-0.5 bg-emerald-100 dark:bg-emerald-50 dark:bg-emerald-900 text-emerald-700 dark:text-emerald-400 text-[10px] uppercase font-bold rounded-full tracking-wider shrink-0">
 Closed
 </span>
 )}
 </div>
 <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
 {selectedTicket.profiles?.display_name || 'User'} <span className="opacity-60">({selectedTicket.profiles?.email})</span>
 </p>
 </div>
 </div>
 
 <div className="flex items-center gap-1 sm:gap-2 shrink-0">
 <Button 
 variant="ghost" 
 size="icon" 
 onClick={() => toggleTicketImportant(selectedTicket)}
 className={`h-9 w-9 ${selectedTicket.is_important ? 'text-rose-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10' : 'text-slate-400 hover:text-amber-500'}`}
 title={selectedTicket.is_important ? "Remove importance" : "Mark as important"}
 >
 <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill={selectedTicket.is_important ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
 </Button>
 <Button 
 variant={selectedTicket.status === 'open' ? 'outline' : 'default'}
 size="sm"
 onClick={() => toggleTicketStatus(selectedTicket)}
 className="gap-1.5 h-9"
 >
 {selectedTicket.status === 'open' ? (
 <><CheckCircle2 className="w-4 h-4 text-emerald-500 hidden sm:block" /> Close</>
 ) : (
 <><Circle className="w-4 h-4 hidden sm:block" /> Reopen</>
 )}
 </Button>
 </div>
 </div>

 {/* Messages Area */}
 <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6 bg-slate-50 dark:bg-[#0A0A0A] scroll-smooth">
 {isMessagesLoading ? (
 <div className="flex justify-center mt-10"><Loader2 className="w-6 h-6 animate-spin text-indigo-500" /></div>
 ) : messages.length === 0 ? (
 <div className="text-center text-slate-500 dark:text-slate-400 py-10 text-sm">No messages yet.</div>
 ) : (
 messages.map((msg) => {
 const isAdmin = msg.sender_type === 'admin';
 return (
 <div key={msg.id} className={`flex ${isAdmin ? 'justify-end' : 'justify-start'}`}>
 <div className={`max-w-[85%] sm:max-w-[75%] rounded-xl p-3.5 sm:p-4 ${
 isAdmin 
 ? 'bg-indigo-600 text-white rounded-tr-sm shadow-sm' 
 : 'bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-tl-sm shadow-sm'
 }`}>
 <div className={`text-xs mb-1.5 font-medium flex items-center gap-2 ${isAdmin ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'}`}>
 {isAdmin ? 'You' : (selectedTicket.profiles?.display_name?.split(' ')[0] || 'User')}
 <span className="text-[10px] font-normal opacity-70">
 {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
 </span>
 </div>
 <div className={`whitespace-pre-wrap text-sm ${isAdmin ? '[&_p]:text-white [&_math]:text-white' : '[&_p]:text-slate-800 dark:text-slate-200 dark:[&_p]:text-slate-200'}`}>
 <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>
 {msg.message}
 </ReactMarkdown>
 </div>
 </div>
 </div>
 );
 })
 )}
 <div ref={messagesEndRef} className="h-2" />
 </div>

 {/* Reply Area */}
 <div className="p-4 bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 shrink-0">
 {selectedTicket.status === 'closed' ? (
 <div className="text-center text-sm text-slate-500 dark:text-slate-400 py-3 bg-slate-50 dark:bg-[#0A0A0A] rounded-xl border border-slate-100 dark:border-slate-800 border-dashed">
 This ticket is closed. Reopen it to send a reply.
 </div>
 ) : (
 <form onSubmit={handleSendMessage} className="flex gap-3 items-end">
 <Textarea 
 value={newMessage}
 onChange={e => setNewMessage(e.target.value)}
 placeholder="Type your reply here..."
 className="resize-none rounded-xl min-h-[50px] sm:min-h-[60px] bg-slate-50 dark:bg-[#0A0A0A] border-slate-200 dark:border-slate-700 focus-visible:ring-indigo-500 shadow-inner"
 onKeyDown={(e) => {
 if (e.key === 'Enter' && !e.shiftKey) {
 e.preventDefault();
 handleSendMessage(e);
 }
 }}
 />
 <Button type="submit" size="icon" className="h-[50px] w-[50px] sm:h-[60px] sm:w-[60px] rounded-xl shrink-0 shadow-sm" disabled={isSending || !newMessage.trim()}>
 {isSending ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5 sm:ml-1" />}
 </Button>
 </form>
 )}
 </div>
 </>
 ) : (
 <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-slate-50 dark:bg-[#0A0A0A]">
 <div className="w-20 h-20 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center mb-6 shadow-inner">
 <MessageSquare className="w-8 h-8 text-slate-300 dark:text-slate-600 dark:text-slate-400" strokeWidth={1.5} />
 </div>
 <h3 className="text-xl font-semibold text-slate-800 dark:text-slate-200 mb-2">No Ticket Selected</h3>
 <p className="text-slate-500 dark:text-slate-400 max-w-sm">
 Choose a ticket from the left sidebar to view the conversation history and reply to the user.
 </p>
 </div>
 )}
 </div>
 </div>
 );
}
