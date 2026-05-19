import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { ArrowLeft, User, Shield, LogOut, Moon, Sun, Palette, Database, Check, Loader2, Settings } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

const SECTIONS = [
  { id: 'account', label: 'Account', icon: User },
  { id: 'preferences', label: 'Preferences', icon: Palette },
  { id: 'data', label: 'Data & Privacy', icon: Database },
  { id: 'security', label: 'Security', icon: Shield },
];

export default function Profile() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [section, setSection] = useState('account');
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('nexyrium-dark') === 'true');
  const [convCount, setConvCount] = useState(0);
  const [memoryCount, setMemoryCount] = useState(0);
  const [displayName, setDisplayName] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    loadUser();
    loadStats();
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('nexyrium-dark', darkMode);
  }, [darkMode]);

  const loadUser = async () => {
    try {
      const me = await base44.auth.me();
      setUser(me);
      setDisplayName(me.full_name || '');
    } catch { toast.error('Could not load profile'); }
    setLoading(false);
  };

  const loadStats = async () => {
    const [convs, mems] = await Promise.all([
      base44.entities.Conversation.list('-created_date', 1000),
      base44.entities.UserMemory.list('-created_date', 1000),
    ]);
    setConvCount(convs.length);
    setMemoryCount(mems.length);
  };

  const handleSaveName = async () => {
    setSaving(true);
    await base44.auth.updateMe({ full_name: displayName });
    setSaved(true);
    toast.success('Name updated!');
    setTimeout(() => setSaved(false), 2000);
    setSaving(false);
  };

  const handleClearMemory = async () => {
    if (!confirm('Clear all AI memories? This cannot be undone.')) return;
    const mems = await base44.entities.UserMemory.list('-created_date', 1000);
    await Promise.all(mems.map(m => base44.entities.UserMemory.delete(m.id)));
    setMemoryCount(0);
    toast.success('Memory cleared');
  };

  const handleClearHistory = async () => {
    if (!confirm('Delete all conversations? This cannot be undone.')) return;
    const convs = await base44.entities.Conversation.list('-created_date', 1000);
    await Promise.all(convs.map(c => base44.entities.Conversation.delete(c.id)));
    setConvCount(0);
    toast.success('Conversation history cleared');
  };

  const initials = user?.full_name?.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2) || '?';

  if (loading) return (
    <div className="h-screen flex items-center justify-center bg-background">
      <Loader2 className="h-6 w-6 animate-spin text-primary" />
    </div>
  );

  return (
    <div className="h-screen flex flex-col bg-background">
      <header className="h-12 flex items-center px-4 border-b border-border bg-card/50 backdrop-blur-sm shrink-0 gap-3">
        <Link to="/"><Button variant="ghost" size="icon" className="h-8 w-8"><ArrowLeft className="h-4 w-4" /></Button></Link>
        <span className="font-semibold text-sm">Account &amp; Settings</span>
      </header>

      <div className="flex-1 flex overflow-hidden">
        <div className="w-56 border-r border-border bg-card/30 p-3 flex flex-col gap-1 shrink-0">
          {SECTIONS.map(s => (
            <button key={s.id} onClick={() => setSection(s.id)}
              className={cn("flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-all text-left w-full",
                section === s.id ? "bg-accent text-accent-foreground font-medium" : "text-muted-foreground hover:bg-accent/50 hover:text-foreground")}>
              <s.icon className="h-4 w-4" />
              {s.label}
            </button>
          ))}
          <div className="flex-1" />
          <Separator className="my-2" />
          <button onClick={() => base44.auth.logout()}
            className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-destructive hover:bg-destructive/10 transition-all w-full">
            <LogOut className="h-4 w-4" /> Sign Out
          </button>
        </div>

        <div className="flex-1 overflow-auto p-6">
          <div className="max-w-lg space-y-6">

            {section === 'account' && (
              <>
                <div className="flex items-center gap-4 p-5 rounded-2xl border border-border bg-card">
                  <Avatar className="h-16 w-16">
                    <AvatarImage src={user?.avatar_url} />
                    <AvatarFallback className="bg-primary/10 text-primary text-xl font-semibold">{initials}</AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold truncate">{user?.full_name || 'User'}</p>
                    <p className="text-sm text-muted-foreground truncate">{user?.email}</p>
                    <Badge variant="outline" className="mt-1 text-xs">Free Plan</Badge>
                  </div>
                </div>

                <div className="p-5 rounded-2xl border border-border bg-card space-y-4">
                  <h3 className="font-medium text-sm">Profile Information</h3>
                  <div className="space-y-2">
                    <Label className="text-xs">Display Name</Label>
                    <div className="flex gap-2">
                      <Input value={displayName} onChange={e => setDisplayName(e.target.value)} className="h-9 text-sm" />
                      <Button size="sm" onClick={handleSaveName} disabled={saving} className="h-9 gap-1.5">
                        {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : saved ? <Check className="h-3.5 w-3.5" /> : null}
                        Save
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs">Email</Label>
                    <div className="flex items-center gap-2">
                      <Input value={user?.email || ''} disabled className="h-9 text-sm" />
                      <Badge variant="outline" className="text-xs text-green-600 border-green-200 shrink-0">Verified</Badge>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {[
                    { label: 'Conversations', value: convCount, emoji: '💬' },
                    { label: 'AI Memories', value: memoryCount, emoji: '🧠' },
                  ].map(s => (
                    <div key={s.label} className="p-4 rounded-2xl border border-border bg-card text-center">
                      <p className="text-2xl font-bold">{s.value}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{s.emoji} {s.label}</p>
                    </div>
                  ))}
                </div>
              </>
            )}

            {section === 'preferences' && (
              <div className="p-5 rounded-2xl border border-border bg-card space-y-4">
                <h3 className="font-medium text-sm">Appearance</h3>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    {darkMode ? <Moon className="h-4 w-4 text-primary" /> : <Sun className="h-4 w-4 text-yellow-500" />}
                    <div>
                      <p className="text-sm font-medium">Dark Mode</p>
                      <p className="text-xs text-muted-foreground">Switch between light and dark themes</p>
                    </div>
                  </div>
                  <Switch checked={darkMode} onCheckedChange={setDarkMode} />
                </div>
              </div>
            )}

            {section === 'data' && (
              <div className="p-5 rounded-2xl border border-border bg-card space-y-4">
                <h3 className="font-medium text-sm">Your Data</h3>
                <div className="space-y-3">
                  <div className="flex items-center justify-between py-2">
                    <div>
                      <p className="text-sm font-medium">Conversation History</p>
                      <p className="text-xs text-muted-foreground">{convCount} saved conversations</p>
                    </div>
                    <Button variant="outline" size="sm" className="text-xs h-8 text-destructive border-destructive/30 hover:bg-destructive/10" onClick={handleClearHistory}>
                      Clear All
                    </Button>
                  </div>
                  <Separator />
                  <div className="flex items-center justify-between py-2">
                    <div>
                      <p className="text-sm font-medium">AI Memory</p>
                      <p className="text-xs text-muted-foreground">{memoryCount} stored facts about you</p>
                    </div>
                    <Button variant="outline" size="sm" className="text-xs h-8 text-destructive border-destructive/30 hover:bg-destructive/10" onClick={handleClearMemory}>
                      Clear Memory
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {section === 'security' && (
              <div className="p-5 rounded-2xl border border-border bg-card space-y-4">
                <h3 className="font-medium text-sm">Security</h3>
                <div className="space-y-3 text-sm">
                  {[
                    { label: 'Authentication', value: 'Platform-managed OAuth + JWT', emoji: '🔐' },
                    { label: 'Session', value: 'Secure, auto-refreshing tokens', emoji: '🛡️' },
                    { label: 'Data encryption', value: 'Encrypted at rest and in transit', emoji: '🔒' },
                    { label: 'Login provider', value: user?.provider || 'Email / Google', emoji: '✅' },
                  ].map(item => (
                    <div key={item.label} className="flex items-start gap-3 py-2">
                      <span className="text-base">{item.emoji}</span>
                      <div className="flex-1">
                        <p className="font-medium">{item.label}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{item.value}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}