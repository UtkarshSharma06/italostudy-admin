import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
 Settings,
 Shield,
 Zap,
 AlertTriangle,
 RefreshCw,
 Save,
 LayoutDashboard,
 Lock,
 Mail,
 KeyRound
} from 'lucide-react';
import { toast } from 'sonner';
import PaymentConfig from '@/components/admin/PaymentConfig';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp';

export default function SystemConfig({ permissions, isSuperAdmin }: { permissions?: any, isSuperAdmin?: boolean }) {
 const canEdit = isSuperAdmin || permissions?.can_edit === true;
 
 // PIN Lock State
 const [isCheckingPinState, setIsCheckingPinState] = useState(true);
 const [isPinSetup, setIsPinSetup] = useState(false);
 const [isUnlocked, setIsUnlocked] = useState(false);
 const [pinInput, setPinInput] = useState("");
 const [isVerifying, setIsVerifying] = useState(false);
 
 // Password Recovery State
 const [isPasswordResetMode, setIsPasswordResetMode] = useState(false);
 const [passwordInput, setPasswordInput] = useState("");
 const [isResetting, setIsResetting] = useState(false);

 const [isSaving, setIsSaving] = useState(false);
 const [isLoading, setIsLoading] = useState(true);
 const [config, setConfig] = useState({
 maintenance_mode: false,
 support_email: 'contact@italostudy.com',
 site_name: 'ItaloStudy',
 allow_registrations: true,
 enable_community: true,
 page_configs: {
 '/subjects': { enabled: true, message: "" },
 '/practice': { enabled: true, message: "" },
 '/learning': { enabled: false, message: "The Learning Hub is currently under development. We're working hard to bring you the best content!" },
 '/community': { enabled: true, message: "" },
 '/mock-exams': { enabled: true, message: "" },
 '/analytics': { enabled: true, message: "" },
 '/settings': { enabled: true, message: "" },
 '/store': { enabled: true, message: "" },
 }
 });

 useEffect(() => {
 checkPinStatus();
 }, []);

 const checkPinStatus = async () => {
 setIsCheckingPinState(true);
 try {
 const { data, error } = await supabase.rpc('is_admin_pin_set');
 if (error) throw error;
 setIsPinSetup(!!data);
 } catch (err: any) {
 console.error("Error checking PIN status:", err);
 // Default to setup if it fails so they aren't completely locked out if RPC is missing
 setIsPinSetup(false); 
 } finally {
 setIsCheckingPinState(false);
 }
 };

 const handlePinComplete = async (value: string) => {
 setPinInput(value);
 if (value.length !== 4) return;

 setIsVerifying(true);
 try {
 if (!isPinSetup) {
 // Set new PIN
 const { error } = await supabase.rpc('set_admin_pin', { new_pin: value });
 if (error) throw error;
 toast.success('Admin PIN securely set!');
 setIsPinSetup(true);
 setIsUnlocked(true);
 fetchSettings();
 } else {
 // Verify existing PIN
 const { data, error } = await supabase.rpc('verify_admin_pin', { pin: value });
 if (error) throw error;
 
 if (data === true) {
 toast.success('Access Granted');
 setIsUnlocked(true);
 fetchSettings();
 } else {
 toast.error('Incorrect PIN');
 setPinInput(""); // reset
 }
 }
 } catch (err: any) {
 toast.error(err.message || 'Error processing PIN');
 setPinInput("");
 } finally {
 setIsVerifying(false);
 }
 };

 const handleRecoverPin = async () => {
 if (!passwordInput) return;
 setIsResetting(true);
 try {
 const { data: userData } = await supabase.auth.getUser();
 if (!userData.user?.email) throw new Error("Could not identify current user email.");

 const { error } = await supabase.auth.signInWithPassword({
 email: userData.user.email,
 password: passwordInput
 });

 if (error) throw error;

 // Password is correct! Clear the PIN.
 const { error: resetError } = await supabase.rpc('clear_admin_pin');
 if (resetError) throw resetError;

 toast.success("Security verified. You can now set a new PIN.");
 setIsPasswordResetMode(false);
 setPasswordInput("");
 setPinInput("");
 setIsPinSetup(false);
 } catch (err: any) {
 toast.error("Authentication failed: " + err.message);
 } finally {
 setIsResetting(false);
 }
 };

 const handleChangePin = async () => {
 try {
 const { error } = await supabase.rpc('clear_admin_pin');
 if (error) throw error;
 toast.success("Current PIN cleared. Please set a new one.");
 setPinInput("");
 setIsPinSetup(false);
 setIsUnlocked(false);
 } catch (err: any) {
 toast.error("Failed to change PIN: " + err.message);
 }
 };

 const fetchSettings = async () => {
 try {
 const { data, error } = await supabase
 .from('system_settings')
 .select('*')
 .neq('key', 'admin_pin_config'); // Prevent PIN from being sent in the network payload

 if (error) throw error;

 const newConfig = { ...config };
 data?.forEach(setting => {
 if (setting.key === 'maintenance_mode') {
 const val = setting.value;
 newConfig.maintenance_mode = val === true || (typeof val === 'object' && val !== null && (val as any).active === true);
 }
 if (setting.key === 'allow_registrations') newConfig.allow_registrations = setting.value as boolean;
 if (setting.key === 'enable_community') newConfig.enable_community = setting.value as boolean;
 if (setting.key === 'is_review_collector_enabled') (newConfig as any).is_review_collector_enabled = setting.value as boolean;
 if (setting.key === 'page_configs') newConfig.page_configs = { ...newConfig.page_configs, ...(setting.value as any) };
 if (setting.key === 'site_config') {
 const val = setting.value as any;
 newConfig.site_name = val.site_name;
 newConfig.support_email = val.support_email;
 }
 });
 setConfig(newConfig);
 } catch (err: any) {
 console.error("Error fetching settings:", err);
 } finally {
 setIsLoading(false);
 }
 };

 const handleSave = async () => {
 setIsSaving(true);
 try {
 const user = (await supabase.auth.getUser()).data.user;
 const updates = [
 {
 key: 'maintenance_mode',
 value: config.maintenance_mode
 ? { active: true, started_at: new Date().toISOString() }
 : false,
 updated_by: user?.id
 },
 { key: 'allow_registrations', value: config.allow_registrations, updated_by: user?.id },
 { key: 'enable_community', value: config.enable_community, updated_by: user?.id },
 { key: 'is_review_collector_enabled', value: (config as any).is_review_collector_enabled, updated_by: user?.id },
 { key: 'page_configs', value: config.page_configs, updated_by: user?.id },
 { key: 'site_config', value: { site_name: config.site_name, support_email: config.support_email }, updated_by: user?.id }
 ];

 const { error } = await supabase
 .from('system_settings')
 .upsert(updates);

 if (error) throw error;
 toast.success('Settings persisted successfully!');
 } catch (err: any) {
 toast.error('Failed to save settings: ' + err.message);
 } finally {
 setIsSaving(false);
 }
 };

 const togglePage = (path: string, val: boolean) => {
 const newPageConfigs = { ...config.page_configs, [path]: { ...config.page_configs[path as keyof typeof config.page_configs], enabled: val } };
 if (path === '/community') {
 setConfig({ ...config, page_configs: newPageConfigs, enable_community: val });
 } else {
 setConfig({ ...config, page_configs: newPageConfigs });
 }
 };

 const updatePageMessage = (path: string, msg: string) => {
 setConfig({
 ...config,
 page_configs: {
 ...config.page_configs,
 [path]: { ...config.page_configs[path as keyof typeof config.page_configs], message: msg }
 }
 });
 };

 const PAGE_LABELS: Record<string, string> = {
 '/subjects': 'Subjects Portal',
 '/practice': 'Practice Engine',
 '/learning': 'Learning Hub',
 '/community': 'Community & Chat',
 '/mock-exams': 'Mock Exam System',
 '/analytics': 'Performance Analytics',
 '/settings': 'User Settings & Profile',
 '/store': 'Marketplace (Store)'
 };

 if (isCheckingPinState) {
 return (
 <div className="flex items-center justify-center min-h-[60vh]">
 <RefreshCw className="w-8 h-8 animate-spin text-indigo-500" />
 </div>
 );
 }

 if (!isUnlocked) {
 return (
 <div className="flex flex-col items-center justify-center min-h-[70vh] animate-in fade-in zoom-in-95 duration-500">
 <div className="bg-white dark:bg-slate-900 p-10 rounded-xl border border-slate-100 dark:border-slate-800 shadow-xl max-w-md w-full text-center space-y-8">
 <div className="w-20 h-20 bg-indigo-50 dark:bg-indigo-50 dark:bg-indigo-900 rounded-full flex items-center justify-center mx-auto mb-6">
 <Lock className="w-10 h-10 text-indigo-600 dark:text-indigo-400" />
 </div>
 <div>
 <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
 {isPinSetup ? "Admin Authentication" : "Setup Admin Security"}
 </h2>
 <p className="text-sm font-medium text-slate-500 dark:text-slate-400 mt-2">
 {isPinSetup 
 ? "This area is highly sensitive. Please enter your 4-digit master PIN to continue."
 : "Protect your settings page. Create a 4-digit master PIN now."}
 </p>
 </div>

 <div className="flex justify-center">
 <InputOTP 
 maxLength={4} 
 value={pinInput} 
 onChange={(val) => {
 setPinInput(val);
 if (val.length === 4) handlePinComplete(val);
 }}
 disabled={isVerifying}
 >
 <InputOTPGroup className="gap-2">
 <InputOTPSlot index={0} className="w-14 h-16 text-2xl font-black rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
 <InputOTPSlot index={1} className="w-14 h-16 text-2xl font-black rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
 <InputOTPSlot index={2} className="w-14 h-16 text-2xl font-black rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
 <InputOTPSlot index={3} className="w-14 h-16 text-2xl font-black rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
 </InputOTPGroup>
 </InputOTP>
 </div>

 {isVerifying && (
 <div className="flex items-center justify-center gap-2 text-indigo-600">
 <RefreshCw className="w-4 h-4 animate-spin" />
 <span className="text-sm font-bold">Verifying...</span>
 </div>
 )}

 {isPinSetup && !isPasswordResetMode && (
 <div className="pt-6 border-t border-slate-100 dark:border-slate-800">
 <Button 
 variant="ghost" 
 onClick={() => setIsPasswordResetMode(true)}
 className="w-full text-slate-400 hover:text-indigo-600 font-bold"
 >
 <Mail className="w-4 h-4 mr-2" />
 Forgot PIN? Verify Password
 </Button>
 </div>
 )}

 {isPasswordResetMode && (
 <div className="pt-6 border-t border-slate-100 dark:border-slate-800 space-y-4 animate-in fade-in slide-in-from-top-2">
 <Label className="text-xs font-bold text-slate-500 dark:text-slate-400">Enter your account password to reset PIN</Label>
 <Input 
 type="password" 
 placeholder="Your Supabase Password" 
 value={passwordInput}
 onChange={(e) => setPasswordInput(e.target.value)}
 className="rounded-xl h-12"
 />
 <div className="flex gap-2">
 <Button 
 variant="outline" 
 onClick={() => setIsPasswordResetMode(false)}
 className="flex-1 rounded-xl h-11"
 disabled={isResetting}
 >
 Cancel
 </Button>
 <Button 
 onClick={handleRecoverPin}
 className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl h-11 font-bold"
 disabled={isResetting || !passwordInput}
 >
 {isResetting ? <RefreshCw className="w-4 h-4 animate-spin mr-2" /> : <Shield className="w-4 h-4 mr-2" />}
 Verify
 </Button>
 </div>
 </div>
 )}
 </div>
 </div>
 );
 }

 return (
 <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700">
 <div className="flex items-center justify-between bg-white dark:bg-slate-900 p-8 rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm">
 <div className="flex items-center gap-4">
 <div className="w-12 h-12 bg-indigo-50 dark:bg-indigo-50 dark:bg-indigo-900 rounded-xl flex items-center justify-center text-indigo-600 dark:text-indigo-400">
 <Settings className="w-6 h-6" />
 </div>
 <div>
 <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">Site Settings</h2>
 <p className="text-xs font-medium text-slate-400 mt-1">Manage global platform configurations and defaults</p>
 </div>
 </div>
 <div className="flex items-center gap-3">
 <Button
 variant="outline"
 onClick={handleChangePin}
 className="rounded-xl px-6 h-12 font-bold transition-all border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-white"
 >
 <KeyRound className="w-4 h-4 mr-2" />
 Change Admin PIN
 </Button>
 <Button
 onClick={() => {
 if (!canEdit) {
 toast.error("Modification Restricted: Not allowed by super admin.");
 return;
 }
 handleSave();
 }}
 disabled={isSaving}
 className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl px-6 h-12 font-bold transition-all active:scale-95 disabled:opacity-50"
 >
 {isSaving ? <RefreshCw className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />}
 Save Settings
 </Button>
 </div>
 </div>

 <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
 {/* Core Settings */}
 <div className="space-y-8">
 <div className="bg-white dark:bg-slate-900 rounded-xl p-8 border border-slate-100 dark:border-slate-800 space-y-6 shadow-sm">
 <div className="flex items-center gap-3 mb-2">
 <Shield className="w-5 h-5 text-indigo-500" />
 <h3 className="font-bold text-slate-900 dark:text-white text-sm">General Configuration</h3>
 </div>

 <div className="space-y-4">
 <div className="space-y-2">
 <Label className="text-[10px] font-bold uppercase text-slate-400">Website Name</Label>
 <Input
 value={config.site_name}
 onChange={e => setConfig({ ...config, site_name: e.target.value })}
 disabled={!canEdit}
 className="rounded-xl border-slate-200 dark:border-slate-800"
 />
 </div>
 <div className="space-y-2">
 <Label className="text-[10px] font-bold uppercase text-slate-400">Support Email Address</Label>
 <Input
 value={config.support_email}
 onChange={e => setConfig({ ...config, support_email: e.target.value })}
 disabled={!canEdit}
 className="rounded-xl border-slate-200 dark:border-slate-800"
 />
 </div>
 </div>
 </div>

 <div className="bg-white dark:bg-slate-900 rounded-xl p-8 border border-slate-100 dark:border-slate-800 space-y-6 shadow-sm">
 <div className="flex items-center gap-3 mb-2">
 <Zap className="w-5 h-5 text-amber-500" />
 <h3 className="font-bold text-slate-900 dark:text-white text-sm">Feature Controls</h3>
 </div>

 <div className="space-y-6">
 <div className="flex items-center justify-between p-4 bg-slate-50 dark:bg-[#0A0A0A] rounded-xl border border-slate-100 dark:border-slate-800">
 <div>
 <p className="text-xs font-bold text-slate-900 dark:text-white">Maintenance Mode</p>
 <p className="text-[10px] font-medium text-slate-400 mt-0.5">Pause public access to the platform</p>
 </div>
 <Switch
 checked={config.maintenance_mode}
 onCheckedChange={val => setConfig({ ...config, maintenance_mode: val })}
 disabled={!canEdit}
 />
 </div>

 <div className="flex items-center justify-between p-4 bg-slate-50 dark:bg-[#0A0A0A] rounded-xl border border-slate-100 dark:border-slate-800">
 <div>
 <p className="text-xs font-bold text-slate-900 dark:text-white">User Registrations</p>
 <p className="text-[10px] font-medium text-slate-400 mt-0.5">Allow new students to create accounts</p>
 </div>
 <Switch
 checked={config.allow_registrations}
 onCheckedChange={val => setConfig({ ...config, allow_registrations: val })}
 disabled={!canEdit}
 />
 </div>

 <div className="flex items-center justify-between p-4 bg-amber-50 dark:bg-amber-50 dark:bg-amber-900 rounded-xl border border-amber-100 dark:border-amber-900/20">
 <div>
 <p className="text-xs font-bold text-amber-900 dark:text-amber-400">Trustpilot Collector</p>
 <p className="text-[10px] font-medium text-amber-600/70 dark:text-amber-500/50 mt-0.5">Gate mock exams behind a review screenshot</p>
 </div>
 <Switch
 checked={(config as any).is_review_collector_enabled}
 onCheckedChange={val => setConfig({ ...config, is_review_collector_enabled: val } as any)}
 disabled={!canEdit}
 />
 </div>
 </div>
 </div>
 
 <div className="bg-white dark:bg-slate-900 rounded-xl p-8 border border-slate-100 dark:border-slate-800 space-y-6 shadow-sm">
 <div className="flex items-center gap-3 mb-2">
 <Lock className="w-5 h-5 text-indigo-500" />
 <h3 className="font-bold text-slate-900 dark:text-white text-sm">Security</h3>
 </div>

 <div className="space-y-6">
 <div className="flex items-center justify-between p-4 bg-slate-50 dark:bg-[#0A0A0A] rounded-xl border border-slate-100 dark:border-slate-800">
 <div>
 <p className="text-xs font-bold text-slate-900 dark:text-white">Master PIN</p>
 <p className="text-[10px] font-medium text-slate-400 mt-0.5">Change your 4-digit security PIN</p>
 </div>
 <Button 
 variant="outline" 
 size="sm"
 onClick={handleChangePin}
 className="rounded-lg h-9 font-bold text-xs"
 >
 Change PIN
 </Button>
 </div>
 </div>
 </div>
 </div>

 {/* Page Management */}
 <div className="bg-white dark:bg-slate-900 rounded-xl p-8 border border-slate-100 dark:border-slate-800 space-y-6 shadow-sm">
 <div className="flex items-center gap-3 mb-4">
 <LayoutDashboard className="w-5 h-5 text-indigo-500" />
 <h3 className="font-bold text-slate-900 dark:text-white text-sm">Page Visibility & Development</h3>
 </div>

 <div className="space-y-4 max-h-[600px] overflow-y-auto pr-2 custom-scrollbar">
 {Object.entries(config.page_configs).map(([path, settings]) => (
 <div key={path} className="p-5 bg-slate-50 dark:bg-[#0A0A0A] rounded-[1.5rem] border border-slate-100 dark:border-slate-800 space-y-4">
 <div className="flex items-center justify-between">
 <div>
 <p className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-tight">
 {PAGE_LABELS[path] || path}
 </p>
 <p className="text-[9px] font-bold text-slate-400 uppercase ">{path}</p>
 </div>
 <Switch
 checked={settings.enabled}
 onCheckedChange={val => togglePage(path, val)}
 />
 </div>
 
 {!settings.enabled && (
 <div className="space-y-2 animate-in fade-in slide-in-from-top-2 duration-300">
 <Label className="text-[9px] font-black uppercase text-indigo-500">Custom Maintenance Message</Label>
 <Input 
 placeholder="e.g. This page is currently under development..."
 value={settings.message}
 onChange={e => updatePageMessage(path, e.target.value)}
 className="h-10 text-xs rounded-xl bg-white dark:bg-slate-900 border-indigo-100 dark:border-indigo-900/50 focus:border-indigo-500"
 />
 </div>
 )}
 </div>
 ))}
 </div>
 </div>
 </div>

 {/* Critical Warnings */}
 <div className="bg-rose-50 dark:bg-rose-900/10 rounded-xl p-8 border border-rose-100 dark:border-rose-900/20">
 <div className="flex items-start gap-4">
 <div className="w-10 h-10 bg-rose-100 dark:bg-rose-900/30 rounded-xl flex items-center justify-center text-rose-600 shrink-0">
 <AlertTriangle className="w-5 h-5" />
 </div>
 <div>
 <h4 className="text-sm font-bold text-rose-900 dark:text-rose-400 uppercase ">Important Note</h4>
 <p className="text-xs font-medium text-rose-700/70 dark:text-rose-400/70 mt-1">Changes made here affect all users globally. Please double-check your settings before saving.</p>
 </div>
 </div>
 </div>

 {/* Payment Configuration */}
 <PaymentConfig />
 </div>
 );
}
