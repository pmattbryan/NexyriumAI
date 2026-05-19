import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, MessageSquare, Search, Trash2, Pin, PinOff, Moon, Sun, LogOut, ChevronLeft, Sparkles, Settings } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import moment from 'moment';

export default function Sidebar({ conversations, activeId, onSelect, onNew, onDelete, onPin, darkMode, onToggleDark, onLogout, collapsed, onToggleCollapse, user }) {
  const [search, setSearch] = useState('');
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
  const expandedWidth = isMobile ? Math.min(window.innerWidth * 0.88, 340) : 288;

  const filtered = conversations.filter(c => c.title.toLowerCase().includes(search.toLowerCase()));

  const grouped = {
    pinned: filtered.filter(c => c.pinned),
    today: filtered.filter(c => !c.pinned && moment(c.updated_date).isSame(moment(), 'day')),
    week: filtered.filter(c => !c.pinned && !moment(c.updated_date).isSame(moment(), 'day') && moment(c.updated_date).isAfter(moment().subtract(7, 'days'))),
    older: filtered.filter(c => !c.pinned && moment(c.updated_date).isBefore(moment().subtract(7, 'days'))),
  };

  if (collapsed) {
    return (
      <motion.div
        initial={{ width: 288 }}
        animate={{ width: 56 }}
        transition={{ type: 'spring', stiffness: 300, damping: 30 }}
        className="h-full bg-sidebar border-r border-sidebar-border flex flex-col items-center py-3 gap-2 overflow-hidden"
      >
        <Button variant="ghost" size="icon" onClick={onToggleCollapse} className="text-muted-foreground hover:text-foreground">
          <MessageSquare className="h-5 w-5" />
        </Button>
        <Button variant="ghost" size="icon" onClick={onNew} className="text-primary hover:bg-accent">
          <Plus className="h-5 w-5" />
        </Button>
        <div className="flex-1" />
        <Button variant="ghost" size="icon" onClick={onToggleDark} className="text-muted-foreground">
          {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </Button>
      </motion.div>
    );
  }

  const Section = ({ label, items }) => items.length === 0 ? null : (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="mb-3"
    >
      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/60 px-3 mb-1">{label}</p>
      <AnimatePresence>
        {items.map(c => (
          <motion.div
            key={c.id}
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -12, height: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            onClick={() => onSelect(c.id)}
            className={cn(
              "group flex items-center gap-2 px-3 py-3 md:py-2 mx-1 rounded-lg cursor-pointer text-sm transition-colors duration-150 relative",
              activeId === c.id
                ? "bg-accent text-accent-foreground font-medium"
                : "text-sidebar-foreground hover:bg-accent/50"
            )}
          >
            {activeId === c.id && (
              <motion.div
                layoutId="activeConv"
                className="absolute inset-0 bg-accent rounded-lg"
                style={{ zIndex: -1 }}
                transition={{ type: 'spring', stiffness: 350, damping: 30 }}
              />
            )}
            <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-50" />
            <span className="truncate flex-1">{c.title}</span>
            <div className="flex md:flex md:opacity-0 md:group-hover:opacity-100 items-center gap-0.5 transition-opacity">
              <motion.button whileTap={{ scale: 0.85 }} onClick={e => { e.stopPropagation(); onPin(c.id); }} className="p-1.5 md:p-1 rounded hover:bg-background/50 transition-colors">
                {c.pinned ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
              </motion.button>
              <motion.button whileTap={{ scale: 0.85 }} onClick={e => { e.stopPropagation(); onDelete(c.id); }} className="p-1.5 md:p-1 rounded hover:bg-destructive/20 text-destructive transition-colors">
                <Trash2 className="h-3 w-3" />
              </motion.button>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </motion.div>
  );

  return (
    <motion.div
      initial={isMobile ? false : { width: 56 }}
      animate={{ width: expandedWidth }}
      transition={{ type: 'spring', stiffness: 300, damping: 30 }}
      className="h-full bg-sidebar border-r border-sidebar-border flex flex-col overflow-hidden"
    >
      <div className="p-4 md:p-3 flex items-center gap-2">
        <div className="flex-1 flex items-center gap-2">
          <motion.div
            whileHover={{ rotate: 15, scale: 1.1 }}
            transition={{ type: 'spring', stiffness: 300 }}
            className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center cursor-pointer"
          >
            <span className="text-primary-foreground font-bold text-sm">N</span>
          </motion.div>
          <span className="font-semibold text-sm">Nexyrium AI</span>
        </div>
        <Button variant="ghost" size="icon" className="h-9 w-9 md:h-7 md:w-7 text-muted-foreground" onClick={onToggleCollapse}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
      </div>

      <div className="px-4 md:px-3 mb-2">
        <motion.div whileHover={{ scale: 1.01 }} whileTap={{ scale: 0.99 }}>
          <Button onClick={onNew} className="w-full justify-start gap-2 h-11 md:h-9 text-sm" variant="outline">
            <Plus className="h-4 w-4" /> New Chat
          </Button>
        </motion.div>
      </div>

      <div className="px-4 md:px-3 mb-2">
        <Link to="/studio">
          <motion.div whileHover={{ scale: 1.01 }} whileTap={{ scale: 0.99 }}>
            <Button className="w-full justify-start gap-2 h-11 md:h-9 text-sm bg-gradient-to-r from-primary/10 to-pink-500/10 border border-primary/20 text-primary hover:bg-primary/20" variant="outline">
              <Sparkles className="h-4 w-4" /> Image Studio
            </Button>
          </motion.div>
        </Link>
      </div>

      <div className="px-4 md:px-3 mb-2">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            placeholder="Search chats..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="h-10 md:h-8 pl-8 text-sm md:text-xs bg-secondary/50 border-0 focus:ring-1 focus:ring-primary/30 transition-shadow"
          />
        </div>
      </div>

      <ScrollArea className="flex-1 scrollbar-thin">
        <div className="py-1">
          <Section label="Pinned" items={grouped.pinned} />
          <Section label="Today" items={grouped.today} />
          <Section label="This Week" items={grouped.week} />
          <Section label="Older" items={grouped.older} />
        </div>
      </ScrollArea>

      <div className="p-4 md:p-3 border-t border-sidebar-border space-y-2">
        {user && (
          <Link to="/profile">
            <motion.div whileHover={{ scale: 1.01, x: 2 }} whileTap={{ scale: 0.99 }}
              className="flex items-center gap-2.5 px-2 py-3 md:py-2 rounded-lg hover:bg-accent/50 transition-colors cursor-pointer">
              <div className="h-7 w-7 rounded-full bg-primary/20 flex items-center justify-center text-xs font-semibold text-primary shrink-0">
                {user.full_name?.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2) || '?'}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium truncate">{user.full_name || 'User'}</p>
                <p className="text-[10px] text-muted-foreground truncate">{user.email}</p>
              </div>
              <Settings className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            </motion.div>
          </Link>
        )}
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={onToggleDark} className="flex-1 justify-start gap-2 text-xs text-muted-foreground h-10 md:h-8 hover:text-foreground transition-colors">
            <motion.div whileTap={{ rotate: 30 }} transition={{ duration: 0.2 }}>
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </motion.div>
            {darkMode ? 'Light Mode' : 'Dark Mode'}
          </Button>
          <motion.div whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }}>
            <Button variant="ghost" size="icon" onClick={onLogout} className="h-10 w-10 md:h-8 md:w-8 text-muted-foreground hover:text-destructive transition-colors">
              <LogOut className="h-3.5 w-3.5" />
            </Button>
          </motion.div>
        </div>
      </div>
    </motion.div>
  );
}
