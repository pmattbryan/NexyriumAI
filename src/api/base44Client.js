import { supabase } from '@/lib/supabaseClient';
import { Capacitor } from '@capacitor/core';

const AI_API_BASE_URL = (import.meta.env.VITE_AI_API_BASE_URL || '').replace(/\/$/, '');

const apiUrl = (path) => {
  if (AI_API_BASE_URL) return `${AI_API_BASE_URL}${path}`;
  if (Capacitor.isNativePlatform()) {
    throw new Error('AI backend URL is not configured for mobile. Set VITE_AI_API_BASE_URL to your hosted backend URL.');
  }
  return path;
};

const mapSortField = (field) => {
  const mapping = {
    created_date: 'created_at',
    updated_date: 'updated_at',
    importance: 'importance',
  };
  return mapping[field] || field;
};

const parseSort = (sortQuery) => {
  if (!sortQuery) return { column: 'updated_at', ascending: false };
  const isDesc = sortQuery.startsWith('-');
  const rawField = isDesc ? sortQuery.slice(1) : sortQuery;
  return {
    column: mapSortField(rawField),
    ascending: !isDesc,
  };
};

const throwIfError = (error, context) => {
  if (!error) return;
  throw new Error(`${context}: ${error.message}`);
};

const getLoggedInUser = async () => {
  const { data, error } = await supabase.auth.getUser();
  throwIfError(error, 'Failed to get logged-in user');
  if (!data?.user) {
    throw new Error('No logged-in user found');
  }
  return data.user;
};

const mapMessageForUi = (row) => ({
  id: row.id,
  role: row.role,
  content: row.content,
  file_urls: row.file_urls || [],
  image_url: row.image_url || null,
  agent: row.agent || null,
  usedWebSearch: Boolean(row.used_web_search),
  timestamp: row.timestamp || row.created_at,
});

const saveConversationMessages = async (conversationId, userId, messages) => {
  const { error: deleteError } = await supabase
    .from('messages')
    .delete()
    .eq('conversation_id', conversationId)
    .eq('user_id', userId);
  throwIfError(deleteError, 'Failed to replace conversation messages');

  if (!messages?.length) return;

  const payload = messages.map((message) => ({
    conversation_id: conversationId,
    user_id: userId,
    role: message.role || 'assistant',
    content: message.content || '',
    file_urls: message.file_urls || [],
    image_url: message.image_url || null,
    agent: message.agent || null,
    used_web_search: Boolean(message.usedWebSearch),
    timestamp: message.timestamp || new Date().toISOString(),
  }));

  const { error: insertError } = await supabase.from('messages').insert(payload);
  throwIfError(insertError, 'Failed to save conversation messages');
};

const loadMessagesByConversationIds = async (conversationIds, userId) => {
  if (!conversationIds.length) return new Map();

  const { data, error } = await supabase
    .from('messages')
    .select('*')
    .eq('user_id', userId)
    .in('conversation_id', conversationIds)
    .order('timestamp', { ascending: true });
  throwIfError(error, 'Failed to load messages');

  const grouped = new Map();
  for (const row of data || []) {
    if (!grouped.has(row.conversation_id)) {
      grouped.set(row.conversation_id, []);
    }
    grouped.get(row.conversation_id).push(mapMessageForUi(row));
  }
  return grouped;
};

export const base44 = {
  auth: {
    async me() {
      const user = await getLoggedInUser();
      const { data: profile, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();
      throwIfError(error, 'Failed to fetch profile');

      if (!profile) {
        const profilePayload = {
          id: user.id,
          email: user.email || null,
          full_name: user.user_metadata?.full_name || user.user_metadata?.name || '',
          avatar_url: user.user_metadata?.avatar_url || '',
          provider: user.app_metadata?.provider || 'email',
          role: 'user',
          updated_at: new Date().toISOString(),
        };

        const { data: createdProfile, error: createError } = await supabase
          .from('profiles')
          .upsert(profilePayload, { onConflict: 'id' })
          .select('*')
          .single();
        throwIfError(createError, 'Failed to create profile');

        return {
          id: user.id,
          email: user.email || null,
          full_name: createdProfile?.full_name || profilePayload.full_name,
          avatar_url: createdProfile?.avatar_url || profilePayload.avatar_url,
          role: createdProfile?.role || profilePayload.role,
          provider: user.app_metadata?.provider || 'email',
          ...createdProfile,
        };
      }

      return {
        id: user.id,
        email: user.email || null,
        full_name: profile?.full_name || user.user_metadata?.full_name || '',
        avatar_url: profile?.avatar_url || user.user_metadata?.avatar_url || '',
        role: profile?.role || 'user',
        provider: user.app_metadata?.provider || 'email',
        ...profile,
      };
    },
    async updateMe(payload) {
      const user = await getLoggedInUser();
      const row = { id: user.id, ...payload, updated_at: new Date().toISOString() };
      const { data, error } = await supabase
        .from('profiles')
        .upsert(row, { onConflict: 'id' })
        .select('*')
        .single();
      throwIfError(error, 'Failed to update profile');
      return data;
    },
    async logout(redirectUrl) {
      const { error } = await supabase.auth.signOut();
      throwIfError(error, 'Failed to sign out');
      if (redirectUrl) window.location.href = redirectUrl;
    },
    redirectToLogin(returnUrl) {
      window.location.href = returnUrl || '/';
    },
  },
  entities: {
    Conversation: {
      async list(sort = '-updated_date', limit = 100) {
        const user = await getLoggedInUser();
        const parsedSort = parseSort(sort);

        const { data: conversations, error } = await supabase
          .from('conversations')
          .select('*')
          .eq('user_id', user.id)
          .order(parsedSort.column, { ascending: parsedSort.ascending })
          .limit(limit);
        throwIfError(error, 'Failed to load conversations');

        const ids = (conversations || []).map((c) => c.id);
        const messagesByConversation = await loadMessagesByConversationIds(ids, user.id);

        return (conversations || []).map((conversation) => ({
          ...conversation,
          created_date: conversation.created_at,
          updated_date: conversation.updated_at,
          messages: messagesByConversation.get(conversation.id) || [],
        }));
      },
      async create(payload) {
        const user = await getLoggedInUser();
        const insertPayload = {
          user_id: user.id,
          title: payload?.title || 'New Chat',
          pinned: Boolean(payload?.pinned),
        };

        const { data: conversation, error } = await supabase
          .from('conversations')
          .insert(insertPayload)
          .select('*')
          .single();
        throwIfError(error, 'Failed to create conversation');

        await saveConversationMessages(conversation.id, user.id, payload?.messages || []);
        return {
          ...conversation,
          created_date: conversation.created_at,
          updated_date: conversation.updated_at,
          messages: payload?.messages || [],
        };
      },
      async update(id, payload) {
        const user = await getLoggedInUser();
        const updatePayload = { updated_at: new Date().toISOString() };
        if (Object.prototype.hasOwnProperty.call(payload, 'title')) updatePayload.title = payload.title;
        if (Object.prototype.hasOwnProperty.call(payload, 'pinned')) updatePayload.pinned = payload.pinned;

        const { data: conversation, error } = await supabase
          .from('conversations')
          .update(updatePayload)
          .eq('id', id)
          .eq('user_id', user.id)
          .select('*')
          .maybeSingle();
        throwIfError(error, 'Failed to update conversation');
        if (!conversation) throw new Error('Conversation not found');

        if (Object.prototype.hasOwnProperty.call(payload, 'messages')) {
          await saveConversationMessages(id, user.id, payload.messages || []);
        }

        const messagesByConversation = await loadMessagesByConversationIds([id], user.id);
        return {
          ...conversation,
          created_date: conversation.created_at,
          updated_date: conversation.updated_at,
          messages: messagesByConversation.get(id) || [],
        };
      },
      async delete(id) {
        const user = await getLoggedInUser();

        const { error: messagesError } = await supabase
          .from('messages')
          .delete()
          .eq('conversation_id', id)
          .eq('user_id', user.id);
        throwIfError(messagesError, 'Failed to delete conversation messages');

        const { error } = await supabase
          .from('conversations')
          .delete()
          .eq('id', id)
          .eq('user_id', user.id);
        throwIfError(error, 'Failed to delete conversation');

        return { success: true };
      },
    },
    UserMemory: {
      async list(sort = '-created_date', limit = 50) {
        const user = await getLoggedInUser();
        const parsedSort = parseSort(sort);
        const { data, error } = await supabase
          .from('memories')
          .select('*')
          .eq('user_id', user.id)
          .order(parsedSort.column, { ascending: parsedSort.ascending })
          .limit(limit);
        throwIfError(error, 'Failed to load memories');
        return (data || []).map((row) => ({ ...row, created_date: row.created_at, updated_date: row.updated_at }));
      },
      async create(payload) {
        const user = await getLoggedInUser();
        const { data, error } = await supabase
          .from('memories')
          .insert({ user_id: user.id, ...payload })
          .select('*')
          .single();
        throwIfError(error, 'Failed to create memory');
        return { ...data, created_date: data.created_at, updated_date: data.updated_at };
      },
      async delete(id) {
        const user = await getLoggedInUser();
        const { error } = await supabase
          .from('memories')
          .delete()
          .eq('id', id)
          .eq('user_id', user.id);
        throwIfError(error, 'Failed to delete memory');
        return { success: true };
      },
    },
  },
  integrations: {
    Core: {
      async UploadFile({ file }) {
        const user = await getLoggedInUser();
        const fileUrl = URL.createObjectURL(file);
        const { error } = await supabase.from('uploaded_files').insert({
          user_id: user.id,
          file_name: file.name,
          mime_type: file.type,
          size: file.size,
          file_type: file.type,
          file_url: fileUrl,
        });
        throwIfError(error, 'Failed to save uploaded file');
        return { file_url: fileUrl };
      },
      async GenerateImage({ prompt, existing_image_urls = [] }) {
        const user = await getLoggedInUser();
        const finalPrompt = (prompt || 'Nexyrium').trim();
        const url = `/api/image/proxy?prompt=${encodeURIComponent(finalPrompt)}`;
        const { error } = await supabase.from('generated_images').insert({
          user_id: user.id,
          prompt: finalPrompt,
          source_image_urls: existing_image_urls,
          image_url: url,
        });
        throwIfError(error, 'Failed to save generated image');
        return { url };
      },
      async InvokeLLM(config = {}) {
        const response = await fetch(apiUrl('/api/llm'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: config.prompt || '',
            messages: config.messages || null,
            response_json_schema: config.response_json_schema || null,
          }),
        });

        let body = {};
        try {
          body = await response.json();
        } catch {
          body = {};
        }

        if (!response.ok) {
          throw new Error(body.error || 'AI request failed');
        }

        const text = body.text || '';
        if (config.response_json_schema) {
          try {
            return JSON.parse(text);
          } catch {
            return { memories: [] };
          }
        }
        return text;
      },
      async InvokeLLMStream(config = {}, onToken = () => {}) {
        const response = await fetch(apiUrl('/api/llm/stream'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: config.prompt || '',
            messages: config.messages || null,
            response_json_schema: config.response_json_schema || null,
            routing: config.routing || null,
            max_output_tokens: config.max_output_tokens || null,
          }),
        });

        if (!response.ok || !response.body) {
          let body = {};
          try {
            body = await response.json();
          } catch {
            body = {};
          }
          throw new Error(body.error || 'AI streaming request failed');
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let finalText = '';
        let lastFlush = 0;

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          let newlineIndex = buffer.indexOf('\n');
          while (newlineIndex >= 0) {
            const line = buffer.slice(0, newlineIndex).trim();
            buffer = buffer.slice(newlineIndex + 1);
            if (line) {
              try {
                const event = JSON.parse(line);
                if (event.type === 'token' && typeof event.value === 'string') {
                  finalText += event.value;
                  const now = Date.now();
                  if (now - lastFlush > 80 || event.value.includes('\n')) {
                    lastFlush = now;
                    onToken(event.value, finalText);
                  }
                }
                if (event.type === 'error') {
                  throw new Error(event.error || 'AI streaming request failed');
                }
              } catch (error) {
                if (line.includes('"type":"error"') || line.includes('"type": "error"')) {
                  throw error;
                }
              }
            }
            newlineIndex = buffer.indexOf('\n');
          }
        }

        onToken('', finalText);
        return finalText;
      },
    },
  },
};
