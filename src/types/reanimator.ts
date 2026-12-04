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

export interface BusinessProfile {
  companyName: string;
  niche: string;
  maxDiscountPercent: number;
  barterBonuses: string;
  competitorAdvantages: string;
  casesWithNumbers: string;
  nicheTermsAndBans: string;
}

export interface ClientProfile {
  lprRole: string;
  psychotype: string;
  decisionTrigger: string;
}

export interface ChannelSwitchPlan {
  bestTimeWindow: string;
  altChannel: string;
  fallbackMessage: string;
}

export interface ClientMemoryEntry {
  clientKey: string;
  clientName: string;
  touchesCount: number;
  lastVerdict: string;
  lastChannel: MessengerChannel;
  lastUpdatedAt: string;
  notes: string[];
}

export interface DiagnosisResult {
  verdict: string;
  chanceLevel: ChanceLevel;
  chanceNote: string;
  recommendedScenarioId?: ScenarioId;
  recommendedReason?: string;
  managerMistakeQuote?: string;
  extractedDealBudgetRub?: number;
}

export interface AnalysisResult {
  diagnosis: DiagnosisResult;
  clientProfile?: ClientProfile;
  channelSwitchPlan?: ChannelSwitchPlan;
  scenarios: ReanimationScenario[];
  followUpMessage: string;
  ropTip: string;
}

export interface ClientReconSource {
  title: string;
  url: string;
}

export interface ClientReconResult {
  targetQuery: string;
  companyName: string;
  companySummary: string;
  offeringsAndFocus: string[];
  painPointsOrGaps: string[];
  personalizationHooks: string[];
  readyIcebreaker: string;
  sources: ClientReconSource[];
  isLiveSearch: boolean;
}

export interface ClientReconRequest {
  companyOrUrl: string;
  chatText?: string;
  segment: SalesSegment;
  channel: MessengerChannel;
  businessProfile?: BusinessProfile;
}

export interface AnalyzeRequest {
  chatText: string;
  segment: SalesSegment;
  silenceBucket: SilenceBucket;
  channel: MessengerChannel;
  crm: CrmSystem;
  companyAdvantage?: string;
  learnedContext?: LearnedKnowledgeSummary;
  businessProfile?: BusinessProfile;
  clientMemorySummary?: string;
  clientRecon?: ClientReconResult;
}

export interface ExtractChatRequest {
  imageBase64: string;
  mimeType: string;
}

export interface ExtractChatResponse {
  chatText: string;
  docType?: 'chat' | 'competitor_kp';
  competitorInsights?: string;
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
  learnedContext?: LearnedKnowledgeSummary;
  businessProfile?: BusinessProfile;
}

export interface DraftCheckRequest {
  draftText: string;
  segment: SalesSegment;
  channel: MessengerChannel;
  contextText?: string;
  learnedContext?: LearnedKnowledgeSummary;
  businessProfile?: BusinessProfile;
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
  dealId?: string;
  contactPhone?: string;
  chatId?: string;
  sentStatus?: string;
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
  learnedContext?: LearnedKnowledgeSummary;
  businessProfile?: BusinessProfile;
}

export interface MarginDefendRequest {
  dealAmount: number;
  marginPercent: number;
  requestedDiscountPercent: number;
  clientObjection: string;
  segment: SalesSegment;
  channel: MessengerChannel;
  companyAdvantage?: string;
  learnedContext?: LearnedKnowledgeSummary;
  businessProfile?: BusinessProfile;
}

export interface MarginDefendOption {
  id: 'risks' | 'value_swap' | 'scope_trim';
  title: string;
  subtitle: string;
  message: string;
}

export interface MarginDefendResponse {
  discountLossRub: number;
  baseProfitRub: number;
  profitBurnPercent: number;
  extraDealsNeeded: number;
  ropSummary: string;
  options: MarginDefendOption[];
}

export interface CascadeRequest {
  chatOrContext: string;
  segment: SalesSegment;
  primaryChannel: MessengerChannel;
  companyAdvantage?: string;
  learnedContext?: LearnedKnowledgeSummary;
  businessProfile?: BusinessProfile;
}

export interface CascadeStep {
  dayLabel: string;
  channelLabel: string;
  goal: string;
  message: string;
}

export interface CascadeResponse {
  antiSpamStatus: 'Безопасно' | 'Нужна правка';
  antiSpamNotes: string[];
  channelBridgeTip: string;
  steps: CascadeStep[];
}

export interface CrmRadarRequest {
  crm: CrmSystem;
  minSilentDays: number;
  bitrixWebhookUrl?: string;
  amoSubdomain?: string;
  amoAccessToken?: string;
}

export interface CrmRadarResponse {
  leads: CrmLeadRow[];
  sourceLabel: string;
}

export interface CrmSendRequest {
  provider: 'wazzup' | 'bitrix24_note' | 'amocrm_note';
  text: string;
  dealId?: string;
  contactPhone?: string;
  wazzupApiKey?: string;
  wazzupChannelId?: string;
  wazzupChatType?: 'whatsapp' | 'telegram' | 'max';
  bitrixWebhookUrl?: string;
  amoSubdomain?: string;
  amoAccessToken?: string;
}

export interface CrmSendResponse {
  ok: boolean;
  statusText: string;
}

export interface SimulatorMessage {
  role: 'client' | 'manager';
  text: string;
}

export interface SimulatorScenarioConfig {
  id: string;
  label: string;
  methodology: string;
  profile: string;
  backstoryFacts: string;
  initialRopHint: string;
  initialHistory: SimulatorMessage[];
  firstGoodTurnReply: string;
  discoveryReply: string;
  empathyReply: string;
  noPressureReply: string;
  teamFearReply: string;
  warmReply: string;
  isLearned?: boolean;
  sourceKind?: LearnedMaterialKind;
}

export type LearnedMaterialKind = 'script' | 'dialogue';

export interface LearnedMaterialItem {
  id: string;
  kind: LearnedMaterialKind;
  title: string;
  createdAt: string;
  signature?: string;
  summary: string;
  keyFacts: string;
  objections: string[];
  winningPhrases: string[];
  antiPatterns: string[];
  scenario: SimulatorScenarioConfig;
}

export interface LearnedKnowledgeSummary {
  titles: string[];
  keyFacts: string[];
  winningPhrases: string[];
  objections: string[];
  antiPatterns: string[];
  winningPatternNote?: string;
}

export interface LearnMaterialRequest {
  text: string;
  kind: 'auto' | LearnedMaterialKind;
  segment: SalesSegment;
  channel: MessengerChannel;
  crm: CrmSystem;
}

export interface LearnMaterialResponse {
  item: LearnedMaterialItem;
}

export interface SimulatorTurnRequest {
  scenarioId: string;
  segment: SalesSegment;
  channel: MessengerChannel;
  crm: CrmSystem;
  history: SimulatorMessage[];
  managerMessage: string;
  currentScore?: number;
  customScenario?: SimulatorScenarioConfig;
  learnedContext?: LearnedKnowledgeSummary;
  businessProfile?: BusinessProfile;
}

export interface SimulatorTurnResponse {
  clientReply: string | null;
  clientThought?: string;
  tacticUsed?: string;
  matchedKnowledge?: string[];
  status: 'active' | 'warm' | 'ghosted';
  ropFeedback: string;
  scoreDelta: number;
  score?: number;
}

export interface ShortenRequest {
  text: string;
  segment: SalesSegment;
  channel: MessengerChannel;
}

export interface ShortenResponse {
  shortened: string;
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

export interface ManagerAuditRow {
  managerName: string;
  dialoguesCount: number;
  score: number;
  leakRub: number;
  mainMistake: string;
  nextShiftAction: string;
}

export interface ShiftAuditRequest {
  rawTranscripts: string;
  segment: SalesSegment;
  averageCheck: number;
  businessProfile?: BusinessProfile;
}

export interface ShiftAuditResult {
  shiftScore: number;
  totalDialogues: number;
  totalLeakRub: number;
  topMistake: string;
  ownerSummary: string;
  managers: ManagerAuditRow[];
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
  clientName?: string;
  rescued: boolean;
  winningScenario?: ScenarioId | 'custom' | null;
  result: AnalysisResult;
}
