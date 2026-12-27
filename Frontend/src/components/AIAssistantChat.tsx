import React, { useState, useRef, useEffect } from 'react';
import axios from 'axios';
import {
  MessageCircle,
  X,
  Send,
  Bot,
  User,
  Globe,
  ExternalLink,
  AlertCircle,
  RefreshCw,
  Database,
  Copy,
  Check,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { API_URL } from '../config';
import FieldSelector from './FieldSelector';
import { getInMemoryToken } from '../lib/authToken';

interface SourceRef {
  id: string;
  title: string;
  publisher: string;
  url: string;
  date?: string;
}

interface ToolResult {
  tool: string;
  provenance: 'measured' | 'historical' | 'estimated' | 'simulated' | 'unavailable';
  summary: string;
}

interface Message {
  role: 'user' | 'assistant';
  text: string;
  sources?: SourceRef[];
  toolResults?: ToolResult[];
  provider?: string;
  model?: string;
  status?: 'ok' | 'provider_unavailable' | 'timeout' | 'error';
  retryText?: string;
}

const CHAT_LANGUAGES = [
  { code: 'en', label: 'EN', flag: '🇬🇧' },
  { code: 'ta', label: 'TA', flag: '🇮🇳' },
  { code: 'hi', label: 'HI', flag: '🇮🇳' },
  { code: 'te', label: 'TE', flag: '🇮🇳' },
  { code: 'kn', label: 'KN', flag: '🇮🇳' },
  { code: 'ml', label: 'ML', flag: '🇮🇳' },
];

const PROVENANCE_STYLES: Record<string, string> = {
  measured: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  historical: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  estimated: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  simulated: 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300',
  unavailable: 'bg-gray-200 text-gray-600 dark:bg-gray-700 dark:text-gray-300',
};

const AIAssistantChat: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [selectedFieldId, setSelectedFieldId] = useState<string>('');
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [providerState, setProviderState] = useState<{
    available: boolean;
    provider: string;
    model: string;
    reason?: string;
  } | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const currentLang =
    CHAT_LANGUAGES.find((l) => i18n.language?.startsWith(l.code)) || CHAT_LANGUAGES[0];

  useEffect(() => {
    if (!open) return;
    const token = getInMemoryToken();
    if (!token) return;
    axios
      .get(`${API_URL}/assistant/status`, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 4000,
      })
      .then((res) => setProviderState(res.data))
      .catch(() =>
        setProviderState({
          available: false,
          provider: 'unavailable',
          model: 'none',
          reason: 'Unable to reach assistant status endpoint.',
        })
      );
  }, [open]);

  useEffect(() => {
    if (messages.length === 0) {
      setMessages([
        {
          role: 'assistant',
          text: t(
            'ai.responses.greeting',
            'Ask about your field readings, irrigation recommendations, soil profile, or weather context. Answers use retrieved AgriFlux data and public agricultural references—never fabricated readings or confidence scores.'
          ),
          status: 'ok',
        },
      ]);
    }
  }, [t, messages.length]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const cycleLanguage = () => {
    const idx = CHAT_LANGUAGES.findIndex((l) => l.code === currentLang.code);
    const next = CHAT_LANGUAGES[(idx + 1) % CHAT_LANGUAGES.length].code;
    i18n.changeLanguage(next);
  };

  const sendMessage = async (text?: string) => {
    const userMsg = (text ?? input).trim();
    if (!userMsg || loading) return;
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', text: userMsg }]);
    setLoading(true);

    const token = getInMemoryToken();
    if (!token) {
      setLoading(false);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: 'Please sign in to access your field data and the AI assistant.',
          status: 'error',
          retryText: userMsg,
        },
      ]);
      return;
    }

    try {
      const res = await axios.post(
        `${API_URL}/assistant/chat`,
        {
          message: userMsg,
          conversationId,
          language: currentLang.code,
          ...(selectedFieldId ? { fieldId: selectedFieldId } : {}),
        },
        {
          headers: { Authorization: `Bearer ${token}` },
          timeout: 30000,
        }
      );

      const data = res.data;
      if (data.conversationId) setConversationId(data.conversationId);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: data.answer,
          sources: data.sources || [],
          toolResults: data.toolResults || [],
          provider: data.provider,
          model: data.model,
          status: data.status || 'ok',
        },
      ]);
    } catch (err: unknown) {
      const axiosErr = axios.isAxiosError(err) ? err : null;
      const payload = axiosErr?.response?.data as
        | {
            answer?: string;
            message?: string;
            sources?: SourceRef[];
            toolResults?: ToolResult[];
            conversationId?: string;
            status?: Message['status'];
          }
        | undefined;
      if (payload?.conversationId) setConversationId(payload.conversationId);

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text:
            payload?.answer ||
            payload?.message ||
            'AI assistant service is currently unavailable. Please verify backend connectivity and AI provider configuration (Gemini / optional Ollama).',
          sources: payload?.sources || [],
          toolResults: payload?.toolResults || [],
          status: payload?.status || 'provider_unavailable',
          retryText: userMsg,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const quickSuggestions = [
    t('ai.tags.fieldStatus', 'What is happening with my field?'),
    t('ai.tags.irrigation', 'Why is irrigation recommended?'),
    t('ai.tags.soil', 'Summarize my soil profile'),
    t('ai.tags.weather', 'Recent weather context'),
  ];

  return (
    <>
      <button
        id="ai-chat-button"
        onClick={() => setOpen(!open)}
        className="fixed bottom-28 lg:bottom-6 right-4 lg:right-6 w-14 h-14 gradient-green rounded-full shadow-lg dark:shadow-dark-xl flex items-center justify-center text-white hover:scale-110 transition-all duration-200 z-50"
        aria-label={open ? 'Close AgriFlux AI Assistant' : 'Open AgriFlux AI Assistant'}
        aria-expanded={open}
      >
        {open ? <X size={22} /> : <MessageCircle size={22} />}
      </button>

      {open && (
        <div
          role="region"
          aria-label="AgriFlux AI Assistant Chat"
          className="fixed bottom-40 lg:bottom-24 right-4 lg:right-6 w-[340px] sm:w-[440px] bg-white dark:bg-gray-900 rounded-3xl shadow-2xl border border-gray-200/60 dark:border-gray-700/60 z-50 flex flex-col overflow-hidden animate-slide-up"
          style={{ maxHeight: '580px' }}
        >
          {/* Header */}
          <div className="gradient-green p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 bg-white/20 rounded-full flex items-center justify-center">
                <Bot size={18} className="text-white" />
              </div>
              <div>
                <p className="font-bold text-white text-sm">{t('ai.title', 'AgriFlux AI')}</p>
                <p className="text-primary-100 text-[11px] flex items-center gap-1.5">
                  <span
                    className={`w-1.5 h-1.5 rounded-full inline-block ${
                      providerState?.available ? 'bg-green-300' : 'bg-amber-300'
                    }`}
                  />
                  {providerState?.available
                    ? `${providerState.provider} · ${providerState.model}`
                    : 'Model unavailable (retrieval active)'}
                </p>
              </div>
            </div>
            <button
              onClick={cycleLanguage}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-white/20 hover:bg-white/30 rounded-lg text-white text-xs font-bold transition-all"
              title={t('header.changeLanguage', 'Change Language')}
            >
              <Globe size={12} />
              <span>{currentLang.flag}</span>
              <span>{currentLang.label}</span>
            </button>
          </div>

          {providerState && !providerState.available && (
            <div className="px-3 py-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/50 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
              <AlertCircle size={14} className="flex-shrink-0 mt-0.5" />
              <span>{providerState.reason || 'LLM provider not configured.'}</span>
            </div>
          )}

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.map((m, i) => (
              <div key={i} className={`flex gap-2 ${m.role === 'user' ? 'flex-row-reverse' : ''}`}>
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ${
                    m.role === 'assistant' ? 'gradient-green' : 'bg-gray-200 dark:bg-gray-600'
                  }`}
                >
                  {m.role === 'assistant' ? (
                    <Bot size={12} className="text-white" />
                  ) : (
                    <User size={12} className="text-gray-600 dark:text-gray-300" />
                  )}
                </div>
                <div className="flex flex-col gap-1.5 max-w-[82%]">
                  <div
                    className={`px-3 py-2 rounded-xl text-sm leading-relaxed whitespace-pre-wrap ${
                      m.role === 'assistant'
                        ? m.status && m.status !== 'ok'
                          ? 'bg-amber-50 dark:bg-amber-900/20 text-amber-900 dark:text-amber-200 border border-amber-200/70 dark:border-amber-800/50 rounded-tl-sm'
                          : 'bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200 rounded-tl-sm'
                        : 'bg-primary-500 text-white rounded-tr-sm'
                    }`}
                  >
                    {m.text}
                  </div>

                  {/* Retrieved Field Context / Tool Activity */}
                  {m.role === 'assistant' && m.toolResults && m.toolResults.length > 0 && (
                    <div className="space-y-1 pl-1">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 flex items-center gap-1">
                        <Database size={10} /> Retrieved Context
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {m.toolResults.map((tr, idx) => (
                          <span
                            key={`${tr.tool}-${idx}`}
                            title={tr.summary}
                            className={`text-[9px] font-semibold px-1.5 py-0.5 rounded ${
                              PROVENANCE_STYLES[tr.provenance] || PROVENANCE_STYLES.unavailable
                            }`}
                          >
                            {tr.tool.replace('get_', '')}: {tr.provenance}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Verified Source Citations */}
                  {m.role === 'assistant' && m.sources && m.sources.length > 0 && (
                    <div className="space-y-1 pl-1">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                        Verified Sources
                      </p>
                      {m.sources.map((src) => (
                        <a
                          key={src.id}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1 text-[10px] text-primary-600 dark:text-primary-400 hover:underline"
                        >
                          <ExternalLink size={9} className="flex-shrink-0" />
                          <span className="truncate">
                            {src.title} — {src.publisher}
                          </span>
                        </a>
                      ))}
                    </div>
                  )}

                  {/* Copy response + Retry action */}
                  {m.role === 'assistant' && (
                    <div className="flex items-center gap-3 pl-1">
                      <button
                        onClick={() => {
                          void navigator.clipboard.writeText(m.text);
                          setCopiedIdx(i);
                          setTimeout(() => setCopiedIdx((cur) => (cur === i ? null : cur)), 1500);
                        }}
                        className="flex items-center gap-1 text-[10px] font-semibold text-gray-400 hover:text-primary-600"
                      >
                        {copiedIdx === i ? <Check size={10} /> : <Copy size={10} />}
                        {copiedIdx === i ? 'Copied' : 'Copy'}
                      </button>
                      {m.retryText && (
                        <button
                          onClick={() => sendMessage(m.retryText)}
                          className="flex items-center gap-1 text-[10px] font-semibold text-primary-600 hover:underline"
                        >
                          <RefreshCw size={10} /> Retry
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex gap-2">
                <div className="w-7 h-7 rounded-full gradient-green flex items-center justify-center">
                  <Bot size={12} className="text-white" />
                </div>
                <div className="bg-gray-100 dark:bg-gray-800 px-3 py-2 rounded-xl rounded-tl-sm text-xs text-gray-500 flex items-center gap-2">
                  <RefreshCw size={12} className="animate-spin" />
                  Retrieving field context &amp; sources...
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Quick suggestions */}
          <div className="px-3 py-2 flex gap-2 overflow-x-auto no-scrollbar border-t border-gray-100 dark:border-gray-700/50">
            {quickSuggestions.map((s) => (
              <button
                key={s}
                onClick={() => sendMessage(s)}
                disabled={loading}
                className="flex-shrink-0 text-xs font-semibold px-3 py-1.5 bg-primary-50 dark:bg-primary-900/20 text-primary-600 dark:text-primary-400 rounded-full hover:bg-primary-100 dark:hover:bg-primary-800/40 transition-colors border border-primary-100 dark:border-primary-800/50 disabled:opacity-50"
              >
                {s}
              </button>
            ))}
          </div>

          {/* Active Field Context Selector */}
          <div className="px-3 py-2 border-t border-gray-100 dark:border-gray-700/50 bg-gray-50/40 dark:bg-gray-800/40">
            <FieldSelector
              value={selectedFieldId}
              onChange={({ field }) => setSelectedFieldId(field?._id || '')}
              label="Field"
            />
          </div>

          {/* Input */}
          <div className="p-3 border-t border-gray-100 dark:border-gray-700 flex gap-2 items-center bg-gray-50/50 dark:bg-gray-800/50">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
              placeholder={t('ai.placeholder', 'Ask about your field, irrigation, soil, weather...')}
              className="flex-1 text-sm px-4 py-2.5 bg-white dark:bg-gray-700/70 rounded-xl border border-gray-200 dark:border-gray-600 focus:outline-none focus:ring-2 focus:ring-primary-500/50 text-gray-800 dark:text-gray-200 placeholder-gray-400 transition-all"
            />
            <button
              onClick={() => sendMessage()}
              disabled={!input.trim() || loading}
              className="w-10 h-10 gradient-green rounded-xl flex items-center justify-center text-white disabled:opacity-50 hover:scale-105 active:scale-95 transition-transform flex-shrink-0 shadow-md shadow-primary-500/20"
            >
              <Send size={15} />
            </button>
          </div>
          <p className="px-3 pb-2 text-[9px] text-center text-gray-400 bg-gray-50/50 dark:bg-gray-800/50">
            Not a certified diagnosis or direct pump control. Verify field conditions before acting.
          </p>
        </div>
      )}
    </>
  );
};

export default AIAssistantChat;
