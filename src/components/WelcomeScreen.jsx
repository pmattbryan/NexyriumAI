import { motion } from 'framer-motion';
import { Sparkles, FileText, Image as ImageIcon, Globe, Mic, Code } from 'lucide-react';

const suggestions = [
  { icon: FileText, label: 'Analyze a document', prompt: 'Upload a file and I can summarize, extract data, or answer questions about it.' },
  { icon: ImageIcon, label: 'Understand an image', prompt: 'Upload an image and I can describe it, extract text, or analyze its content.' },
  { icon: Globe, label: 'Search the web', prompt: 'What are the latest developments in AI this week?' },
  { icon: Code, label: 'Write some code', prompt: 'Write a Python function that sorts a list of dictionaries by a given key.' },
  { icon: Mic, label: 'Voice conversation', prompt: 'Click the microphone button to start speaking with me.' },
  { icon: Sparkles, label: 'Generate an image', prompt: 'Generate an image of a futuristic city at sunset with flying cars.' },
];

const container = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.07, delayChildren: 0.2 } },
};

const cardVariant = {
  hidden: { opacity: 0, y: 20, scale: 0.96 },
  visible: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] } },
};

const logoVariant = {
  hidden: { opacity: 0, scale: 0.5, rotate: -15 },
  visible: { opacity: 1, scale: 1, rotate: 0, transition: { type: 'spring', stiffness: 260, damping: 18, delay: 0.05 } },
};

const textVariant = {
  hidden: { opacity: 0, y: 10 },
  visible: (i) => ({ opacity: 1, y: 0, transition: { delay: 0.15 + i * 0.06, duration: 0.35, ease: 'easeOut' } }),
};

export default function WelcomeScreen({ onSuggestion }) {
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;

  return (
    <div className="relative flex-1 flex flex-col items-center justify-start md:justify-center px-4 pt-8 pb-4 md:py-12 overflow-y-auto overflow-x-hidden">
      {/* Ambient background glow */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden hidden md:block">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 1.5 }}
          className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-primary/5 rounded-full blur-3xl"
        />
      </div>

      <motion.div
        variants={logoVariant}
        initial="hidden"
        animate="visible"
        className="h-12 w-12 md:h-16 md:w-16 rounded-2xl bg-gradient-to-br from-primary to-primary/60 flex items-center justify-center mb-4 md:mb-6 shadow-lg shadow-primary/20 relative"
      >
        <motion.div
          animate={isMobile ? {} : { rotate: 360 }}
          transition={{ repeat: Infinity, duration: 8, ease: 'linear' }}
          className="absolute inset-0 rounded-2xl border-2 border-primary/20 border-t-primary/60"
        />
        <Sparkles className="h-6 w-6 md:h-8 md:w-8 text-primary-foreground relative z-10" />
      </motion.div>

      <motion.h1 custom={0} variants={textVariant} initial="hidden" animate="visible" className="text-xl md:text-2xl font-semibold mb-1">
        Nexyrium AI
      </motion.h1>
      <motion.p custom={1} variants={textVariant} initial="hidden" animate="visible" className="text-muted-foreground text-sm mb-5 md:mb-8">
        How can I help you today?
      </motion.p>

      <motion.div
        variants={container}
        initial="hidden"
        animate="visible"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 md:gap-3 max-w-md md:max-w-2xl w-full"
      >
        {suggestions.map((s, i) => (
          <motion.button
            key={i}
            variants={cardVariant}
            onClick={() => onSuggestion(s.prompt)}
            whileHover={isMobile ? {} : { scale: 1.02, y: -2 }}
            whileTap={{ scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 400, damping: 25 }}
            className="flex items-start gap-3 p-3 md:p-4 rounded-xl border border-border bg-card hover:bg-accent/50 hover:border-primary/30 hover:shadow-md transition-colors text-left group"
          >
            <motion.div
              whileHover={isMobile ? {} : { rotate: [0, -10, 10, 0] }}
              transition={{ duration: 0.4 }}
              className="shrink-0"
            >
              <s.icon className="h-5 w-5 text-primary/70 shrink-0 mt-0.5 group-hover:text-primary transition-colors" />
            </motion.div>
            <div className="min-w-0">
              <p className="text-sm font-medium">{s.label}</p>
              <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{s.prompt}</p>
            </div>
          </motion.button>
        ))}
      </motion.div>
    </div>
  );
}
