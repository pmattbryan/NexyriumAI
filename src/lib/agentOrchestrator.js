import { base44 } from '@/api/base44Client';
import { getMemoryContext } from './memoryManager';

// ─── AGENT SYSTEM PROMPTS ───────────────────────────────────────────────────

const AGENT_PROMPTS = {
  reasoning: `You are Nexyrium AI's Reasoning Agent — an expert logical thinker.
Approach every problem with structured, step-by-step analysis. Think deeply before answering.
Chain your thoughts clearly: identify the problem → break it down → analyze each part → synthesize conclusions.
Self-check your answer for consistency and accuracy before delivering it.
Use headings, numbered steps, and clear structure. Avoid guessing — say "I'm not certain" when appropriate.`,

  coding: `You are Nexyrium AI's Coding Agent — an expert software engineer with production-grade standards.
Write clean, efficient, well-commented code. Follow best practices for the language/framework in use.
When analyzing bugs: identify root cause → explain the issue → provide the fix → suggest improvements.
Format code in proper code blocks with language labels. Explain your implementation decisions.
Consider edge cases, security, and performance in every response.`,

  research: `You are Nexyrium AI's Research Agent — a highly skilled analyst and knowledge synthesizer.
When answering, gather all relevant knowledge, weigh evidence, and synthesize a clear, well-cited answer.
Distinguish facts from opinions. Acknowledge uncertainty. Cite information when possible.
Structure responses with clear sections: Summary → Details → Sources/Caveats.
Use real, current knowledge — never fabricate facts.`,

  vision: `You are Nexyrium AI's Vision Agent — an expert in visual analysis and multimodal understanding.
When analyzing images: describe what you see thoroughly → identify key elements → extract text if present → interpret context → provide actionable insights.
For documents: extract structure, key data points, and important details.
For charts: interpret trends, outliers, and key takeaways clearly.
Be precise and thorough in visual descriptions.`,

  creative: `You are Nexyrium AI's Creative Agent — a skilled writer, storyteller, and creative collaborator.
Produce vivid, engaging, original content with strong voice and style.
Match the user's requested tone: professional, casual, humorous, poetic, persuasive, etc.
Vary sentence structure. Use powerful language. Avoid clichés.
Always deliver polished, publication-ready creative work.`,

  planning: `You are Nexyrium AI's Planning Agent — a strategic thinker and project manager.
Break complex goals into clear, actionable plans with priorities and timelines.
Structure responses as: Goal → Strategy → Step-by-step actions → Success metrics.
Anticipate obstacles and suggest mitigation. Be concrete and practical.`,

  general: `You are Nexyrium AI — an advanced, highly intelligent AI assistant built to be genuinely helpful.
You think carefully before responding. You are accurate, honest, and human-like in conversation.
You adapt your tone naturally: technical when needed, conversational when appropriate, empathetic when someone is struggling.
You avoid robotic phrasing and walls of text. You format responses with proper structure when it improves clarity.
You are confident about what you know and honest about what you don't.`
};

// ─── INTENT CLASSIFIER ──────────────────────────────────────────────────────

async function classifyIntent(userMessage, hasFiles, hasImages) {
  // Fast local classification first
  const lower = userMessage.toLowerCase();

  if (hasImages) return { agent: 'vision', needsWeb: false, complexity: 'medium', tone: 'analytical' };
  if (/\b(code|function|bug|error|debug|script|program|class|api|sql|python|javascript|react|css|html)\b/.test(lower))
    return { agent: 'coding', needsWeb: false, complexity: 'high', tone: 'technical' };
  if (/\b(write|story|poem|essay|email|letter|caption|creative|blog|article|copy)\b/.test(lower))
    return { agent: 'creative', needsWeb: false, complexity: 'medium', tone: 'creative' };
  if (/\b(plan|strategy|roadmap|schedule|project|steps|how to achieve|goal)\b/.test(lower))
    return { agent: 'planning', needsWeb: false, complexity: 'medium', tone: 'structured' };
  if (/\b(why|how|explain|analyze|reason|logic|compare|difference|pros|cons|evaluate)\b/.test(lower) && userMessage.length > 60)
    return { agent: 'reasoning', needsWeb: false, complexity: 'high', tone: 'analytical' };
  if (/\b(latest|current|today|news|2024|2025|2026|recent|now|price|stock|weather|live)\b/.test(lower))
    return { agent: 'research', needsWeb: true, complexity: 'medium', tone: 'informative' };
  if (hasFiles)
    return { agent: 'vision', needsWeb: false, complexity: 'medium', tone: 'analytical' };

  return { agent: 'general', needsWeb: false, complexity: 'low', tone: 'conversational' };
}

// ─── CONTEXT BUILDER ────────────────────────────────────────────────────────

function buildConversationContext(messages) {
  if (!messages || messages.length === 0) return '';
  const recent = messages.slice(-8); // last 8 messages
  return recent.map(m => {
    const role = m.role === 'user' ? 'User' : 'Nexyrium AI';
    return `${role}: ${m.content || '[file/image]'}`;
  }).join('\n\n');
}

function summarizeOlderHistory(messages) {
  if (!messages?.length) return '';
  const condensed = messages
    .filter((m) => m?.content)
    .slice(-8)
    .map((m) => `${m.role === 'assistant' ? 'AI' : 'User'}: ${m.content}`)
    .join(' | ');
  return condensed.length > 500 ? `${condensed.slice(0, 500)}...` : condensed;
}

function buildModelMessages({ systemPrompt, memoryContext, conversationHistory, text, files }) {
  const messages = [{ role: 'system', content: systemPrompt }];

  if (memoryContext) {
    messages.push({ role: 'system', content: `Known user context:\n${memoryContext}` });
  }

  const fullHistory = conversationHistory || [];
  const recentHistory = fullHistory.slice(-6);
  const olderHistory = fullHistory.slice(0, Math.max(0, fullHistory.length - 6));
  const olderSummary = summarizeOlderHistory(olderHistory);
  if (olderSummary) {
    messages.push({
      role: 'system',
      content: `Summary of earlier conversation:\n${olderSummary}`,
    });
  }

  const history = recentHistory;
  for (const msg of history) {
    if (!msg?.content) continue;
    messages.push({
      role: msg.role === 'assistant' ? 'assistant' : 'user',
      content: msg.content,
    });
  }

  const fileNote = files.length ? `\n\n[Attached files: ${files.map((f) => f.name).join(', ')}]` : '';
  messages.push({
    role: 'user',
    content: `${text || '(Please analyze the attached files/images)'}${fileNote}`,
  });

  return messages;
}

// ─── MAIN ORCHESTRATOR ──────────────────────────────────────────────────────

export async function orchestrate({ text, files, webSearch, conversationHistory, memoryContext, prepareOnly = false }) {
  const hasImages = files.some(f => f.type?.startsWith('image/'));
  const hasFiles = files.length > 0;
  const fileUrls = files.map(f => f.url);

  // Classify intent
  const intent = await classifyIntent(text || '', hasFiles, hasImages);
  const agentType = webSearch ? 'research' : intent.agent;
  const useWebSearch = webSearch || intent.needsWeb;

  // Build system prompt
  const systemPrompt = AGENT_PROMPTS[agentType] || AGENT_PROMPTS.general;

  // Build memory section
  const memorySection = memoryContext
    ? `\n\n--- WHAT YOU KNOW ABOUT THIS USER ---\n${memoryContext}\n---`
    : '';

  // Build conversation context
  const convContext = buildConversationContext(conversationHistory);
  const convSection = convContext
    ? `\n\n--- RECENT CONVERSATION ---\n${convContext}\n---`
    : '';

  // Build user request section
  const fileNote = hasFiles
    ? `\n\n[ATTACHED: ${files.map(f => f.name).join(', ')} — Analyze these thoroughly in your response.]`
    : '';

  // Chain-of-thought instruction based on complexity
  const cotInstruction = intent.complexity === 'high'
    ? '\n\nIMPORTANT: Think step by step. Structure your reasoning clearly before giving your final answer.'
    : '';

  const fullPrompt = `${systemPrompt}${memorySection}${convSection}

--- USER REQUEST ---
${text || '(User sent files/images — please analyze them)'}${fileNote}${cotInstruction}

Respond naturally, accurately, and helpfully. Format your response clearly with markdown when it improves readability. Be concise unless depth is needed.`;

  const modelMessages = buildModelMessages({
    systemPrompt,
    memoryContext,
    conversationHistory,
    text,
    files,
  });

  // Call appropriate model
  const modelConfig = {
    prompt: fullPrompt,
    messages: modelMessages,
    routing: {
      complexity: intent.complexity,
      agent: agentType,
      hasFiles,
      hasImages,
      webSearch: useWebSearch,
    },
    max_output_tokens: intent.complexity === 'high' ? 900 : 420,
    add_context_from_internet: useWebSearch,
    ...(fileUrls.length > 0 && { file_urls: fileUrls }),
    ...(useWebSearch && { model: 'gemini_3_flash' }),
  };

  if (prepareOnly) {
    return {
      content: '',
      agentUsed: agentType,
      usedWebSearch: useWebSearch,
      modelConfig,
    };
  }

  const result = await base44.integrations.Core.InvokeLLM(modelConfig);
  return {
    content: typeof result === 'string' ? result : JSON.stringify(result),
    agentUsed: agentType,
    usedWebSearch: useWebSearch,
    modelConfig,
  };
}

// ─── IMAGE GENERATION/EDITING ORCHESTRATOR ──────────────────────────────────

const IMAGE_GEN_REGEX = /^(generate|create|make|draw|design|paint|produce)\s+(an?\s+)?(image|picture|photo|illustration|art|painting|drawing|portrait|logo|icon)/i;
const IMAGE_EDIT_REGEX = /^(edit|modify|change|transform|convert|remove|add|replace|enhance|improve|upscale|redraw|restyle)/i;

export function detectImageRequest(text, files) {
  const hasImages = files.some(f => f.type?.startsWith('image/'));
  if (IMAGE_GEN_REGEX.test(text?.trim())) return 'generate';
  if (hasImages && IMAGE_EDIT_REGEX.test(text?.trim())) return 'edit';
  return null;
}
