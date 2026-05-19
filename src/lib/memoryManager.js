import { base44 } from '@/api/base44Client';

/**
 * Loads all user memories and returns a formatted context string.
 */
export async function getMemoryContext() {
  try {
    const memories = await base44.entities.UserMemory.list('-importance', 50);
    if (!memories || memories.length === 0) return '';
    const grouped = {};
    memories.forEach(m => {
      if (!grouped[m.category]) grouped[m.category] = [];
      grouped[m.category].push(`• ${m.key}: ${m.value}`);
    });
    const lines = Object.entries(grouped).map(([cat, items]) =>
      `[${cat.toUpperCase()}]\n${items.join('\n')}`
    );
    return lines.join('\n\n');
  } catch { return ''; }
}

/**
 * Extracts and saves new memory facts from a conversation exchange.
 */
export async function extractAndSaveMemories(userMessage, assistantResponse) {
  if (!userMessage || userMessage.length < 10) return;
  try {
    const result = await base44.integrations.Core.InvokeLLM({
      prompt: `You are a memory extraction system. Analyze the user message and extract any important personal facts, preferences, goals, or corrections worth remembering long-term.

USER MESSAGE: "${userMessage}"
AI RESPONSE SUMMARY: "${assistantResponse?.substring(0, 300) || ''}"

Extract facts ONLY if they are clearly stated. Return JSON:
{
  "memories": [
    { "category": "preference|fact|goal|project|skill|context|correction", "key": "short label", "value": "what to remember", "importance": 1-10 }
  ]
}
Return empty array if nothing important. Be conservative — only extract clear, useful facts.`,
      response_json_schema: {
        type: "object",
        properties: {
          memories: {
            type: "array",
            items: {
              type: "object",
              properties: {
                category: { type: "string" },
                key: { type: "string" },
                value: { type: "string" },
                importance: { type: "number" }
              }
            }
          }
        }
      }
    });

    const memories = result?.memories || [];
    for (const mem of memories) {
      if (mem.key && mem.value && mem.importance >= 4) {
        await base44.entities.UserMemory.create({
          category: mem.category || 'fact',
          key: mem.key,
          value: mem.value,
          importance: mem.importance,
          last_referenced: new Date().toISOString()
        });
      }
    }
  } catch { /* silent fail */ }
}

/**
 * Compresses a long conversation into a summary for context efficiency.
 */
export async function summarizeConversation(messages) {
  if (!messages || messages.length < 6) return null;
  try {
    const text = messages.slice(0, -4).map(m =>
      `${m.role === 'user' ? 'User' : 'AI'}: ${m.content}`
    ).join('\n\n');
    const summary = await base44.integrations.Core.InvokeLLM({
      prompt: `Summarize this conversation in 3-5 bullet points, preserving key decisions, facts, and context:\n\n${text}\n\nBe concise and factual.`
    });
    return typeof summary === 'string' ? summary : null;
  } catch { return null; }
}