import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { motion } from 'framer-motion';
import { Copy, Check, Download, User, Sparkles, FileText, Image as ImageIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

function FileAttachment({ url }) {
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
  const name = url.split('/').pop() || 'file';
  const isImage = /\.(png|jpg|jpeg|gif|webp|svg)$/i.test(url);

  if (isImage) {
    return (
      <motion.div
        initial={isMobile ? false : { opacity: 0, scale: 0.95 }}
        animate={isMobile ? {} : { opacity: 1, scale: 1 }}
        className="relative group rounded-xl overflow-hidden border border-border max-w-[82vw] md:max-w-xs"
      >
        <img src={url} alt="" className="w-full h-auto max-h-64 object-cover transition-transform duration-300 group-hover:scale-[1.02]" />
        <a href={url} download target="_blank" rel="noreferrer"
          className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-all duration-200 bg-black/50 text-white p-1.5 rounded-lg backdrop-blur-sm">
          <Download className="h-3.5 w-3.5" />
        </a>
      </motion.div>
    );
  }

  return (
    <motion.a
      initial={isMobile ? false : { opacity: 0, x: -8 }}
      animate={isMobile ? {} : { opacity: 1, x: 0 }}
      href={url} target="_blank" rel="noreferrer"
      className="flex items-center gap-2 px-3 py-2 rounded-lg border border-border bg-secondary/50 hover:bg-secondary hover:border-primary/30 transition-all duration-200 text-sm max-w-[82vw] md:max-w-xs group"
    >
      <FileText className="h-4 w-4 text-primary shrink-0 transition-transform group-hover:scale-110 duration-200" />
      <span className="truncate">{decodeURIComponent(name)}</span>
    </motion.a>
  );
}

const messageVariants = {
  hidden: { opacity: 0, y: 16, scale: 0.98 },
  visible: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] } },
};

const bubbleVariants = {
  hidden: { opacity: 0, scale: 0.96 },
  visible: { opacity: 1, scale: 1, transition: { duration: 0.25, ease: [0.22, 1, 0.36, 1] } },
};

export default function ChatMessage({ message, isStreaming }) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === 'user';
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;

  const handleCopy = () => {
    navigator.clipboard.writeText(message.content);
    setCopied(true);
    toast.success('Copied!');
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <motion.div
      variants={messageVariants}
      initial={isMobile ? false : 'hidden'}
      animate={isMobile ? {} : 'visible'}
      className={cn("group flex gap-2 md:gap-3 px-3 md:px-4 py-3 md:py-4 max-w-full md:max-w-3xl mx-auto w-full", isUser && "flex-row-reverse")}
    >
      <motion.div
        initial={isMobile ? false : { scale: 0, rotate: -10 }}
        animate={isMobile ? {} : { scale: 1, rotate: 0 }}
        transition={{ type: 'spring', stiffness: 300, damping: 20 }}
        className={cn(
          "h-7 w-7 md:h-8 md:w-8 rounded-lg md:rounded-xl flex items-center justify-center shrink-0 mt-0.5 shadow-sm",
          isUser
            ? "bg-primary/10 text-primary"
            : "bg-gradient-to-br from-primary to-primary/60 text-primary-foreground shadow-primary/20"
        )}
      >
        {isUser
          ? <User className="h-4 w-4" />
          : (
            <motion.div
              animate={isStreaming && !isMobile ? { rotate: [0, 10, -10, 0] } : {}}
              transition={{ repeat: Infinity, duration: 2, ease: 'easeInOut' }}
            >
              <Sparkles className="h-4 w-4" />
            </motion.div>
          )
        }
      </motion.div>

      <div className={cn("flex-1 min-w-0 space-y-2", isUser && "flex flex-col items-end")}>
        {message.file_urls?.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {message.file_urls.map((url, i) => <FileAttachment key={i} url={url} />)}
          </div>
        )}

        {message.image_url && (
          <motion.div
            initial={isMobile ? false : { opacity: 0, scale: 0.9, y: 10 }}
            animate={isMobile ? {} : { opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="relative group/img rounded-xl overflow-hidden border border-border max-w-[82vw] md:max-w-sm shadow-md"
          >
            <img src={message.image_url} alt="Generated" className="w-full h-auto transition-transform duration-500 group-hover/img:scale-[1.02]" />
            <a href={message.image_url} download target="_blank" rel="noreferrer"
              className="absolute top-2 right-2 opacity-0 group-hover/img:opacity-100 transition-all duration-200 bg-black/50 text-white p-1.5 rounded-lg backdrop-blur-sm">
              <Download className="h-3.5 w-3.5" />
            </a>
          </motion.div>
        )}

        {message.content && (
          <motion.div
            variants={bubbleVariants}
            initial={isMobile ? false : 'hidden'}
            animate={isMobile ? {} : 'visible'}
            className={cn(
              "max-w-[82vw] md:max-w-none rounded-2xl px-3.5 md:px-4 py-2.5 md:py-3 text-[15px] md:text-sm leading-relaxed break-words",
              isUser
                ? "bg-primary text-primary-foreground rounded-br-md shadow-sm shadow-primary/20"
                : "bg-card border border-border rounded-bl-md shadow-sm"
            )}
          >
            {isUser ? (
              <p className="whitespace-pre-wrap break-words">{message.content}</p>
            ) : (
              <div className="chat-prose break-words">
                <ReactMarkdown
                  components={{
                    code: ({ inline, className, children, ...props }) => {
                      if (inline) return <code className="px-1.5 py-0.5 rounded bg-secondary text-xs font-mono" {...props}>{children}</code>;
                      return (
                        <div className="relative group/code my-2 max-w-full">
                          <pre className="bg-secondary rounded-lg p-3 overflow-x-auto text-xs font-mono">
                            <code className={className} {...props}>{children}</code>
                          </pre>
                          <Button size="icon" variant="ghost"
                            className="absolute top-1.5 right-1.5 h-6 w-6 opacity-0 group-hover/code:opacity-100 transition-opacity"
                            onClick={() => { navigator.clipboard.writeText(String(children)); toast.success('Copied!'); }}>
                            <Copy className="h-3 w-3" />
                          </Button>
                        </div>
                      );
                    },
                    a: ({ children, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2 hover:opacity-80 transition-opacity">{children}</a>,
                    p: ({ children }) => <p className="my-1.5">{children}</p>,
                    ul: ({ children }) => <ul className="list-disc pl-4 my-1.5 space-y-0.5">{children}</ul>,
                    ol: ({ children }) => <ol className="list-decimal pl-4 my-1.5 space-y-0.5">{children}</ol>,
                    h1: ({ children }) => <h1 className="text-lg font-semibold mt-3 mb-1">{children}</h1>,
                    h2: ({ children }) => <h2 className="text-base font-semibold mt-3 mb-1">{children}</h2>,
                    h3: ({ children }) => <h3 className="text-sm font-semibold mt-2 mb-1">{children}</h3>,
                    blockquote: ({ children }) => <blockquote className="border-l-2 border-primary/30 pl-3 my-2 text-muted-foreground italic">{children}</blockquote>,
                  }}
                >
                  {message.content}
                </ReactMarkdown>
                {isStreaming && (
                  <motion.span
                    animate={{ opacity: [1, 0] }}
                    transition={{ repeat: Infinity, duration: 0.8, ease: 'easeInOut' }}
                    className="inline-block w-1.5 h-4 bg-primary/70 ml-0.5 rounded-sm align-middle"
                  />
                )}
              </div>
            )}
          </motion.div>
        )}

        {!isUser && !isStreaming && message.content && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 0 }}
            whileHover={{ opacity: 1 }}
            className="opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center gap-1 ml-1"
          >
            <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-foreground transition-colors" onClick={handleCopy}>
              {copied ? <Check className="h-3 w-3 text-green-500" /> : <Copy className="h-3 w-3" />}
            </Button>
          </motion.div>
        )}
      </div>
    </motion.div>
  );
}
