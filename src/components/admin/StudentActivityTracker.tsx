import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Badge } from '@/components/ui/badge';
import { format } from 'date-fns';
import { Loader2, Activity, Calendar, FileText, CreditCard, Clock, PlayCircle, LogIn, ShieldCheck, PenTool } from 'lucide-react';

interface StudentActivityTrackerProps {
  userId: string | null;
  userName: string;
  isOpen: boolean;
  onClose: () => void;
}

export function StudentActivityTracker({ userId, userName, isOpen, onClose }: StudentActivityTrackerProps) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen && userId) {
      fetchTrackingData();
    }
  }, [isOpen, userId]);

  const fetchTrackingData = async () => {
    setLoading(true);
    try {
      const { data: result, error } = await supabase.rpc('get_student_tracking_data', {
        target_user_id: userId
      });

      if (error) throw error;
      setData(result);
    } catch (error) {
      console.error('Error fetching tracking data:', error);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl max-h-[85vh] flex flex-col p-0 overflow-hidden bg-slate-50 dark:bg-[#0A0A0A]">
        <DialogHeader className="p-6 pb-2 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-card">
          <DialogTitle className="flex items-center gap-2 text-xl font-black">
            <Activity className="w-5 h-5 text-indigo-500" />
            Activity Tracker: {userName}
          </DialogTitle>
          <DialogDescription>
            Comprehensive evidence of account usage, logins, content access, and billing status.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-hidden flex flex-col p-6">
          {loading ? (
            <div className="flex-1 flex items-center justify-center">
              <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
            </div>
          ) : !data ? (
            <div className="flex-1 flex items-center justify-center text-slate-500">
              No tracking data found or error loading data.
            </div>
          ) : (
            <Tabs defaultValue="overview" className="flex-1 flex flex-col overflow-hidden">
              <TabsList className="grid grid-cols-7 w-full bg-slate-100 dark:bg-slate-900 rounded-xl mb-4">
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="logins" className="flex items-center gap-1">
                  <LogIn className="w-3 h-3" /> Logins
                  {data.login_history?.length > 0 && (
                    <span className="ml-1 bg-indigo-500 text-white text-[10px] font-bold rounded-full px-1.5 py-0.5 leading-none">{data.login_history.length}</span>
                  )}
                </TabsTrigger>
                <TabsTrigger value="content">Content</TabsTrigger>
                <TabsTrigger value="practice">Practice</TabsTrigger>
                <TabsTrigger value="tests">Mock Tests</TabsTrigger>
                <TabsTrigger value="billing">Billing</TabsTrigger>
                <TabsTrigger value="logs">Raw Logs</TabsTrigger>
              </TabsList>

              <ScrollArea className="flex-1 h-full pr-4">
                <TabsContent value="overview" className="space-y-4 mt-0">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-white dark:bg-card p-4 rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm">
                      <h4 className="text-sm font-bold uppercase text-slate-400 mb-3 flex items-center gap-2">
                        <Calendar className="w-4 h-4" /> Account Details
                      </h4>
                      <div className="space-y-3 text-sm">
                        <div className="flex justify-between">
                          <span className="text-slate-500">Created At:</span>
                          <span className="font-mono font-medium">{data.profile?.created_at ? format(new Date(data.profile.created_at), 'PPP pp') : 'N/A'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Last Login:</span>
                          <span className="font-mono font-medium text-indigo-600 dark:text-indigo-400">
                            {data.profile?.last_sign_in_at ? format(new Date(data.profile.last_sign_in_at), 'PPP pp') : 'N/A'}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Current Plan:</span>
                          <Badge variant="secondary" className="uppercase">{data.profile?.subscription_tier || 'Free'}</Badge>
                        </div>
                      </div>
                    </div>

                    <div className="bg-white dark:bg-card p-4 rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm">
                      <h4 className="text-sm font-bold uppercase text-slate-400 mb-3 flex items-center gap-2">
                        <Activity className="w-4 h-4" /> Usage Summary
                      </h4>
                      <div className="space-y-3 text-sm">
                        <div className="flex justify-between">
                          <span className="text-slate-500">Total Logins Recorded:</span>
                          <span className="font-black text-lg text-indigo-600">{data.login_history?.length || 0}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Content Interactions:</span>
                          <span className="font-black text-lg">{data.course_progress?.length || 0}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Practice Qs Answered:</span>
                          <span className="font-black text-lg">{data.practice_sessions?.length || 0}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Mock Tests Attempted:</span>
                          <span className="font-black text-lg">{data.tests?.length || 0}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Payments/Transactions:</span>
                          <span className="font-black text-lg">{data.transactions?.length || 0}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </TabsContent>

                <TabsContent value="logins" className="mt-0">
                  <div className="bg-white dark:bg-card rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
                    {!data.login_history || data.login_history.length === 0 ? (
                      <div className="p-8 text-center">
                        <LogIn className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                        <p className="text-slate-500 font-medium">No login events recorded in the audit log.</p>
                        <p className="text-slate-400 text-xs mt-1">The audit log only captures events from when it was enabled on your Supabase project.</p>
                      </div>
                    ) : (
                      <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800">
                          <tr>
                            <th className="p-3 font-bold text-slate-500 uppercase text-xs">#</th>
                            <th className="p-3 font-bold text-slate-500 uppercase text-xs">Date &amp; Time</th>
                            <th className="p-3 font-bold text-slate-500 uppercase text-xs">Event</th>
                            <th className="p-3 font-bold text-slate-500 uppercase text-xs">IP Address</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {data.login_history?.map((entry: any, i: number) => (
                            <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                              <td className="p-3 text-slate-400 font-mono text-xs">{data.login_history.length - i}</td>
                              <td className="p-3 font-mono text-xs">
                                <div className="font-semibold text-slate-700 dark:text-slate-200">{format(new Date(entry.created_at), 'MMM dd, yyyy')}</div>
                                <div className="text-slate-400">{format(new Date(entry.created_at), 'HH:mm:ss')}</div>
                              </td>
                              <td className="p-3">
                                {entry.event_type === 'login' || entry.event_type === 'user_signedin' ? (
                                  <Badge className="bg-emerald-500 text-white gap-1"><LogIn className="w-3 h-3" /> Sign In</Badge>
                                ) : entry.event_type === 'token_refreshed' ? (
                                  <Badge variant="outline" className="text-blue-500 border-blue-200 gap-1"><ShieldCheck className="w-3 h-3" /> Session Refresh</Badge>
                                ) : (
                                  <Badge variant="secondary" className="uppercase text-[10px]">{entry.event_type}</Badge>
                                )}
                              </td>
                              <td className="p-3 font-mono text-xs text-slate-500">{entry.ip_address || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </TabsContent>

                <TabsContent value="content" className="mt-0">
                  <div className="bg-white dark:bg-card rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
                    {data.course_progress?.length === 0 ? (
                      <div className="p-8 text-center text-slate-500">No course activity recorded.</div>
                    ) : (
                      <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800">
                          <tr>
                            <th className="p-3 font-bold text-slate-500 uppercase text-xs">Date</th>
                            <th className="p-3 font-bold text-slate-500 uppercase text-xs">Course</th>
                            <th className="p-3 font-bold text-slate-500 uppercase text-xs">Type</th>
                            <th className="p-3 font-bold text-slate-500 uppercase text-xs">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {data.course_progress?.map((cp: any, i: number) => (
                            <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                              <td className="p-3 font-mono text-xs">{format(new Date(cp.updated_at), 'MMM dd, yyyy HH:mm')}</td>
                              <td className="p-3 font-medium">
                                <div className="font-bold">{cp.course_title || 'Unknown Course'}</div>
                                {cp.lecture_title && <div className="text-xs text-slate-500 mt-1">{cp.lecture_title}</div>}
                              </td>
                              <td className="p-3">
                                {cp.lecture_id ? (
                                  <Badge variant="outline" className="text-blue-500 bg-blue-50 border-blue-200"><PlayCircle className="w-3 h-3 mr-1" /> Lecture</Badge>
                                ) : cp.pdf_id ? (
                                  <Badge variant="outline" className="text-orange-500 bg-orange-50 border-orange-200"><FileText className="w-3 h-3 mr-1" /> PDF</Badge>
                                ) : (
                                  <Badge variant="outline">Unknown</Badge>
                                )}
                              </td>
                              <td className="p-3">
                                {cp.completed ? <Badge className="bg-emerald-500">Completed</Badge> : <Badge variant="secondary">Viewed/In-progress</Badge>}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </TabsContent>

                <TabsContent value="practice" className="mt-0">
                  <div className="bg-white dark:bg-card rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
                    {data.practice_sessions?.length === 0 ? (
                      <div className="p-8 text-center text-slate-500">No practice questions answered.</div>
                    ) : (
                      <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800">
                          <tr>
                            <th className="p-3 font-bold text-slate-500 uppercase text-xs">Date</th>
                            <th className="p-3 font-bold text-slate-500 uppercase text-xs">Exam Type</th>
                            <th className="p-3 font-bold text-slate-500 uppercase text-xs">Subject / Topic</th>
                            <th className="p-3 font-bold text-slate-500 uppercase text-xs">Result</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {data.practice_sessions?.map((p: any, i: number) => (
                            <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                              <td className="p-3 font-mono text-xs">{format(new Date(p.created_at), 'MMM dd, yyyy HH:mm')}</td>
                              <td className="p-3 font-medium uppercase text-xs">
                                <Badge variant="outline"><PenTool className="w-3 h-3 mr-1" /> {p.exam_type}</Badge>
                              </td>
                              <td className="p-3 font-medium text-xs">
                                <div>{p.subject}</div>
                                {p.topic && <div className="text-slate-500 text-[10px] uppercase mt-1">{p.topic}</div>}
                              </td>
                              <td className="p-3">
                                {p.is_correct ? (
                                  <Badge className="bg-emerald-500 text-white border-transparent">Correct</Badge>
                                ) : (
                                  <Badge variant="secondary" className="text-rose-500">Incorrect</Badge>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </TabsContent>

                <TabsContent value="tests" className="mt-0">
                  <div className="bg-white dark:bg-card rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
                    {data.tests?.length === 0 ? (
                      <div className="p-8 text-center text-slate-500">No test attempts recorded.</div>
                    ) : (
                      <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800">
                          <tr>
                            <th className="p-3 font-bold text-slate-500 uppercase text-xs">Date Started</th>
                            <th className="p-3 font-bold text-slate-500 uppercase text-xs">Exam Type</th>
                            <th className="p-3 font-bold text-slate-500 uppercase text-xs">Status</th>
                            <th className="p-3 font-bold text-slate-500 uppercase text-xs">Score</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {data.tests?.map((t: any, i: number) => (
                            <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                              <td className="p-3 font-mono text-xs">{format(new Date(t.created_at), 'MMM dd, yyyy HH:mm')}</td>
                              <td className="p-3 font-medium uppercase">{t.exam_type}</td>
                              <td className="p-3">
                                <Badge variant={t.status === 'completed' ? 'default' : 'secondary'} className={t.status === 'completed' ? 'bg-emerald-500' : ''}>
                                  {t.status}
                                </Badge>
                              </td>
                              <td className="p-3 font-black">{t.score ?? '-'}/{t.total_questions || '-'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </TabsContent>

                <TabsContent value="billing" className="mt-0">
                  <div className="bg-white dark:bg-card rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
                    {data.transactions?.length === 0 ? (
                      <div className="p-8 text-center text-slate-500">No transactions recorded.</div>
                    ) : (
                      <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800">
                          <tr>
                            <th className="p-3 font-bold text-slate-500 uppercase text-xs">Date</th>
                            <th className="p-3 font-bold text-slate-500 uppercase text-xs">Type</th>
                            <th className="p-3 font-bold text-slate-500 uppercase text-xs">Details</th>
                            <th className="p-3 font-bold text-slate-500 uppercase text-xs">Amount</th>
                            <th className="p-3 font-bold text-slate-500 uppercase text-xs">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {data.transactions?.map((tx: any, i: number) => (
                            <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                              <td className="p-3 font-mono text-xs">{format(new Date(tx.created_at), 'MMM dd, yyyy HH:mm')}</td>
                              <td className="p-3">
                                <Badge variant="outline" className="uppercase text-[10px]"><CreditCard className="w-3 h-3 mr-1" /> {tx.type}</Badge>
                              </td>
                              <td className="p-3 text-xs font-medium">{tx.details || '-'}</td>
                              <td className="p-3 font-mono font-bold">
                                {tx.amount} {tx.currency}
                              </td>
                              <td className="p-3">
                                <Badge variant="outline" className={tx.status === 'completed' ? 'border-emerald-500 text-emerald-600' : 'border-rose-500 text-rose-600'}>
                                  {tx.status}
                                </Badge>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </TabsContent>

                <TabsContent value="logs" className="mt-0">
                  <div className="bg-white dark:bg-card rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
                    {data.activity_logs?.length === 0 ? (
                      <div className="p-8 text-center text-slate-500">No manual activity logs recorded. (Feature may be newly enabled)</div>
                    ) : (
                      <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800">
                          <tr>
                            <th className="p-3 font-bold text-slate-500 uppercase text-xs">Date</th>
                            <th className="p-3 font-bold text-slate-500 uppercase text-xs">Action</th>
                            <th className="p-3 font-bold text-slate-500 uppercase text-xs">Metadata</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {data.activity_logs?.map((log: any, i: number) => (
                            <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                              <td className="p-3 font-mono text-xs whitespace-nowrap"><Clock className="inline w-3 h-3 mr-1 text-slate-400" />{format(new Date(log.created_at), 'MMM dd, yyyy HH:mm')}</td>
                              <td className="p-3">
                                <Badge variant="secondary" className="uppercase font-bold">{log.action_type}</Badge>
                              </td>
                              <td className="p-3 font-mono text-[10px] text-slate-500 break-all max-w-[300px]">
                                {JSON.stringify(log.metadata)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </TabsContent>
              </ScrollArea>
            </Tabs>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
