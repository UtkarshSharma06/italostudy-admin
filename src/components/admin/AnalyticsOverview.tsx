import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import {
 Users,
 MousePointer2,
 Zap,
 Trophy,
 TrendingUp,
 ShieldAlert,
 Clock,
 UserCheck,
 ArrowUpRight,
 ArrowDownRight,
 Award,
 Loader2,
 LineChart,
 ShieldCheck,
 RefreshCw,
 AlertCircle,
 Globe,
 Target,
 FileSpreadsheet,
 ChevronDown
} from 'lucide-react';
import {
 AreaChart,
 Area,
 BarChart,
 Bar,
 XAxis,
 YAxis,
 CartesianGrid,
 Tooltip,
 ResponsiveContainer,
 Cell
} from 'recharts';
import { useToast } from '@/hooks/use-toast';
import { generateExcelReport, type ReportTimeframe } from '@/utils/excelReportGenerator';

interface DashboardStats {
 total_users: number;
 new_users_today: number;
 total_visitors: number;
 unique_visitors_today: number;
 active_subscriptions: number;
 active_bans_count: number;
 // Real activity-based metrics
 weekly_active_users: number;
 monthly_active_users: number;
 unique_active_today: number;
 // Retention % (active / total)
 retention_rate_weekly: number;
 retention_rate_monthly: number;
 top_exams: { exam_type: string; count: number }[];
 recent_activity: { type: string; title: string; description: string; time: string }[];
 pending_reports_count?: number;
 avg_mock_score?: number; // real: AVG(score) from completed mocks
 total_practice_sessions?: number; // real: COUNT(*) from user_practice_responses
 unreplied_tickets_count?: number; // real: unread support tickets
}

export default function AnalyticsOverview() {
 const { toast } = useToast();
 const [stats, setStats] = useState<DashboardStats | null>(null);
 const [isLoading, setIsLoading] = useState(true);
 const [error, setError] = useState<string | null>(null);
 const [isExporting, setIsExporting] = useState(false);
 const [exportProgress, setExportProgress] = useState('');
 const [exportTimeframe, setExportTimeframe] = useState<ReportTimeframe>('30d');
 const [showExportMenu, setShowExportMenu] = useState(false);

 const fetchStats = useCallback(async () => {
 setIsLoading(true);
 setError(null);
 try {
 const PAGE = 1000;

 // ── Call optimized PostgreSQL function for stats ───────────────────
 const fetchDashboardStats = async () => {
 const { data, error } = await supabase.rpc('get_admin_dashboard_stats');
 if (error) throw error;
 return data;
 };

 const [rpcStats, recentTxRes, recentTicketsRes, recentPracticeRes, unrepliedTicketsRes] = await Promise.all([
 fetchDashboardStats(),
 // Recent completed transactions for activity feed
 supabase.from('transactions')
 .select('id, plan_id, created_at, profiles(display_name, email)')
 .neq('plan_id', 'explorer')
 .neq('plan_id', 'STORE_ORDER')
 .eq('status', 'completed')
 .order('created_at', { ascending: false })
 .limit(20),
 // Recent tickets
 supabase.from('support_tickets')
 .select('id, subject, created_at, profiles(display_name)')
 .order('created_at', { ascending: false })
 .limit(5),
 // Recent practice
 supabase.from('user_practice_responses')
 .select('id, exam_type, created_at, profiles(display_name)')
 .order('created_at', { ascending: false })
 .limit(5),
 // Unreplied tickets count
 supabase.from('support_tickets')
 .select('id', { count: 'exact', head: true })
 .eq('has_unread_user_reply', true)
 .neq('status', 'closed')
 ]);

 const now = new Date();
 const todayStart = new Date(now); todayStart.setHours(0, 0, 0, 0);
 const oneWeekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
 const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

 // ── Core counts from RPC ────────────────────────────────────────────
 const total_users = rpcStats?.total_users || 0;
 const new_users_today = rpcStats?.new_users_today || 0;
 const active_subscriptions = rpcStats?.active_subscriptions || 0;
 const active_bans_count = rpcStats?.active_bans_count || 0;
 const weekly_active_users = rpcStats?.weekly_active_users || 0;
 const monthly_active_users = rpcStats?.monthly_active_users || 0;
 const unique_active_today = rpcStats?.unique_active_today || 0;
 const top_exams = rpcStats?.top_exams || [];
 const pending_reports_count = rpcStats?.pending_reports_count || 0;
 const total_practice_sessions = rpcStats?.total_practice_sessions || 0;

 // ── Recent activity from multiple sources ────────────────────────────
 const formatExamLabel = (type: string) => {
 const labels: Record<string, string> = {
 'cent-s-prep': 'CEnT-S',
 'imat-prep': 'IMAT',
 'sat-prep': 'SAT',
 'ielts-academic': 'IELTS',
 'tolc-e': 'TOLC-E',
 'til-i': 'TIL-I',
 'general': 'Practice'
 };
 return labels[type] || (type || '').replace(/-prep$/i, '').toUpperCase();
 };

 const txActivity = (recentTxRes.data || []).map((tx: any) => ({
 type: 'Payment',
 title: (tx.profiles as any)?.display_name || 'Unknown User',
 description: `Purchased ${(tx.plan_id || '').toUpperCase()} plan`,
 time: tx.created_at
 }));

 const ticketActivity = (recentTicketsRes.data || []).map((tk: any) => ({
 type: 'Support Ticket',
 title: (tk.profiles as any)?.display_name || 'Unknown User',
 description: `Opened: ${tk.subject}`,
 time: tk.created_at
 }));

 const practiceActivity = (recentPracticeRes.data || []).map((pr: any) => ({
 type: 'Practice',
 title: (pr.profiles as any)?.display_name || 'Unknown User',
 description: `Practiced ${formatExamLabel(pr.exam_type)}`,
 time: pr.created_at
 }));

 const recent_activity = [...txActivity]
 .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime())
 .slice(0, 20);
 
 let unreplied_tickets_count = 0;
 if (unrepliedTicketsRes.data) {
 // Action needed = open tickets where admin has NOT replied yet
 unreplied_tickets_count = unrepliedTicketsRes.data.filter((t: any) => {
 const msgs = t.support_messages || [];
 return !msgs.some((m: any) => m.sender_type === 'admin');
 }).length;
 } else if (unrepliedTicketsRes.count !== undefined) {
 unreplied_tickets_count = unrepliedTicketsRes.count || 0;
 }

 setStats({
 total_users,
 new_users_today,
 total_visitors: 0, // page-view tracking disabled (DB writes turned off)
 unique_visitors_today: 0, // page-view tracking disabled
 active_subscriptions,
 active_bans_count,
 weekly_active_users,
 monthly_active_users,
 unique_active_today,
 retention_rate_weekly: total_users > 0 ? Math.round((weekly_active_users / total_users) * 100) : 0,
 retention_rate_monthly: total_users > 0 ? Math.round((monthly_active_users / total_users) * 100) : 0,
 top_exams,
 recent_activity,
 pending_reports_count,
 avg_mock_score: undefined, // Suppressed: IELTS/IMAT/CENT-S use incompatible score scales
 total_practice_sessions,
 unreplied_tickets_count
 });
 } catch (err: any) {
 console.error("Dashboard fetch error:", err);
 setError(err.message || "Failed to load dashboard data");
 toast({
 variant: "destructive",
 title: "Data Loading Error",
 description: "Could not fetch dashboard statistics. Please try refreshing."
 });
 } finally {
 setIsLoading(false);
 }
 }, [toast]);

 const handleExport = async () => {
 setIsExporting(true);
 setExportProgress('Starting export...');
 setShowExportMenu(false);
 try {
 const fileName = await generateExcelReport(exportTimeframe, setExportProgress);
 toast({ title: '✅ Export Ready', description: `Saved as ${fileName}` });
 } catch (err: any) {
 toast({ variant: 'destructive', title: 'Export Failed', description: err.message || 'Could not generate report.' });
 } finally {
 setIsExporting(false);
 setExportProgress('');
 }
 };

 useEffect(() => {
 fetchStats();
 }, [fetchStats]);

 const formatExamLabel = (type: string) => {
 const labels: Record<string, string> = {
 'cent-s-prep': 'CEnT-S',
 'imat-prep': 'IMAT',
 'sat-prep': 'SAT',
 'ielts-academic': 'IELTS',
 'tolc-e': 'TOLC-E',
 'til-i': 'TIL-I',
 'general': 'Practice'
 };
 return labels[type] || type.replace(/-prep$/i, '').toUpperCase();
 };

 if (isLoading) {
 return (
 <div className="flex flex-col items-center justify-center py-40">
 <Loader2 className="w-12 h-12 animate-spin text-indigo-600 mb-4" />
 <p className="text-xs font-bold text-slate-400 uppercase ">Loading stats...</p>
 </div>
 );
 }

 const metricCards = [
 {
 label: 'Total Students',
 value: stats?.total_users || 0,
 subValue: `+${stats?.new_users_today || 0} joined today`,
 icon: Users,
 color: 'indigo'
 },
 {
 label: 'Active Plans',
 value: stats?.active_subscriptions || 0,
 subValue: 'Elite & Pro members',
 icon: Zap,
 color: 'amber'
 },
 {
 label: 'Active Last 7 Days',
 value: stats?.weekly_active_users ?? 0,
 subValue: `${stats?.retention_rate_weekly ?? 0}% 7-day engagement rate`,
 icon: TrendingUp,
 color: 'emerald'
 },
 {
 label: 'Active Last 30 Days',
 value: stats?.monthly_active_users ?? 0,
 subValue: `${stats?.retention_rate_monthly ?? 0}% 30-day engagement rate`,
 icon: UserCheck,
 color: 'rose'
 },
 {
 label: 'Unique Today',
 value: stats?.unique_active_today ?? 0,
 subValue: 'Distinct users active today',
 icon: ShieldCheck,
 color: 'violet'
 },
 ];

 const marketingCards = [
 {
 label: 'Pending Reports',
 value: stats?.pending_reports_count || 0,
 subValue: 'Question reports to review',
 icon: AlertCircle,
 color: 'red'
 },
 {
 label: 'Support Action Needed',
 value: stats?.unreplied_tickets_count || 0,
 subValue: 'Tickets awaiting admin response',
 icon: AlertCircle,
 color: 'rose'
 },
 {
 label: 'Practice Sessions',
 value: (stats?.total_practice_sessions || 0).toLocaleString(),
 subValue: 'Total questions solved all-time',
 icon: LineChart,
 color: 'emerald'
 }
 ];

 return (
 <div className="space-y-6 animate-in fade-in duration-500">
 {/* Header */}
 <div className="flex flex-wrap justify-between items-start gap-4">
 <div>
 <h2 className="text-xl font-semibold text-slate-900 dark:text-white">Platform Overview</h2>
 <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Real-time tracking of platform growth and student activity</p>
 </div>
 <div className="flex items-center gap-3">
 <Button variant="outline" size="sm" onClick={fetchStats} disabled={isLoading} className="gap-2 rounded-md h-9">
 <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
 Refresh
 </Button>

 {/* Export Report Button */}
 <div className="relative">
 <div className="flex items-center rounded-md overflow-hidden border border-indigo-200 dark:border-indigo-800 h-9">
 <Button
 size="sm"
 className="h-full rounded-none rounded-l-md bg-indigo-600 hover:bg-indigo-700 gap-2 font-medium"
 onClick={handleExport}
 disabled={isExporting}
 >
 {isExporting
 ? <><Loader2 className="w-4 h-4 animate-spin" />{exportProgress || 'Exporting...'}</>
 : <><FileSpreadsheet className="w-4 h-4" />Export Excel</>}
 </Button>
 <button
 className="h-full px-2.5 bg-indigo-600 hover:bg-indigo-700 border-l border-indigo-500 text-white transition-colors"
 onClick={() => setShowExportMenu(p => !p)}
 disabled={isExporting}
 >
 <ChevronDown className="w-4 h-4" />
 </button>
 </div>

 {showExportMenu && (
 <div className="absolute right-0 top-full mt-2 z-50 bg-white dark:bg-slate-900 rounded-md border border-slate-200 dark:border-slate-800 shadow-lg p-2 min-w-[200px]">
 <p className="text-xs font-medium text-slate-500 dark:text-slate-400 px-2 mb-2">Select Time Period</p>
 {(['7d', '30d', '3m', '6m', '1y', 'all'] as ReportTimeframe[]).map(tf => (
 <button
 key={tf}
 onClick={() => { setExportTimeframe(tf); setShowExportMenu(false); }}
 className={`w-full text-left px-3 py-1.5 rounded-sm text-sm transition-colors ${
 exportTimeframe === tf
 ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-50 dark:bg-indigo-900 dark:text-indigo-400 font-medium'
 : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-800'
 }`}
 >
 {tf === '7d' ? 'Last 7 Days' : tf === '30d' ? 'Last 30 Days' : tf === '3m' ? 'Last 3 Months' : tf === '6m' ? 'Last 6 Months' : tf === '1y' ? 'Last Year' : 'All Time'}
 {exportTimeframe === tf && <span className="float-right">✓</span>}
 </button>
 ))}
 </div>
 )}
 </div>
 </div>
 </div>

 {error && (
 <div className="bg-rose-50 dark:bg-rose-900/20 text-rose-600 dark:text-rose-400 p-3 rounded-md border border-rose-200 dark:border-rose-800/50 flex items-center gap-3">
 <AlertCircle className="w-5 h-5 shrink-0" />
 <p className="text-sm">{error}</p>
 <Button variant="ghost" size="sm" className="ml-auto h-8 text-rose-700 hover:bg-rose-100 dark:hover:bg-rose-900/40 rounded-sm" onClick={fetchStats}>Retry</Button>
 </div>
 )}

 {/* Quick Stats Grid */}
 <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
 {metricCards.map((card, i) => (
 <div key={i} className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-slate-800 shadow-sm p-4 rounded-xl flex flex-col justify-between">
 <div className="flex items-center justify-between mb-4">
 <span className="text-sm font-medium text-slate-600 dark:text-slate-400">{card.label}</span>
 <card.icon className={`w-4 h-4 text-${card.color}-500`} />
 </div>
 <div>
 <p className="text-2xl font-bold text-slate-900 dark:text-white mb-1">{card.value.toLocaleString()}</p>
 <p className="text-xs text-slate-500 dark:text-slate-400">{card.subValue}</p>
 </div>
 </div>
 ))}
 </div>

 {/* NEW: Marketing & Growth Quick Row */}
 <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
 {marketingCards.map((card, i) => (
 <div key={i} className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-slate-800 shadow-sm p-5 rounded-xl flex items-center gap-4">
 <div className={`w-10 h-10 rounded-lg bg-${card.color}-50 dark:bg-${card.color}-500/10 flex items-center justify-center text-${card.color}-600 dark:text-${card.color}-400 shrink-0`}>
 <card.icon className="w-5 h-5" />
 </div>
 <div className="min-w-0">
 <p className="text-sm font-medium text-slate-600 dark:text-slate-400">{card.label}</p>
 <p className="text-xl font-bold text-slate-900 dark:text-white truncate mt-0.5">{card.value}</p>
 <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">{card.subValue}</p>
 </div>
 </div>
 ))}
 </div>

 {/* Charts Row */}
 <div className="grid lg:grid-cols-3 gap-6">
 {/* Popular Exams Chart */}
 <div className="lg:col-span-2 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-slate-800 shadow-sm p-6 rounded-xl">
 <div className="flex items-center justify-between mb-6">
 <div>
 <h3 className="text-base font-semibold text-slate-900 dark:text-white">Exam Popularity</h3>
 <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Questions practiced across all completed tests</p>
 </div>
 </div>

 <div className="h-64 w-full flex items-center justify-center">
 {(!stats?.top_exams || stats.top_exams.length === 0) ? (
 <div className="text-center text-slate-500 dark:text-slate-400">
 <Trophy className="w-8 h-8 mx-auto mb-2 opacity-50" />
 <p className="text-sm">No exam data recorded yet</p>
 </div>
 ) : (
 <ResponsiveContainer width="100%" height="100%">
 <BarChart data={stats.top_exams}>
 <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
 <XAxis
 dataKey="exam_type"
 axisLine={false}
 tickLine={false}
 tickFormatter={formatExamLabel}
 tick={{ fill: '#64748b', fontSize: 12 }}
 dy={10}
 />
 <YAxis
 axisLine={false}
 tickLine={false}
 tick={{ fill: '#64748b', fontSize: 12 }}
 dx={-10}
 />
 <Tooltip
 cursor={{ fill: '#f1f5f9', opacity: 0.5 }}
 contentStyle={{
 borderRadius: '8px',
 border: '1px solid #e2e8f0',
 boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)',
 fontSize: '12px',
 }}
 />
 <Bar dataKey="count" name="Questions Practiced" radius={[4, 4, 0, 0]} barSize={40}>
 {stats.top_exams.map((entry, index) => (
 <Cell key={`cell-${index}`} fill={['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'][index % 5]} />
 ))}
 </Bar>
 </BarChart>
 </ResponsiveContainer>
 )}
 </div>
 </div>

 {/* Security Status */}
 <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-slate-800 shadow-sm p-6 rounded-xl flex flex-col items-center justify-center text-center">
 <div className="w-16 h-16 bg-emerald-50 dark:bg-emerald-50 dark:bg-emerald-900 rounded-full flex items-center justify-center mb-4">
 <ShieldCheck className="w-8 h-8 text-emerald-500" />
 </div>
 <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-2">Security Monitor</h3>
 <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed mb-6">IP tracking and user activity monitoring are active.</p>

 <div className="w-full space-y-3">
 <div className="flex items-center justify-between p-3 bg-slate-50 dark:bg-[#0A0A0A] rounded-lg border border-slate-100 dark:border-slate-800">
 <span className="text-sm font-medium text-slate-600 dark:text-slate-400">Blocked IPs</span>
 <span className="text-sm font-semibold text-slate-900 dark:text-white">{stats?.active_bans_count || 0}</span>
 </div>
 <div className="flex items-center justify-between p-3 bg-emerald-50 dark:bg-emerald-50 dark:bg-emerald-900 rounded-lg border border-emerald-100 dark:border-emerald-900/30">
 <span className="text-sm font-medium text-emerald-700 dark:text-emerald-500">Status</span>
 <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-2">
 <div className="w-2 h-2 rounded-full bg-emerald-500" />
 Operational
 </span>
 </div>
 </div>
 </div>
 </div>

 {/* Recent Activity Table */}
 <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-slate-800 shadow-sm rounded-xl overflow-hidden">
 <div className="px-6 py-5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3">
 <Clock className="w-5 h-5 text-slate-400" />
 <div>
 <h3 className="text-base font-semibold text-slate-900 dark:text-white">Recent Activity</h3>
 <p className="text-sm text-slate-500 dark:text-slate-400">Live feed of student interactions</p>
 </div>
 </div>

 <div className="divide-y divide-slate-100 dark:divide-slate-800">
 {stats?.recent_activity?.map((item, idx) => (
 <div key={idx} className="flex items-center justify-between px-6 py-4 hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-50 dark:bg-slate-800 transition-colors">
 <div className="flex items-center gap-4">
 <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400 shrink-0">
 <UserCheck className="w-4 h-4" />
 </div>
 <div>
 <p className="text-sm font-medium text-slate-900 dark:text-white">{item.title}</p>
 <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
 <span className="font-medium text-indigo-600 dark:text-indigo-400">{item.type || 'Activity'}</span> • {item.description}
 </p>
 </div>
 </div>
 <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
 {new Date(item.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
 </span>
 </div>
 )) || (
 <div className="text-center py-12">
 <Clock className="w-8 h-8 text-slate-300 dark:text-slate-600 dark:text-slate-400 mx-auto mb-3" />
 <p className="text-sm text-slate-500 dark:text-slate-400">No recent activity recorded</p>
 </div>
 )}
 </div>
 </div>
 </div>
 );
}
