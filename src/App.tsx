/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { AnalysisOutputPanel } from './components/AnalysisOutputPanel';
import { AntiSlipView } from './components/AntiSlipView';
import { BatchCrmView } from './components/BatchCrmView';
import { ChatInputPanel } from './components/ChatInputPanel';
import { HistoryView } from './components/HistoryView';
import { RevenueAnchorBar } from './components/RevenueAnchorBar';
import { SimulatorView } from './components/SimulatorView';
import { TopBar, type AppView } from './components/TopBar';
import { DEMO_CHATS } from './data/presets';
import type {
  AnalysisResult,
  AnalyzeRequest,
  CrmSystem,
  MessengerChannel,
  SalesSegment,
  SavedAnalysisRecord,
  ScenarioId,
  SilenceBucket,
} from './types/reanimator';

const HISTORY_STORAGE_KEY = 'reanimator_history_2027_v2';
const CHECK_STORAGE_KEY = 'reanimator_avg_check_v1';
const ADVANTAGE_STORAGE_KEY = 'reanimator_company_advantage_v1';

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

  const [history, setHistory] = useState<SavedAnalysisRecord[]>(loadSavedHistory);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history));
    } catch {
      // Ignore storage quota errors
    }
  }, [history]);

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
    setActiveView('workspace');
  };

  const handleInsertDemoChat = () => {
    const demo = DEMO_CHATS[segment];
    setChatText(demo.chatText);
    setChannel(demo.channel);
    setCrm(demo.crm);
    setSilenceBucket(demo.silenceBucket);
    setError(null);
  };

  const handleAnalyze = async () => {
    if (chatText.trim().length < 15 || isLoading) return;

    setIsLoading(true);
    setError(null);

    try {
      const payload: AnalyzeRequest = {
        chatText: chatText.trim(),
        segment,
        silenceBucket,
        channel,
        crm,
        companyAdvantage: companyAdvantage.trim() || undefined,
      };

      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = (await response.json()) as AnalysisResult & { error?: string };

      if (!response.ok) {
        throw new Error(data.error ?? 'Сервер вернул ошибку при анализе переписки.');
      }

      setResult(data);

      const newId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : String(Date.now());
      const firstLine =
        chatText
          .trim()
          .split('\n')
          .find((l) => l.trim().length > 0) ?? chatText.trim();

      const record: SavedAnalysisRecord = {
        id: newId,
        createdAt: new Date().toISOString(),
        segment,
        channel,
        crm,
        silenceBucket,
        chatPreview: firstLine.slice(0, 120),
        chatText: chatText.trim(),
        rescued: false,
        winningScenario: null,
        result: data,
      };

      setCurrentRecordId(newId);
      setHistory((prev) => [record, ...prev].slice(0, 50));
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

  const handleToggleRescued = (id: string) => {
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
        onSelectView={setActiveView}
        onNewAnalysis={handleNewAnalysis}
        historyCount={history.length}
      />

      <main className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <RevenueAnchorBar
          averageCheck={averageCheck}
          onAverageCheckChange={handleAverageCheckChange}
          analyzedCount={history.length}
          rescuedCount={rescuedCount}
        />

        {activeView === 'workspace' ? (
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
                onInsertDemoChat={handleInsertDemoChat}
                onAnalyze={handleAnalyze}
                isLoading={isLoading}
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
                onToggleRescued={() => {
                  if (currentRecordId) handleToggleRescued(currentRecordId);
                }}
                onSelectWinningScenario={(winner) => {
                  if (currentRecordId) handleSelectWinningScenario(currentRecordId, winner);
                }}
                onRetry={handleAnalyze}
                onInsertDemoChat={handleInsertDemoChat}
                onUpdateScenarioMessage={handleUpdateScenarioMessage}
              />
            </div>
          </div>
        ) : null}

        {activeView === 'antislip' ? (
          <AntiSlipView
            segment={segment}
            onSegmentChange={handleSegmentChange}
            channel={channel}
            onChannelChange={setChannel}
          />
        ) : null}

        {activeView === 'crm' ? (
          <BatchCrmView
            segment={segment}
            onSegmentChange={handleSegmentChange}
            crm={crm}
            onCrmChange={setCrm}
            companyAdvantage={companyAdvantage}
          />
        ) : null}

        {activeView === 'simulator' ? (
          <SimulatorView segment={segment} channel={channel} crm={crm} />
        ) : null}

        {activeView === 'history' ? (
          <HistoryView
            records={history}
            onLoadRecord={handleLoadRecord}
            onToggleRescued={handleToggleRescued}
            onSelectWinningScenario={handleSelectWinningScenario}
            onDeleteRecord={handleDeleteRecord}
            onGoToWorkspace={() => setActiveView('workspace')}
          />
        ) : null}
      </main>
    </div>
  );
}
