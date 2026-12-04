/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useState } from 'react';
import { AnalysisOutputPanel } from './components/AnalysisOutputPanel';
import { AntiSlipView } from './components/AntiSlipView';
import { BatchCrmView } from './components/BatchCrmView';
import { BusinessProfileModal } from './components/BusinessProfileModal';
import { ChatInputPanel } from './components/ChatInputPanel';
import { GoalNavigatorBar, type QuickGoalId } from './components/GoalNavigatorBar';
import { HistoryView } from './components/HistoryView';
import { IntegrationGuideView } from './components/IntegrationGuideView';
import { RevenueAnchorBar } from './components/RevenueAnchorBar';
import { SimulatorView } from './components/SimulatorView';
import { TopBar, type AppView } from './components/TopBar';
import { EMPTY_BUSINESS_PROFILE, extractLikelyClientKey } from './data/businessPresets';
import { DEMO_CHATS } from './data/presets';
import { isStaticHostingWithoutBackend, postApi } from './utils/api';
import { runLocalLearnMaterial } from './utils/localReanimatorEngine';
import type {
  AnalysisResult,
  AnalyzeRequest,
  BusinessProfile,
  ClientMemoryEntry,
  ClientReconRequest,
  ClientReconResult,
  CrmSystem,
  LearnedKnowledgeSummary,
  LearnedMaterialItem,
  LearnMaterialRequest,
  LearnMaterialResponse,
  MessengerChannel,
  SalesSegment,
  SavedAnalysisRecord,
  ScenarioId,
  SilenceBucket,
} from './types/reanimator';

const HISTORY_STORAGE_KEY = 'reanimator_history_2027_v2';
const CHECK_STORAGE_KEY = 'reanimator_avg_check_v1';
const ADVANTAGE_STORAGE_KEY = 'reanimator_company_advantage_v1';
const LEARNED_KB_STORAGE_KEY = 'reanimator_learned_kb_v1';
const SAVED_MARGIN_STORAGE_KEY = 'reanimator_saved_margin_v1';
const BUSINESS_PROFILE_STORAGE_KEY = 'reanimator_business_profile_v1';
const CLIENT_MEMORY_STORAGE_KEY = 'reanimator_client_memory_v1';

function decodeSharedPartnerHash(): { profile: BusinessProfile; averageCheck?: number } | null {
  try {
    const hash = window.location.hash || '';
    const match = hash.match(/bp=([A-Za-z0-9\-_]+)/);
    if (!match?.[1]) return null;
    const b64 = match[1].replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as { p?: Partial<BusinessProfile>; c?: number };
    if (!parsed?.p) return null;
    return {
      profile: { ...EMPTY_BUSINESS_PROFILE, ...parsed.p },
      averageCheck:
        typeof parsed.c === 'number' && Number.isFinite(parsed.c) && parsed.c > 0
          ? Math.round(parsed.c)
          : undefined,
    };
  } catch {
    return null;
  }
}

function loadSavedBusinessProfile(): BusinessProfile {
  const shared = decodeSharedPartnerHash();
  if (shared) return shared.profile;
  try {
    const raw = localStorage.getItem(BUSINESS_PROFILE_STORAGE_KEY);
    if (!raw) return EMPTY_BUSINESS_PROFILE;
    return { ...EMPTY_BUSINESS_PROFILE, ...(JSON.parse(raw) as Partial<BusinessProfile>) };
  } catch {
    return EMPTY_BUSINESS_PROFILE;
  }
}

function loadSavedClientMemory(): Record<string, ClientMemoryEntry> {
  try {
    const raw = localStorage.getItem(CLIENT_MEMORY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, ClientMemoryEntry>) : {};
  } catch {
    return {};
  }
}

function loadSavedMarginRub(): number {
  try {
    const raw = localStorage.getItem(SAVED_MARGIN_STORAGE_KEY);
    if (!raw) return 0;
    const num = Number(raw);
    return Number.isFinite(num) && num >= 0 ? num : 0;
  } catch {
    return 0;
  }
}

function loadSavedLearnedItems(): LearnedMaterialItem[] {
  try {
    const raw = localStorage.getItem(LEARNED_KB_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LearnedMaterialItem[]) : [];
  } catch {
    return [];
  }
}

function loadSavedHistory(): SavedAnalysisRecord[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedAnalysisRecord[]) : [];
  } catch {
    return [];
  }
}

function loadSavedCheck(): number {
  const shared = decodeSharedPartnerHash();
  if (shared?.averageCheck) return shared.averageCheck;
  try {
    const raw = localStorage.getItem(CHECK_STORAGE_KEY);
    if (!raw) return 50000;
    const num = Number(raw);
    return Number.isFinite(num) && num >= 0 ? num : 50000;
  } catch {
    return 50000;
  }
}

function loadSavedAdvantage(): string {
  try {
    return localStorage.getItem(ADVANTAGE_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('workspace');

  const [segment, setSegment] = useState<SalesSegment>('b2c');
  const [channel, setChannel] = useState<MessengerChannel>('wazzup');
  const [crm, setCrm] = useState<CrmSystem>('amocrm');
  const [silenceBucket, setSilenceBucket] = useState<SilenceBucket>('3-7 дней');
  const [chatText, setChatText] = useState('');
  const [companyAdvantage, setCompanyAdvantage] = useState<string>(loadSavedAdvantage);

  const [averageCheck, setAverageCheck] = useState<number>(loadSavedCheck);
  const [hasCustomCheck, setHasCustomCheck] = useState<boolean>(() => {
    try {
      return localStorage.getItem(CHECK_STORAGE_KEY) !== null;
    } catch {
      return false;
    }
  });

  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [currentRecordId, setCurrentRecordId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clientReconTarget, setClientReconTarget] = useState('');
  const [clientRecon, setClientRecon] = useState<ClientReconResult | null>(null);
  const [isReconLoading, setIsReconLoading] = useState(false);
  const [reconError, setReconError] = useState<string | null>(null);

  const [history, setHistory] = useState<SavedAnalysisRecord[]>(loadSavedHistory);
  const [learnedItems, setLearnedItems] = useState<LearnedMaterialItem[]>(loadSavedLearnedItems);
  const [savedMarginRub, setSavedMarginRub] = useState<number>(loadSavedMarginRub);
  const [businessProfile, setBusinessProfile] = useState<BusinessProfile>(loadSavedBusinessProfile);
  const [isBusinessModalOpen, setIsBusinessModalOpen] = useState(false);
  const [clientMemory, setClientMemory] =
    useState<Record<string, ClientMemoryEntry>>(loadSavedClientMemory);
  const [antiSlipBridge, setAntiSlipBridge] = useState<{
    mode: 'draft' | 'margin' | 'cascade';
    objection?: string;
    dealAmount?: number;
  } | null>(null);
  const [simulatorFocusId, setSimulatorFocusId] = useState<string | null>(null);
  const [guideInitialSection, setGuideInitialSection] = useState<'tabs' | 'setup'>('tabs');
  const [historyInitialSubTab, setHistoryInitialSubTab] = useState<'history' | 'audit'>('history');
  const [sharedBannerName, setSharedBannerName] = useState<string | null>(() => {
    const shared = decodeSharedPartnerHash();
    if (!shared) return null;
    return shared.profile.companyName.trim() || shared.profile.niche.trim() || 'ваша компания';
  });

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history));
    } catch {
      // Ignore storage quota errors
    }
  }, [history]);

  useEffect(() => {
    try {
      localStorage.setItem(LEARNED_KB_STORAGE_KEY, JSON.stringify(learnedItems));
    } catch {
      // Ignore storage quota errors
    }
  }, [learnedItems]);

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_MARGIN_STORAGE_KEY, String(savedMarginRub));
    } catch {
      // Ignore storage quota errors
    }
  }, [savedMarginRub]);

  useEffect(() => {
    try {
      localStorage.setItem(BUSINESS_PROFILE_STORAGE_KEY, JSON.stringify(businessProfile));
    } catch {
      // Ignore storage quota errors
    }
  }, [businessProfile]);

  useEffect(() => {
    try {
      localStorage.setItem(CLIENT_MEMORY_STORAGE_KEY, JSON.stringify(clientMemory));
    } catch {
      // Ignore storage quota errors
    }
  }, [clientMemory]);

  const matchedClientMemory = useMemo<ClientMemoryEntry | null>(() => {
    if (chatText.trim().length < 8) return null;
    const extracted = extractLikelyClientKey(chatText);
    if (!extracted) return null;
    return clientMemory[extracted.key] ?? null;
  }, [chatText, clientMemory]);

  const conversionLeader = useMemo<{
    scenarioId: ScenarioId;
    ratePct: number;
    rescuedCount: number;
  } | null>(() => {
    const tracked = history.filter(
      (r) =>
        r.rescued &&
        (r.winningScenario === 'expert_value' ||
          r.winningScenario === 'tension_release' ||
          r.winningScenario === 'eco_close')
    );
    if (tracked.length === 0) return null;
    const counts: Record<ScenarioId, number> = {
      expert_value: 0,
      tension_release: 0,
      eco_close: 0,
    };
    for (const r of tracked) {
      if (r.winningScenario && r.winningScenario !== 'custom') {
        counts[r.winningScenario] += 1;
      }
    }
    const sorted = (Object.entries(counts) as Array<[ScenarioId, number]>).sort(
      (a, b) => b[1] - a[1]
    );
    const [topId, topCount] = sorted[0];
    if (!topCount) return null;
    return {
      scenarioId: topId,
      ratePct: Math.round((topCount / tracked.length) * 100),
      rescuedCount: topCount,
    };
  }, [history]);

  const learnedContext = useMemo<LearnedKnowledgeSummary>(() => {
    const unique = (arr: string[]) =>
      Array.from(new Set(arr.map((s) => s.trim()).filter(Boolean))).slice(0, 8);
    const scenarioNameMap: Record<ScenarioId, string> = {
      expert_value: 'Вариант 1 (Мягкий заход через пользу)',
      tension_release: 'Вариант 2 (Снятие напряжения / Пересборка)',
      eco_close: 'Вариант 3 (Экологичное закрытие)',
    };
    const winningPatternNote = conversionLeader
      ? `Чаще всего у этой компании срабатывает ${scenarioNameMap[conversionLeader.scenarioId]} — ${conversionLeader.ratePct}% побед (${conversionLeader.rescuedCount} спасённых сделок).`
      : undefined;
    return {
      titles: unique(learnedItems.map((i) => i.title)),
      keyFacts: unique(learnedItems.map((i) => i.keyFacts)),
      winningPhrases: unique(learnedItems.flatMap((i) => i.winningPhrases)),
      objections: unique(learnedItems.flatMap((i) => i.objections)),
      antiPatterns: unique(learnedItems.flatMap((i) => i.antiPatterns)),
      winningPatternNote,
    };
  }, [learnedItems, conversionLeader]);

  const addOrUpdateLearnedItem = (item: LearnedMaterialItem) => {
    setLearnedItems((prev) => {
      const filtered = prev.filter(
        (existing) =>
          existing.id !== item.id &&
          (!item.signature || existing.signature !== item.signature)
      );
      return [item, ...filtered].slice(0, 15);
    });
  };

  const removeLearnedItem = (id: string) => {
    setLearnedItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleAverageCheckChange = (value: number) => {
    setAverageCheck(value);
    setHasCustomCheck(true);
    try {
      localStorage.setItem(CHECK_STORAGE_KEY, String(value));
    } catch {
      // Ignore storage quota errors
    }
  };

  const handleCompanyAdvantageChange = (value: string) => {
    setCompanyAdvantage(value);
    try {
      localStorage.setItem(ADVANTAGE_STORAGE_KEY, value);
    } catch {
      // Ignore storage quota errors
    }
  };

  const handleSegmentChange = (nextSegment: SalesSegment) => {
    setSegment(nextSegment);
    if (!hasCustomCheck) {
      setAverageCheck(nextSegment === 'b2b' ? 150000 : 15000);
    }
  };

  const handleNewAnalysis = () => {
    setChatText('');
    setResult(null);
    setCurrentRecordId(null);
    setError(null);
    setClientReconTarget('');
    setClientRecon(null);
    setReconError(null);
    setActiveView('workspace');
  };

  const handleSelectView = (view: AppView) => {
    if (view !== 'antislip') setAntiSlipBridge(null);
    if (view !== 'simulator') setSimulatorFocusId(null);
    if (view === 'guide') setGuideInitialSection('tabs');
    if (view === 'history') setHistoryInitialSubTab('history');
    setActiveView(view);
  };

  const handleGoalSelect = (goalId: QuickGoalId) => {
    switch (goalId) {
      case 'reanimate_chat':
        setActiveView('workspace');
        window.requestAnimationFrame(() => {
          document.getElementById('chat-transcript-textarea')?.focus();
        });
        break;
      case 'client_recon':
        setActiveView('workspace');
        window.requestAnimationFrame(() => {
          const el = document.getElementById('client-recon-input');
          el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el?.focus();
        });
        break;
      case 'batch_crm':
        setActiveView('crm');
        break;
      case 'check_draft':
        setAntiSlipBridge({ mode: 'draft' });
        setActiveView('antislip');
        break;
      case 'defend_margin':
        setAntiSlipBridge({ mode: 'margin' });
        setActiveView('antislip');
        break;
      case 'cascade_plan':
        setAntiSlipBridge({ mode: 'cascade' });
        setActiveView('antislip');
        break;
      case 'simulator':
        setSimulatorFocusId(null);
        setActiveView('simulator');
        break;
      case 'shift_audit':
        setHistoryInitialSubTab('audit');
        setActiveView('history');
        break;
      case 'business_passport':
        setIsBusinessModalOpen(true);
        break;
      case 'connect_crm':
        setGuideInitialSection('setup');
        setActiveView('guide');
        break;
    }
  };

  const currentGoalLabel = (() => {
    switch (activeView) {
      case 'workspace':
        return 'Реаниматор и разведка';
      case 'antislip':
        if (antiSlipBridge?.mode === 'margin') return 'Анти-слив: Защитник маржи';
        if (antiSlipBridge?.mode === 'cascade') return 'Анти-слив: Каскад 1→4→10';
        return 'Анти-слив: Проверка черновика';
      case 'crm':
        return 'База CRM (пакетный разбор)';
      case 'simulator':
        return 'Тренажер переговоров';
      case 'history':
        return historyInitialSubTab === 'audit' ? 'Аудит смены РОПа' : 'История разборов';
      case 'guide':
        return guideInitialSection === 'setup' ? 'Подключение CRM' : 'Гид по вкладкам';
    }
  })();

  const handleInsertDemoChat = () => {
    const demo = DEMO_CHATS[segment];
    setChatText(demo.chatText);
    setChannel(demo.channel);
    setCrm(demo.crm);
    setSilenceBucket(demo.silenceBucket);
    setError(null);
  };

  const runAnalysis = async (override?: {
    chatText?: string;
    segment?: SalesSegment;
    channel?: MessengerChannel;
    crm?: CrmSystem;
    silenceBucket?: SilenceBucket;
  }) => {
    const nextChatText = override?.chatText ?? chatText;
    const nextSegment = override?.segment ?? segment;
    const nextChannel = override?.channel ?? channel;
    const nextCrm = override?.crm ?? crm;
    const nextSilenceBucket = override?.silenceBucket ?? silenceBucket;

    if (nextChatText.trim().length < 15 || isLoading) return;

    setIsLoading(true);
    setError(null);

    try {
      const trimmedChat = nextChatText.trim();
      const extractedClient = extractLikelyClientKey(trimmedChat);
      const existingMem = extractedClient ? clientMemory[extractedClient.key] : undefined;
      const clientMemorySummary = existingMem
        ? `Клиент ${existingMem.clientName} (${existingMem.touchesCount} пред. разбор(а)): прошлый вердикт — «${existingMem.lastVerdict}».`
        : undefined;

      const payload: AnalyzeRequest = {
        chatText: trimmedChat,
        segment: nextSegment,
        silenceBucket: nextSilenceBucket,
        channel: nextChannel,
        crm: nextCrm,
        companyAdvantage: companyAdvantage.trim() || undefined,
        learnedContext,
        businessProfile,
        clientMemorySummary,
        clientRecon: clientRecon ?? undefined,
      };

      const data = await postApi<AnalysisResult>('/api/analyze', payload);

      setResult(data);

      const newId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : String(Date.now());
      const firstLine =
        trimmedChat
          .split('\n')
          .find((l) => l.trim().length > 0) ?? trimmedChat;

      const record: SavedAnalysisRecord = {
        id: newId,
        createdAt: new Date().toISOString(),
        segment: nextSegment,
        channel: nextChannel,
        crm: nextCrm,
        silenceBucket: nextSilenceBucket,
        chatPreview: firstLine.slice(0, 120),
        chatText: trimmedChat,
        clientName: extractedClient?.displayName,
        rescued: false,
        winningScenario: null,
        result: data,
      };

      setCurrentRecordId(newId);
      setHistory((prev) => [record, ...prev].slice(0, 50));

      if (extractedClient) {
        setClientMemory((prev) => {
          const prior = prev[extractedClient.key];
          const nextNotes = Array.from(
            new Set([data.diagnosis.verdict, ...(prior?.notes ?? [])])
          ).slice(0, 4);
          return {
            ...prev,
            [extractedClient.key]: {
              clientKey: extractedClient.key,
              clientName: extractedClient.displayName,
              touchesCount: (prior?.touchesCount ?? 0) + 1,
              lastVerdict: data.diagnosis.verdict,
              lastChannel: nextChannel,
              lastUpdatedAt: new Date().toISOString(),
              notes: nextNotes,
            },
          };
        });
      }

      // Автообучение на загруженной переписке или скрипте (кроме неизменённого демо-примера)
      const isRawDemo =
        trimmedChat === DEMO_CHATS.b2c.chatText.trim() ||
        trimmedChat === DEMO_CHATS.b2b.chatText.trim();
      if (!isRawDemo && trimmedChat.length >= 40) {
        const { item: localItem } = runLocalLearnMaterial({
          text: trimmedChat,
          kind: 'auto',
          segment: nextSegment,
          channel: nextChannel,
          crm: nextCrm,
        });
        if (data.diagnosis?.verdict && !localItem.objections.length) {
          localItem.objections = [data.diagnosis.verdict.slice(0, 110)];
        }
        addOrUpdateLearnedItem(localItem);

        // При подключённом сервере тихо углубляем выученную карточку через Gemini без блокировки интерфейса
        if (!isStaticHostingWithoutBackend()) {
          void postApi<LearnMaterialResponse>('/api/learn-material', {
            text: trimmedChat,
            kind: 'auto',
            segment: nextSegment,
            channel: nextChannel,
            crm: nextCrm,
          } satisfies LearnMaterialRequest)
            .then((res) => {
              if (res.item?.scenario) {
                addOrUpdateLearnedItem(res.item);
              }
            })
            .catch(() => {
              // Keep instant local item on silent background error
            });
        }
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Не удалось связаться с сервером. Проверьте подключение и попробуйте снова.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleAnalyze = () => {
    void runAnalysis();
  };

  const handleRunClientRecon = async (overrideQuery?: string) => {
    const query = (overrideQuery ?? clientReconTarget).trim();
    if (query.length < 2 || isReconLoading) return;
    if (overrideQuery !== undefined) {
      setClientReconTarget(overrideQuery);
    }
    setIsReconLoading(true);
    setReconError(null);
    try {
      const data = await postApi<ClientReconResult>('/api/client-recon', {
        companyOrUrl: query,
        chatText: chatText.trim() || undefined,
        segment,
        channel,
        businessProfile,
      } satisfies ClientReconRequest);
      setClientRecon(data);
    } catch (err) {
      setReconError(
        err instanceof Error ? err.message : 'Не удалось провести разведку по клиенту.'
      );
    } finally {
      setIsReconLoading(false);
    }
  };

  const handleRunDemoNow = () => {
    const demo = DEMO_CHATS[segment];
    setChatText(demo.chatText);
    setChannel(demo.channel);
    setCrm(demo.crm);
    setSilenceBucket(demo.silenceBucket);
    setError(null);
    void runAnalysis({
      chatText: demo.chatText,
      segment,
      channel: demo.channel,
      crm: demo.crm,
      silenceBucket: demo.silenceBucket,
    });
  };

  const handleSendToMarginDefender = (sourceChat: string, extractedBudgetRub?: number) => {
    const snippet = sourceChat.trim().slice(0, 420);
    const targetDealAmount =
      extractedBudgetRub && extractedBudgetRub >= 1000
        ? extractedBudgetRub
        : averageCheck > 0
          ? averageCheck
          : undefined;
    setAntiSlipBridge({
      mode: 'margin',
      objection: snippet || 'Просят скидку или сравнивают с конкурентом',
      dealAmount: targetDealAmount,
    });
    setActiveView('antislip');
  };

  const handlePracticeInSimulator = (sourceChat: string) => {
    const trimmed = sourceChat.trim();
    if (trimmed.length >= 20) {
      const { item } = runLocalLearnMaterial({
        text: trimmed,
        kind: 'dialogue',
        segment,
        channel,
        crm,
      });
      if (result?.diagnosis?.verdict && !item.objections.length) {
        item.objections = [result.diagnosis.verdict.slice(0, 110)];
      }
      addOrUpdateLearnedItem(item);
      setSimulatorFocusId(item.scenario.id);

      if (!isStaticHostingWithoutBackend()) {
        void postApi<LearnMaterialResponse>('/api/learn-material', {
          text: trimmed,
          kind: 'dialogue',
          segment,
          channel,
          crm,
        } satisfies LearnMaterialRequest)
          .then((res) => {
            if (res.item?.scenario) {
              addOrUpdateLearnedItem(res.item);
              setSimulatorFocusId(res.item.scenario.id);
            }
          })
          .catch(() => {
            // Keep local scenario
          });
      }
    } else {
      setSimulatorFocusId(null);
    }
    setActiveView('simulator');
  };

  const handleToggleRescued = (id: string) => {
    const target = history.find((rec) => rec.id === id);
    const becomingRescued = target ? !target.rescued : false;

    setHistory((prev) =>
      prev.map((rec) =>
        rec.id === id
          ? {
              ...rec,
              rescued: !rec.rescued,
              winningScenario: !rec.rescued ? rec.winningScenario ?? 'expert_value' : null,
            }
          : rec
      )
    );

    // Запоминаем сработавший заход при отметке «Клиент вернулся в диалог»
    if (target && becomingRescued) {
      const winnerId = target.winningScenario ?? 'expert_value';
      const winningText =
        target.result.scenarios.find((s) => s.id === winnerId)?.message ??
        target.result.scenarios[0]?.message;
      if (winningText) {
        const sig = target.chatText.slice(0, 120).toLowerCase().replace(/\s+/g, ' ');
        setLearnedItems((prev) => {
          const existing = prev.find((i) => i.signature === sig);
          if (existing) {
            return prev.map((i) =>
              i.id === existing.id
                ? {
                    ...i,
                    winningPhrases: Array.from(
                      new Set([winningText.slice(0, 160), ...i.winningPhrases])
                    ).slice(0, 5),
                  }
                : i
            );
          }
          const { item } = runLocalLearnMaterial({
            text: target.chatText,
            kind: 'dialogue',
            segment: target.segment,
            channel: target.channel,
            crm: target.crm,
          });
          item.winningPhrases = Array.from(
            new Set([winningText.slice(0, 160), ...item.winningPhrases])
          ).slice(0, 5);
          return [item, ...prev].slice(0, 15);
        });
      }
    }
  };

  const handleSelectWinningScenario = (id: string, winner: ScenarioId | 'custom') => {
    setHistory((prev) =>
      prev.map((rec) => (rec.id === id ? { ...rec, winningScenario: winner } : rec))
    );
  };

  const handleUpdateScenarioMessage = (scenarioId: ScenarioId, message: string) => {
    setResult((prev) => {
      if (!prev) return prev;
      const updated: AnalysisResult = {
        ...prev,
        scenarios: prev.scenarios.map((s) =>
          s.id === scenarioId ? { ...s, message } : s
        ),
      };

      if (currentRecordId) {
        setHistory((hist) =>
          hist.map((rec) =>
            rec.id === currentRecordId ? { ...rec, result: updated } : rec
          )
        );
      }

      return updated;
    });
  };

  const handleLoadRecord = (record: SavedAnalysisRecord) => {
    setSegment(record.segment);
    setChannel(record.channel);
    setCrm(record.crm);
    setSilenceBucket(record.silenceBucket);
    setChatText(record.chatText);
    setResult(record.result);
    setCurrentRecordId(record.id);
    setError(null);
    setActiveView('workspace');
  };

  const handleDeleteRecord = (id: string) => {
    setHistory((prev) => prev.filter((rec) => rec.id !== id));
    if (currentRecordId === id) {
      setCurrentRecordId(null);
    }
  };

  const currentRecord = history.find((rec) => rec.id === currentRecordId);
  const rescuedCount = history.filter((rec) => rec.rescued).length;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopBar
        activeView={activeView}
        onSelectView={handleSelectView}
        onNewAnalysis={handleNewAnalysis}
        historyCount={history.length}
      />

      <main className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {sharedBannerName ? (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-950 rounded-xl px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Загружен настроенный паспорт бизнеса:</strong> «{sharedBannerName}» (средний чек{' '}
              {new Intl.NumberFormat('ru-RU').format(averageCheck)} ₽). Все ответы уже адаптированы под компанию.
            </span>
            <button
              type="button"
              onClick={() => {
                setSharedBannerName(null);
                if (window.location.hash.includes('bp=')) {
                  window.history.replaceState(null, '', window.location.pathname + window.location.search);
                }
              }}
              className="font-semibold text-emerald-800 hover:underline cursor-pointer"
            >
              Скрыть
            </button>
          </div>
        ) : null}

        <GoalNavigatorBar
          currentLabel={currentGoalLabel}
          onSelectGoal={handleGoalSelect}
        />

        <RevenueAnchorBar
          averageCheck={averageCheck}
          onAverageCheckChange={handleAverageCheckChange}
          analyzedCount={history.length}
          rescuedCount={rescuedCount}
          savedMarginRub={savedMarginRub}
        />

        {activeView === 'workspace' ? (
          <div className="space-y-5">
            {history.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 shadow-2xs flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-slate-700">
                  <span className="font-bold text-slate-900">Старт за 60 секунд:</span>
                  <span>
                    <strong className="text-blue-700">1.</strong>{' '}
                    <button
                      type="button"
                      onClick={() => setIsBusinessModalOpen(true)}
                      className="underline decoration-blue-300 hover:text-blue-700 font-semibold cursor-pointer"
                    >
                      Настройте паспорт (или выберите пресет)
                    </button>
                  </span>
                  <span>
                    <strong className="text-blue-700">2.</strong> Вставьте переписку, фото или голос
                  </span>
                  <span>
                    <strong className="text-blue-700">3.</strong> Отправьте лучший ответ в TG / WA
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleRunDemoNow}
                  className="px-3 py-1.5 font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Показать на примере →
                </button>
              </div>
            ) : null}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5">
              <ChatInputPanel
                segment={segment}
                onSegmentChange={handleSegmentChange}
                channel={channel}
                onChannelChange={setChannel}
                crm={crm}
                onCrmChange={setCrm}
                silenceBucket={silenceBucket}
                onSilenceBucketChange={setSilenceBucket}
                chatText={chatText}
                onChatTextChange={setChatText}
                companyAdvantage={companyAdvantage}
                onCompanyAdvantageChange={handleCompanyAdvantageChange}
                businessProfile={businessProfile}
                onOpenBusinessProfile={() => setIsBusinessModalOpen(true)}
                matchedClientMemory={matchedClientMemory}
                onInsertDemoChat={handleInsertDemoChat}
                onAnalyze={handleAnalyze}
                isLoading={isLoading}
                clientReconTarget={clientReconTarget}
                onClientReconTargetChange={setClientReconTarget}
                onRunClientRecon={(q) => void handleRunClientRecon(q)}
                isReconLoading={isReconLoading}
                reconError={reconError}
                hasClientRecon={Boolean(clientRecon)}
              />
            </div>

            <div className="lg:col-span-7">
              <AnalysisOutputPanel
                result={result}
                isLoading={isLoading}
                error={error}
                isRescued={currentRecord?.rescued ?? false}
                winningScenario={currentRecord?.winningScenario ?? null}
                averageCheck={averageCheck}
                chatText={chatText}
                segment={segment}
                channel={channel}
                companyAdvantage={companyAdvantage}
                learnedContext={learnedContext}
                businessProfile={businessProfile}
                conversionLeader={conversionLeader}
                clientRecon={clientRecon}
                isReconLoading={isReconLoading}
                reconError={reconError}
                onClearClientRecon={() => setClientRecon(null)}
                onReanalyzeWithRecon={
                  chatText.trim().length >= 15 ? () => void runAnalysis() : undefined
                }
                onToggleRescued={() => {
                  if (currentRecordId) handleToggleRescued(currentRecordId);
                }}
                onSelectWinningScenario={(winner) => {
                  if (currentRecordId) handleSelectWinningScenario(currentRecordId, winner);
                }}
                onRetry={handleAnalyze}
                onInsertDemoChat={handleInsertDemoChat}
                onRunDemoNow={handleRunDemoNow}
                onSendToMarginDefender={handleSendToMarginDefender}
                onPracticeInSimulator={handlePracticeInSimulator}
                onUpdateScenarioMessage={handleUpdateScenarioMessage}
              />
            </div>
            </div>
          </div>
        ) : null}

        {activeView === 'antislip' ? (
          <AntiSlipView
            segment={segment}
            onSegmentChange={handleSegmentChange}
            channel={channel}
            onChannelChange={setChannel}
            companyAdvantage={companyAdvantage}
            learnedContext={learnedContext}
            businessProfile={businessProfile}
            onOpenBusinessProfile={() => setIsBusinessModalOpen(true)}
            initialMode={antiSlipBridge?.mode}
            initialMarginObjection={antiSlipBridge?.objection}
            initialDealAmount={antiSlipBridge?.dealAmount}
            onRecordSavedMargin={(amountRub) => setSavedMarginRub((prev) => prev + amountRub)}
          />
        ) : null}

        {activeView === 'crm' ? (
          <BatchCrmView
            segment={segment}
            onSegmentChange={handleSegmentChange}
            crm={crm}
            onCrmChange={setCrm}
            averageCheck={averageCheck}
            companyAdvantage={companyAdvantage}
            learnedContext={learnedContext}
            businessProfile={businessProfile}
            onOpenGuide={() => {
              setGuideInitialSection('setup');
              setActiveView('guide');
            }}
          />
        ) : null}

        {activeView === 'simulator' ? (
          <SimulatorView
            segment={segment}
            channel={channel}
            crm={crm}
            learnedItems={learnedItems}
            learnedContext={learnedContext}
            businessProfile={businessProfile}
            onOpenBusinessProfile={() => setIsBusinessModalOpen(true)}
            onAddLearnedItem={addOrUpdateLearnedItem}
            onRemoveLearnedItem={removeLearnedItem}
            onClearLearnedItems={() => setLearnedItems([])}
            focusScenarioId={simulatorFocusId}
          />
        ) : null}

        {activeView === 'history' ? (
          <HistoryView
            records={history}
            averageCheck={averageCheck}
            segment={segment}
            businessProfile={businessProfile}
            initialSubTab={historyInitialSubTab}
            onLoadRecord={handleLoadRecord}
            onToggleRescued={handleToggleRescued}
            onSelectWinningScenario={handleSelectWinningScenario}
            onDeleteRecord={handleDeleteRecord}
            onGoToWorkspace={() => setActiveView('workspace')}
          />
        ) : null}

        {activeView === 'guide' ? (
          <IntegrationGuideView
            onOpenBatchCrm={() => setActiveView('crm')}
            onOpenAntiSlip={() => setActiveView('antislip')}
            onSelectView={handleSelectView}
            onOpenBusinessProfile={() => setIsBusinessModalOpen(true)}
            initialSection={guideInitialSection}
          />
        ) : null}
      </main>

      <BusinessProfileModal
        key={isBusinessModalOpen ? 'open' : 'closed'}
        isOpen={isBusinessModalOpen}
        profile={businessProfile}
        averageCheck={averageCheck}
        onSave={setBusinessProfile}
        onClose={() => setIsBusinessModalOpen(false)}
      />
    </div>
  );
}
