import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Send, Paperclip, Image as ImageIcon, Mic, MicOff, X, Globe, Sparkles, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

export default function ChatInput({ onSend, isLoading }) {
  const [text, setText] = useState('');
  const [files, setFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [webSearch, setWebSearch] = useState(false);
  const [listening, setListening] = useState(false);
  const [focused, setFocused] = useState(false);
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);
  const recognitionRef = useRef(null);
  const [dragOver, setDragOver] = useState(false);
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 200) + 'px';
    }
  }, [text]);

  const uploadFiles = async (fileList) => {
    setUploading(true);
    try {
      const uploaded = [];
      for (const file of fileList) {
        const { file_url } = await base44.integrations.Core.UploadFile({ file });
        uploaded.push({ name: file.name, url: file_url, type: file.type });
      }
      setFiles(prev => [...prev, ...uploaded]);
    } catch (error) {
      toast.error(error.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleFileChange = (e) => {
    if (e.target.files?.length) uploadFiles(Array.from(e.target.files));
    e.target.value = '';
  };

  const handleSend = () => {
    if ((!text.trim() && files.length === 0) || isLoading) return;
    onSend({ text: text.trim(), files, webSearch });
    setText('');
    setFiles([]);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };

  const toggleVoice = () => {
    if (!('webkitSpeechRecognition' in window || 'SpeechRecognition' in window)) {
      toast.error('Speech recognition not supported in this browser'); return;
    }
    if (listening) { recognitionRef.current?.stop(); setListening(false); return; }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SR();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = (e) => {
      let transcript = '';
      for (let i = 0; i < e.results.length; i++) transcript += e.results[i][0].transcript;
      setText(transcript);
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognition.start();
    recognitionRef.current = recognition;
    setListening(true);
  };

  const handleDrop = (e) => {
    e.preventDefault(); setDragOver(false);
    if (e.dataTransfer.files?.length) uploadFiles(Array.from(e.dataTransfer.files));
  };

  const canSend = (text.trim() || files.length > 0) && !isLoading;

  return (
    <div className="w-full max-w-3xl mx-auto px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:px-4 md:pb-4">
      <motion.div
        onDragOver={e => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        animate={isMobile ? {} : {
          boxShadow: focused
            ? '0 0 0 2px hsl(var(--primary) / 0.2), 0 4px 20px rgba(0,0,0,0.08)'
            : dragOver
              ? '0 0 0 2px hsl(var(--primary) / 0.5), 0 4px 20px rgba(0,0,0,0.1)'
              : '0 2px 8px rgba(0,0,0,0.04)',
        }}
        transition={{ duration: 0.2 }}
        className={cn(
          "relative rounded-2xl border bg-card transition-colors duration-200",
          dragOver ? "border-primary" : focused ? "border-primary/40" : "border-border"
        )}
      >
        <AnimatePresence>
          {files.length > 0 && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="flex flex-wrap gap-2 px-3 pt-3 overflow-hidden"
            >
              {files.map((f, i) => (
                <motion.div
                  key={i}
                  initial={isMobile ? false : { opacity: 0, scale: 0.8, x: -10 }}
                  animate={isMobile ? {} : { opacity: 1, scale: 1, x: 0 }}
                  exit={isMobile ? {} : { opacity: 0, scale: 0.8, x: -10 }}
                  transition={{ type: 'spring', stiffness: 400, damping: 25 }}
                  className="flex items-center gap-1.5 bg-secondary rounded-lg px-2.5 py-1.5 text-xs"
                >
                  {f.type?.startsWith('image/') ? <ImageIcon className="h-3 w-3 text-primary" /> : <Paperclip className="h-3 w-3 text-muted-foreground" />}
                  <span className="max-w-[120px] truncate">{f.name}</span>
                  <motion.button whileTap={{ scale: 0.8 }} onClick={() => setFiles(prev => prev.filter((_, j) => j !== i))} className="hover:text-destructive transition-colors">
                    <X className="h-3 w-3" />
                  </motion.button>
                </motion.div>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="flex items-end gap-2 p-3">
          <textarea
            ref={textareaRef}
            value={text}
            onChange={e => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder="Message Nexyrium AI..."
            rows={1}
            className="flex-1 resize-none bg-transparent text-sm leading-relaxed outline-none placeholder:text-muted-foreground/50 max-h-[200px] py-1"
          />
        </div>

        <div className="flex items-center justify-between px-3 pb-2">
          <div className="flex items-center gap-1">
            <input ref={fileInputRef} type="file" multiple className="hidden" onChange={handleFileChange}
              accept=".pdf,.doc,.docx,.txt,.csv,.xlsx,.xls,.json,.zip,.png,.jpg,.jpeg,.gif,.webp,.svg" />
            <motion.div whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }}>
              <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground"
                onClick={() => fileInputRef.current?.click()} disabled={uploading}>
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
              </Button>
            </motion.div>
            <motion.div whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }}>
              <Button variant="ghost" size="icon"
                className={cn("h-8 w-8 transition-colors", webSearch ? "text-primary bg-accent" : "text-muted-foreground")}
                onClick={() => setWebSearch(!webSearch)}>
                <Globe className="h-4 w-4" />
              </Button>
            </motion.div>
            <motion.div whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }}>
              <Button variant="ghost" size="icon"
                className={cn("h-8 w-8 transition-colors relative", listening ? "text-red-500" : "text-muted-foreground")}
                onClick={toggleVoice}>
                {listening && (
                  <motion.span
                    animate={{ scale: [1, 1.6, 1], opacity: [0.5, 0, 0.5] }}
                    transition={{ repeat: Infinity, duration: 1.5 }}
                    className="absolute inset-0 rounded-full bg-red-500/20"
                  />
                )}
                {listening ? <MicOff className="h-4 w-4 relative z-10" /> : <Mic className="h-4 w-4" />}
              </Button>
            </motion.div>
          </div>

          <motion.button
            whileHover={!isMobile && canSend ? { scale: 1.08 } : {}}
            whileTap={canSend ? { scale: 0.94 } : {}}
            transition={{ type: 'spring', stiffness: 400, damping: 20 }}
            disabled={!canSend}
            onClick={handleSend}
            className={cn(
              "h-8 w-8 rounded-xl flex items-center justify-center transition-all duration-200",
              canSend ? "bg-primary text-primary-foreground shadow-sm shadow-primary/30" : "bg-secondary text-muted-foreground"
            )}
          >
            {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </motion.button>
        </div>
      </motion.div>
      <p className="text-[10px] text-muted-foreground/40 text-center mt-2">Nexyrium AI can make mistakes. Consider checking important information.</p>
    </div>
  );
}
