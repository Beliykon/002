export type SalesSegment = 'b2c' | 'b2b';
export type SilenceBucket = '1-2 дня' | '3-7 дней' | 'Более недели';
export type ChanceLevel = 'Высокий' | 'Средний' | 'Низкий';
export type MessengerChannel = 'wazzup' | 'telegram' | 'max';
export type CrmSystem = 'amocrm' | 'bitrix24';
export type ObjectionType = 'expensive' | 'think' | 'not_relevant' | 'competitor';
export type ScenarioId = 'expert_value' | 'tension_release' | 'eco_close';

export interface ReanimationScenario {
  id: ScenarioId;
  variantNumber: 1 | 2 | 3;
  title: string;
  subtitle: string;
  message: string;
}

export interface DiagnosisResult {
  verdict: string;
  chanceLevel: ChanceLevel;
  chanceNote: string;
}

export interface AnalysisResult {
  diagnosis: DiagnosisResult;
  scenarios: ReanimationScenario[];
  followUpMessage: string;
  ropTip: string;
}

export interface AnalyzeRequest {
  chatText: string;
  segment: SalesSegment;
  silenceBucket: SilenceBucket;
  channel: MessengerChannel;
  crm: CrmSystem;
  companyAdvantage?: string;
}

export interface ExtractChatRequest {
  imageBase64: string;
  mimeType: string;
}

export interface TranscribeAudioRequest {
  audioBase64: string;
  mimeType: string;
}

export interface ObjectionReplyRequest {
  chatText: string;
  segment: SalesSegment;
  channel: MessengerChannel;
  objection: ObjectionType;
  companyAdvantage?: string;
}

export interface DraftCheckRequest {
  draftText: string;
  segment: SalesSegment;
  channel: MessengerChannel;
  contextText?: string;
}

export interface DraftCheckResult {
  riskLevel: 'Высокий' | 'Средний' | 'Низкий';
  verdict: string;
  issues: string[];
  rewrittenMessage: string;
}

export interface CrmLeadRow {
  id: string;
  name: string;
  channel: string;
  crmStage: string;
  daysSilent: number;
  lastMessage: string;
  generatedReply?: string;
}

export interface BatchReanimateRequest {
  segment: SalesSegment;
  crm: CrmSystem;
  companyAdvantage?: string;
  leads: Array<{
    id: string;
    name: string;
    channel: string;
    crmStage: string;
    daysSilent: number;
    lastMessage: string;
  }>;
}

export interface SimulatorMessage {
  role: 'client' | 'manager';
  text: string;
}

export interface SimulatorTurnRequest {
  scenarioId: string;
  segment: SalesSegment;
  channel: MessengerChannel;
  crm: CrmSystem;
  history: SimulatorMessage[];
  managerMessage: string;
}

export interface SimulatorTurnResponse {
  clientReply: string | null;
  status: 'active' | 'warm' | 'ghosted';
  ropFeedback: string;
  scoreDelta: number;
}

export interface TeamSummaryRequest {
  records: Array<{
    segment: SalesSegment;
    silenceBucket: SilenceBucket;
    verdict: string;
    chanceLevel: ChanceLevel;
    ropTip: string;
  }>;
}

export interface TeamSummaryResult {
  mainPattern: string;
  weeklyFocus: string;
  scriptFix: string;
}

export interface SavedAnalysisRecord {
  id: string;
  createdAt: string;
  segment: SalesSegment;
  channel: MessengerChannel;
  crm: CrmSystem;
  silenceBucket: SilenceBucket;
  chatPreview: string;
  chatText: string;
  rescued: boolean;
  winningScenario?: ScenarioId | 'custom' | null;
  result: AnalysisResult;
}
