import { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { base44 } from '@/api/base44Client';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Menu, Brain, Globe, Code2, Palette, BookOpen, Lightbulb } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import Sidebar from '../components/Sidebar';
import ChatMessage from '../components/ChatMessage';
import ChatInput from '../components/ChatInput';
import WelcomeScreen from '../components/WelcomeScreen';
import { orchestrate, detectImageRequest } from '../lib/agentOrchestrator';
import { getMemoryContext, extractAndSaveMemories } from '../lib/memoryManager';
import { supabase } from '@/lib/supabaseClient';
import { toast } from 'sonner';
import { useAuth } from '@/lib/AuthContext';

const AGENT_LABELS = {
  reasoning: { icon: Brain, label: 'Reasoning', color: 'bg-purple-500/10 text-purple-600 border-purple-200' },
  coding: { icon: Code2, label: 'Coding', color: 'bg-blue-500/10 text-blue-600 border-blue-200' },
  research: { icon: Globe, label: 'Research + Web', color: 'bg-green-500/10 text-green-600 border-green-200' },
  vision: { icon: Palette, label: 'Vision', color: 'bg-orange-500/10 text-orange-600 border-orange-200' },
  creative: { icon: Lightbulb, label: 'Creative', color: 'bg-pink-500/10 text-pink-600 border-pink-200' },
  planning: { icon: BookOpen, label: 'Planning', color: 'bg-teal-500/10 text-teal-600 border-teal-200' },
  general: { icon: Brain, label: 'Nexyrium AI', color: 'bg-primary/10 text-primary border-primary/20' },
};

export default function Home() {
  const { logout } = useAuth();
  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [activeAgent, setActiveAgent] = useState(null);
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('nexyrium-dark') === 'true');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => window.innerWidth < 768);
  const [currentUser, setCurrentUser] = useState(null);
  const [authNotice, setAuthNotice] = useState('');
  const scrollRef = useRef(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('nexyrium-dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    initializeHome();
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      const el = scrollRef.current.querySelector('[data-radix-scroll-area-viewport]');
      if (el) el.scrollTop = el.scrollHeight;
    }
  }, [messages, isLoading]);

  const ensureSession = useCallback(async () => {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data?.session) {
      setAuthNotice('Please sign in first');
      toast.error('Please sign in first');
      window.location.href = `/login?returnTo=${encodeURIComponent(window.location.pathname)}`;
      return null;
    }
    setAuthNotice('');
    return data.session;
  }, []);

  const initializeHome = async () => {
    const session = await ensureSession();
    if (!session) return;
    await loadConversations();
    const me = await base44.auth.me();
    setCurrentUser(me);
  };

  const loadConversations = async () => {
    const session = await ensureSession();
    if (!session) return;
    const data = await base44.entities.Conversation.list('-updated_date', 100);
    setConversations(data);
  };

  const loadMessages = async (id) => {
    setActiveId(id);
    const conv = conversations.find((c) => c.id === id);
    if (conv) setMessages(conv.messages || []);
  };

  const createConversation = async (firstMsg) => {
    const session = await ensureSession();
    if (!session) return null;
    const title = firstMsg?.length > 50 ? `${firstMsg.substring(0, 50)}...` : (firstMsg || 'New Chat');
    const conv = await base44.entities.Conversation.create({ title, messages: [] });
    await loadConversations();
    setActiveId(conv.id);
    setMessages([]);
    return conv.id;
  };

  const saveMessages = async (id, msgs) => {
    await base44.entities.Conversation.update(id, { messages: msgs });
  };

  const handleSend = useCallback(async ({ text, files, webSearch }) => {
    const session = await ensureSession();
    if (!session) return;

    let convId = activeId;
    if (!convId) convId = await createConversation(text);
    if (!convId) return;

    const userMsg = {
      role: 'user',
      content: text,
      file_urls: files.map((f) => f.url),
      timestamp: new Date().toISOString(),
    };

    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setIsLoading(true);
    setActiveAgent(null);

    try {
      let assistantMsg;
      const imageMode = detectImageRequest(text, files);

      if (imageMode === 'generate') {
        setActiveAgent('vision');
        const { url } = await base44.integrations.Core.GenerateImage({ prompt: text });
        assistantMsg = {
          role: 'assistant',
          content: 'Here is your generated image:',
          image_url: url,
          timestamp: new Date().toISOString(),
        };
        setMessages([...newMessages, assistantMsg]);
      } else if (imageMode === 'edit') {
        setActiveAgent('vision');
        const imageUrls = files.filter((f) => f.type?.startsWith('image/')).map((f) => f.url);
        const { url } = await base44.integrations.Core.GenerateImage({
          prompt: text,
          existing_image_urls: imageUrls,
        });
        assistantMsg = {
          role: 'assistant',
          content: 'Here is your edited image:',
          image_url: url,
          timestamp: new Date().toISOString(),
        };
        setMessages([...newMessages, assistantMsg]);
      } else {
        const memoryContext = await getMemoryContext();
        const { content, agentUsed, usedWebSearch, modelConfig } = await orchestrate({
          text,
          files,
          webSearch,
          conversationHistory: newMessages.slice(-12),
          memoryContext,
          prepareOnly: true,
        });

        setActiveAgent(agentUsed);
        const streamId = `stream-${Date.now()}`;
        const draftMsg = {
          id: streamId,
          role: 'assistant',
          content: '',
          agent: agentUsed,
          usedWebSearch,
          timestamp: new Date().toISOString(),
          streaming: true,
        };

        setMessages((prev) => [...prev, draftMsg]);

        let streamedText = '';
        try {
          streamedText = await base44.integrations.Core.InvokeLLMStream(modelConfig, (_token, fullText) => {
            streamedText = fullText;
            setMessages((prev) =>
              prev.map((msg) => (msg.id === streamId ? { ...msg, content: fullText, streaming: true } : msg))
            );
          });
        } catch (streamError) {
          console.warn('Streaming failed, retrying non-streaming AI request:', streamError);
          streamedText = await base44.integrations.Core.InvokeLLM(modelConfig);
          setMessages((prev) =>
            prev.map((msg) => (msg.id === streamId ? { ...msg, content: streamedText, streaming: true } : msg))
          );
        }

        assistantMsg = {
          role: 'assistant',
          content: streamedText || content || '',
          agent: agentUsed,
          usedWebSearch,
          timestamp: new Date().toISOString(),
        };

        setMessages((prev) => prev.map((msg) => (msg.id === streamId ? assistantMsg : msg)));
        extractAndSaveMemories(text, assistantMsg.content).catch(() => {});
      }

      const messagesForSave = [...newMessages, assistantMsg];
      await saveMessages(convId, messagesForSave);

      if (newMessages.length === 1 && text) {
        const title = text.length > 50 ? `${text.substring(0, 50)}...` : text;
        await base44.entities.Conversation.update(convId, { title });
      }
      await loadConversations();
    } catch (error) {
      console.error('AI request failed:', error);
      toast.error(error.message || 'AI request failed. Please try again.');
      const errorMsg = {
        role: 'assistant',
        content: error.message?.includes('VITE_AI_API_BASE_URL')
          ? 'The mobile app needs a hosted AI backend URL before replies can work. Set VITE_AI_API_BASE_URL to your production backend and rebuild the APK.'
          : 'Sorry, I could not get a response from the AI backend right now. Please try again.',
        timestamp: new Date().toISOString(),
      };
      const finalMessages = [...newMessages, errorMsg];
      setMessages(finalMessages);
      await saveMessages(convId, finalMessages);
    } finally {
      setIsLoading(false);
      setActiveAgent(null);
    }
  }, [activeId, messages, ensureSession]);

  const handleNewChat = () => {
    setActiveId(null);
    setMessages([]);
    setActiveAgent(null);
  };

  const handleDelete = async (id) => {
    await base44.entities.Conversation.delete(id);
    if (activeId === id) handleNewChat();
    await loadConversations();
  };

  const handlePin = async (id) => {
    const conv = conversations.find((c) => c.id === id);
    if (conv) {
      await base44.entities.Conversation.update(id, { pinned: !conv.pinned });
      await loadConversations();
    }
  };

  const handleSuggestion = (prompt) => handleSend({ text: prompt, files: [], webSearch: false });

  const agentInfo = activeAgent ? AGENT_LABELS[activeAgent] : null;

  return (
    <div className="h-dvh flex overflow-hidden bg-background">
      <div className="hidden md:flex">
        <Sidebar
          conversations={conversations}
          activeId={activeId}
          onSelect={loadMessages}
          onNew={handleNewChat}
          onDelete={handleDelete}
          onPin={handlePin}
          darkMode={darkMode}
          onToggleDark={() => setDarkMode(!darkMode)}
          onLogout={() => logout()}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
          user={currentUser}
        />
      </div>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 md:h-12 flex items-center px-3 md:px-4 border-b border-border bg-card/95 md:bg-card/50 md:backdrop-blur-sm shrink-0 gap-2">
          <Button variant="ghost" size="icon" className="md:hidden h-10 w-10 -ml-1" onClick={() => setSidebarCollapsed(!sidebarCollapsed)}>
            <Menu className="h-4 w-4" />
          </Button>
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <div className="h-6 w-6 rounded-lg bg-primary flex items-center justify-center">
              <span className="text-primary-foreground text-xs font-bold">N</span>
            </div>
            <span className="text-sm font-medium truncate">Nexyrium AI</span>
          </div>
          {agentInfo && (
            <Badge variant="outline" className={`hidden sm:inline-flex text-xs gap-1.5 ${agentInfo.color}`}>
              <agentInfo.icon className="h-3 w-3" />
              {agentInfo.label}
            </Badge>
          )}
        </header>
        {authNotice ? (
          <div className="px-4 py-2 text-sm text-amber-700 bg-amber-50 border-b border-amber-200">
            {authNotice}
          </div>
        ) : null}

        <AnimatePresence mode="wait" initial={false}>
          {messages.length === 0 && !isLoading ? (
            <motion.div key="welcome" className="flex-1 flex flex-col" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
              <WelcomeScreen onSuggestion={handleSuggestion} />
            </motion.div>
          ) : (
            <motion.div key="chat" className="flex-1 min-h-0 overflow-hidden flex flex-col" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}>
              <ScrollArea ref={scrollRef} className="flex-1">
                <div className="py-2 md:py-4">
                  {messages.map((msg, i) => (
                    <ChatMessage key={msg.id || i} message={msg} isStreaming={Boolean(msg.streaming)} />
                  ))}
                  {isLoading && (
                    <div className="flex gap-2 md:gap-3 px-3 md:px-4 py-3 md:py-4 max-w-full md:max-w-3xl mx-auto">
                      <motion.div
                        animate={window.innerWidth < 768 ? {} : { scale: [1, 1.05, 1] }}
                        transition={{ repeat: Infinity, duration: 2, ease: 'easeInOut' }}
                        className="h-7 w-7 md:h-8 md:w-8 rounded-lg md:rounded-xl bg-gradient-to-br from-primary to-primary/70 flex items-center justify-center shrink-0 shadow-sm shadow-primary/20"
                      >
                        <div className="flex gap-0.5">
                          {[0, 150, 300].map((delay) => (
                            <span key={delay} className="h-1.5 w-1.5 rounded-full bg-primary-foreground animate-bounce" style={{ animationDelay: `${delay}ms` }} />
                          ))}
                        </div>
                      </motion.div>
                      <motion.div
                        initial={window.innerWidth < 768 ? false : { opacity: 0, scale: 0.96 }}
                        animate={window.innerWidth < 768 ? {} : { opacity: 1, scale: 1 }}
                        className="rounded-2xl bg-card border border-border px-3.5 md:px-4 py-2.5 md:py-3 rounded-bl-md flex items-center gap-2"
                      >
                        {agentInfo && <agentInfo.icon className="h-3.5 w-3.5 text-muted-foreground animate-pulse" />}
                        <span className="text-xs text-muted-foreground">
                          {agentInfo ? `${agentInfo.label} agent thinking...` : 'Thinking...'}
                        </span>
                      </motion.div>
                    </div>
                  )}
                </div>
              </ScrollArea>
            </motion.div>
          )}
        </AnimatePresence>

        <ChatInput onSend={handleSend} isLoading={isLoading} />
      </div>

      {!sidebarCollapsed && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/50" onClick={() => setSidebarCollapsed(true)} />
          <div className="relative z-10 w-[88vw] max-w-[340px]">
            <Sidebar
              conversations={conversations}
              activeId={activeId}
              onSelect={(id) => {
                loadMessages(id);
                setSidebarCollapsed(true);
              }}
              onNew={() => {
                handleNewChat();
                setSidebarCollapsed(true);
              }}
              onDelete={handleDelete}
              onPin={handlePin}
              darkMode={darkMode}
              onToggleDark={() => setDarkMode(!darkMode)}
              onLogout={() => logout()}
              collapsed={false}
              onToggleCollapse={() => setSidebarCollapsed(true)}
              user={currentUser}
            />
          </div>
        </div>
      )}
    </div>
  );
}
