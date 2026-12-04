import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent } from 'react';
import {
  AlertTriangle,
  Briefcase,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  Globe,
  History,
  Loader2,
  Mic,
  Paperclip,
  Sparkles,
  Square,
} from 'lucide-react';
import { countFilledBusinessBlocks } from '../data/businessPresets';
import { detectStopPhrases } from '../data/presets';
import { postApi } from '../utils/api';
import type {
  BusinessProfile,
  ClientMemoryEntry,
  CrmSystem,
  ExtractChatResponse,
  MessengerChannel,
  SalesSegment,
  SilenceBucket,
} from '../types/reanimator';

interface ChatInputPanelProps {
  segment: SalesSegment;
  onSegmentChange: (segment: SalesSegment) => void;
  channel: MessengerChannel;
  onChannelChange: (channel: MessengerChannel) => void;
  crm: CrmSystem;
  onCrmChange: (crm: CrmSystem) => void;
  silenceBucket: SilenceBucket;
  onSilenceBucketChange: (bucket: SilenceBucket) => void;
  chatText: string;
  onChatTextChange: (value: string) => void;
  companyAdvantage: string;
  onCompanyAdvantageChange: (value: string) => void;
  businessProfile: BusinessProfile;
  onOpenBusinessProfile: () => void;
  matchedClientMemory?: ClientMemoryEntry | null;
  onInsertDemoChat: () => void;
  onAnalyze: () => void;
  isLoading: boolean;
  clientReconTarget: string;
  onClientReconTargetChange: (value: string) => void;
  onRunClientRecon: (overrideQuery?: string) => void;
  isReconLoading: boolean;
  reconError: string | null;
  hasClientRecon: boolean;
}

const SILENCE_BUCKETS: SilenceBucket[] = ['1-2 дня', '3-7 дней', 'Более недели'];

const CHANNELS: Array<{ id: MessengerChannel; label: string }> = [
  { id: 'wazzup', label: 'Wazzup' },
  { id: 'telegram', label: 'Telegram' },
  { id: 'max', label: 'MAX' },
];

const CRMS: Array<{ id: CrmSystem; label: string }> = [
  { id: 'amocrm', label: 'amoCRM' },
  { id: 'bitrix24', label: 'Битрикс24' },
];

export function ChatInputPanel({
  segment,
  onSegmentChange,
  channel,
  onChannelChange,
  crm,
  onCrmChange,
  silenceBucket,
  onSilenceBucketChange,
  chatText,
  onChatTextChange,
  companyAdvantage,
  onCompanyAdvantageChange,
  businessProfile,
  onOpenBusinessProfile,
  matchedClientMemory,
  onInsertDemoChat,
  onAnalyze,
  isLoading,
  clientReconTarget,
  onClientReconTargetChange,
  onRunClientRecon,
  isReconLoading,
  reconError,
  hasClientRecon,
}: ChatInputPanelProps) {
  const mediaFileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  const [isExtractingImage, setIsExtractingImage] = useState(false);
  const [isTranscribingAudio, setIsTranscribingAudio] = useState(false);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [competitorKpInsight, setCompetitorKpInsight] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showAdvantage, setShowAdvantage] = useState(() => companyAdvantage.trim().length > 0);

  const filledBusinessBlocks = countFilledBusinessBlocks(businessProfile);
  const detectedStopPhrases = detectStopPhrases(chatText);
  const isMediaBusy = isExtractingImage || isTranscribingAudio;
  const canSubmit = chatText.trim().length >= 15 && !isLoading && !isMediaBusy && !isRecordingVoice;

  const lowerChat = chatText.toLowerCase();
  const looksLikeB2b =
    chatText.trim().length >= 25 &&
    segment === 'b2c' &&
    /(?:\b(?:ооо|ип|зао|гк|кп|ндс|счет|сч[её]т|договор|смет|снабж|финдир|директор|цех|ангар|опт|отгрузк)\b|\d+\s*млн|[1-9]\d{2}\s*000)/i.test(
      lowerChat
    );

  const detectedReconCandidate = (() => {
    if (chatText.trim().length < 8) return null;
    const urlMatch = chatText.match(
      /(https?:\/\/[^\s,)]+|(?:[a-zA-Z0-9-]+\.)+(?:ru|рф|com|io|pro|studio|online|group|tech|shop))/i
    );
    if (urlMatch?.[1]) return urlMatch[1];
    const orgMatch = chatText.match(/((?:ООО|ГК|ИП|ЗАО)\s*[«"]?[А-ЯЁA-Z][А-ЯЁа-яёA-Za-z0-9\s-]{2,26}[»"]?)/);
    return orgMatch?.[1]?.trim() ?? null;
  })();

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
        mediaRecorderRef.current.stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const readBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result ?? '');
        resolve(res.split(',')[1] ?? '');
      };
      reader.onerror = () => reject(new Error('Не удалось прочитать файл.'));
      reader.readAsDataURL(file);
    });

  const processImageFile = async (file: File) => {
    const allowed = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setMediaError('Поддерживаются изображения PNG, JPG или WEBP.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setMediaError('Изображение слишком большое (максимум 8 МБ).');
      return;
    }

    setIsExtractingImage(true);
    setMediaError(null);
    setCompetitorKpInsight(null);

    try {
      const base64 = await readBase64(file);
      const data = await postApi<ExtractChatResponse>('/api/extract-chat', {
        imageBase64: base64,
        mimeType: file.type,
      });
      if (!data.chatText) {
        throw new Error('Не удалось распознать переписку или КП со скриншота.');
      }

      if (data.docType === 'competitor_kp' && data.competitorInsights) {
        setCompetitorKpInsight(data.competitorInsights);
      }
      onChatTextChange(data.chatText);
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Ошибка распознавания скриншота.');
    } finally {
      setIsExtractingImage(false);
    }
  };

  const processAudioFile = async (file: File) => {
    const allowed = [
      'audio/ogg',
      'audio/mpeg',
      'audio/mp3',
      'audio/wav',
      'audio/webm',
      'audio/mp4',
      'audio/x-m4a',
      'audio/aac',
    ];
    const rawMime = (file.type || '').split(';')[0].trim().toLowerCase();
    const mappedMime =
      rawMime === 'application/ogg'
        ? 'audio/ogg'
        : rawMime === 'audio/x-wav'
          ? 'audio/wav'
          : rawMime;

    const mime =
      mappedMime ||
      (file.name.endsWith('.ogg') || file.name.endsWith('.opus')
        ? 'audio/ogg'
        : file.name.endsWith('.mp3')
          ? 'audio/mp3'
          : file.name.endsWith('.m4a')
            ? 'audio/x-m4a'
            : 'audio/wav');

    if (!allowed.includes(mime)) {
      setMediaError('Поддерживаются голосовые файлы OGG, MP3, WAV, M4A или WEBM.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setMediaError('Аудиофайл слишком большой (максимум 10 МБ).');
      return;
    }

    setIsTranscribingAudio(true);
    setMediaError(null);

    try {
      const base64 = await readBase64(file);
      const data = await postApi<{ transcript?: string }>('/api/transcribe-audio', {
        audioBase64: base64,
        mimeType: mime,
      });
      if (!data.transcript) {
        throw new Error('Не удалось расшифровать голосовое сообщение.');
      }

      const prefix = chatText.trim() ? `${chatText.trim()}\n` : '';
      onChatTextChange(`${prefix}Клиент (голосовое): ${data.transcript}`);
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Ошибка расшифровки аудио.');
    } finally {
      setIsTranscribingAudio(false);
    }
  };

  const toggleVoiceRecording = async () => {
    if (isRecordingVoice) {
      if (recordTimerRef.current) {
        window.clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      setIsRecordingVoice(false);
      mediaRecorderRef.current?.stop();
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMediaError('Запись с микрофона не поддерживается браузером — загрузите аудиофайл.');
      return;
    }

    setMediaError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blobType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: blobType });
        if (blob.size > 500) {
          const ext = blobType.includes('mp4') ? 'm4a' : 'webm';
          const file = new File([blob], `voice_note.${ext}`, { type: blobType });
          void processAudioFile(file);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordingSec(0);
      setIsRecordingVoice(true);
      recordTimerRef.current = window.setInterval(() => {
        setRecordingSec((s) => s + 1);
      }, 1000);
    } catch {
      setMediaError('Нет доступа к микрофону. Разрешите запись или загрузите файл OGG/MP3.');
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          void processImageFile(file);
          return;
        }
      }
    }
  };

  const processTextFile = async (file: File) => {
    if (file.size > 2 * 1024 * 1024) {
      setMediaError('Текстовый файл слишком большой (максимум 2 МБ).');
      return;
    }
    setMediaError(null);
    try {
      const content = (await file.text()).trim();
      if (content.length < 10) {
        setMediaError('Файл пустой или содержит слишком мало текста.');
        return;
      }
      onChatTextChange(content.slice(0, 18000));
    } catch {
      setMediaError('Не удалось прочитать текстовый файл.');
    }
  };

  const dispatchAnyFile = (file: File) => {
    if (file.type.startsWith('image/')) {
      void processImageFile(file);
    } else if (
      file.type.startsWith('audio/') ||
      /\.(ogg|opus|mp3|wav|m4a|aac|webm)$/i.test(file.name)
    ) {
      void processAudioFile(file);
    } else if (
      file.type.startsWith('text/') ||
      /\.(txt|md|csv)$/i.test(file.name)
    ) {
      void processTextFile(file);
    } else {
      setMediaError('Поддерживаются скриншоты (PNG/JPG), голосовые (OGG/MP3/WAV) и текстовые файлы (.txt/.csv).');
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    dispatchAnyFile(file);
  };

  return (
    <section
      aria-label="Ввод данных переписки"
      className="bg-white border border-slate-200 rounded-xl shadow-2xs p-5 sm:p-6 space-y-5"
    >
      <div>
        <span className="block text-xs font-semibold text-slate-600 mb-2">
          1. Сегмент продаж
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-1 bg-slate-100 rounded-full">
          <button
            type="button"
            onClick={() => onSegmentChange('b2c')}
            className={`px-4 py-2 text-xs font-semibold rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
              segment === 'b2c'
                ? 'bg-blue-700 text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            B2C: Быстрые продажи / Услуги
          </button>
          <button
            type="button"
            onClick={() => onSegmentChange('b2b')}
            className={`px-4 py-2 text-xs font-semibold rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
              segment === 'b2b'
                ? 'bg-blue-700 text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            B2B: Сложные сделки / Чек от 100к
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="sm:col-span-7">
          <span className="block text-xs font-semibold text-slate-600 mb-1.5">
            Мессенджер
          </span>
          <div className="grid grid-cols-3 p-1 bg-slate-100 rounded-lg">
            {CHANNELS.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => onChannelChange(ch.id)}
                className={`py-1.5 px-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  channel === ch.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {ch.label}
              </button>
            ))}
          </div>
        </div>

        <div className="sm:col-span-5">
          <span className="block text-xs font-semibold text-slate-600 mb-1.5">CRM</span>
          <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg">
            {CRMS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onCrmChange(c.id)}
                className={`py-1.5 px-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  crm === c.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <label
            htmlFor="chat-transcript-textarea"
            className="text-xs font-semibold text-slate-600"
          >
            2. Переписка, скриншот или голосовое
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={mediaFileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,audio/*,.ogg,.opus,.mp3,.wav,.m4a,.txt,.md,.csv,text/plain"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) dispatchAnyFile(file);
                e.target.value = '';
              }}
            />

            <button
              type="button"
              disabled={isMediaBusy || isRecordingVoice}
              onClick={() => mediaFileInputRef.current?.click()}
              title="Загрузить скриншот чата/КП конкурента, голосовое или .txt файл"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {isExtractingImage ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Скан...
                </>
              ) : isTranscribingAudio ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Расшифровка...
                </>
              ) : (
                <>
                  <Paperclip className="w-3.5 h-3.5 text-blue-700" />
                  Фото / Аудио / Файл
                </>
              )}
            </button>

            <button
              type="button"
              disabled={isMediaBusy}
              onClick={() => void toggleVoiceRecording()}
              className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                isRecordingVoice
                  ? 'bg-red-600 text-white'
                  : 'text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200'
              }`}
            >
              {isRecordingVoice ? (
                <>
                  <Square className="w-3 h-3 fill-current" />
                  Стоп 0:{String(recordingSec).padStart(2, '0')}
                </>
              ) : (
                <>
                  <Mic className="w-3.5 h-3.5 text-emerald-700" />
                  Надиктовать
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onInsertDemoChat}
              className="text-xs font-semibold text-blue-700 hover:text-blue-800 hover:underline transition-colors whitespace-nowrap shrink-0 cursor-pointer ml-1"
            >
              Пример
            </button>
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`relative rounded-xl transition-colors ${
            isDragging ? 'ring-2 ring-blue-700 bg-blue-50/40' : ''
          }`}
        >
          <textarea
            id="chat-transcript-textarea"
            value={chatText}
            onChange={(e) => onChatTextChange(e.target.value)}
            onPaste={handlePaste}
            placeholder={
              segment === 'b2b'
                ? 'Вставьте переписку, скриншот (Ctrl+V) или перетащите фото/голосовое сюда...'
                : 'Вставьте переписку, скриншот (Ctrl+V) или перетащите фото/голосовое сюда...'
            }
            className="w-full min-h-[205px] p-3.5 text-sm leading-relaxed text-slate-900 bg-slate-50/50 border border-slate-200 rounded-xl resize-y focus:outline-none focus:ring-2 focus:ring-blue-700 focus:border-blue-700 focus:bg-white transition-colors"
          />
        </div>

        {mediaError ? <p className="mt-2 text-xs text-red-700">{mediaError}</p> : null}

        {looksLikeB2b ? (
          <div className="mt-2.5 px-3 py-2 rounded-lg border border-blue-200 bg-blue-50/70 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-950">
            <span>Похоже на B2B-переписку (упомянута смета, КП или крупная сумма).</span>
            <button
              type="button"
              onClick={() => onSegmentChange('b2b')}
              className="font-bold text-blue-700 hover:underline cursor-pointer whitespace-nowrap"
            >
              Переключить на B2B →
            </button>
          </div>
        ) : null}

        {competitorKpInsight ? (
          <div className="mt-2.5 p-3 rounded-lg border border-blue-200 bg-blue-50/70 flex items-start gap-2.5">
            <FileSpreadsheet className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
            <div className="text-xs text-blue-950 leading-relaxed">
              <span className="font-bold block">Распознано КП конкурента:</span>
              {competitorKpInsight}
            </div>
          </div>
        ) : null}

        {matchedClientMemory ? (
          <div className="mt-2.5 p-3 rounded-lg border border-emerald-200 bg-emerald-50/70 flex items-start gap-2.5">
            <History className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <div className="text-xs text-emerald-950 leading-relaxed">
              <span className="font-bold">
                Память по клиенту «{matchedClientMemory.clientName}» (разборов:{' '}
                {matchedClientMemory.touchesCount}):
              </span>{' '}
              {matchedClientMemory.lastVerdict}
            </div>
          </div>
        ) : null}

        {detectedStopPhrases.length > 0 ? (
          <div className="mt-2.5 p-3 rounded-lg border border-amber-200 bg-amber-50/70 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <p className="text-xs text-amber-950 leading-relaxed">
              В переписке найдены стоп-слова ({detectedStopPhrases.map((r) => r.phrase).join(', ')}).
              Мы уберем их из новых вариантов ответа.
            </p>
          </div>
        ) : null}
      </div>

      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
            <Globe className="w-3.5 h-3.5 text-blue-700" />
            Разведка клиента в сети
          </span>
          {hasClientRecon ? (
            <span className="text-[11px] font-semibold text-emerald-700">
              Досье собрано · учтётся в ответах
            </span>
          ) : detectedReconCandidate && !clientReconTarget.trim() ? (
            <button
              type="button"
              onClick={() => onRunClientRecon(detectedReconCandidate)}
              className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
            >
              Найдено: {detectedReconCandidate} — пробить →
            </button>
          ) : (
            <span className="text-[11px] text-slate-400">необязательно</span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <input
            id="client-recon-input"
            type="text"
            value={clientReconTarget}
            onChange={(e) => onClientReconTargetChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && clientReconTarget.trim().length >= 2) {
                e.preventDefault();
                onRunClientRecon();
              }
            }}
            placeholder="Сайт или название компании: например, vkusvill.ru или СтройГрупп"
            className="flex-1 min-w-0 px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
          />
          <button
            type="button"
            disabled={isReconLoading || clientReconTarget.trim().length < 2}
            onClick={() => onRunClientRecon()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            {isReconLoading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Ищу...
              </>
            ) : (
              'Пробить'
            )}
          </button>
        </div>

        {reconError ? <p className="text-xs text-red-700">{reconError}</p> : null}
      </div>

      <div>
        <span className="block text-xs font-semibold text-slate-600 mb-2">
          3. Сколько дней молчит клиент
        </span>
        <div className="grid grid-cols-3 gap-2">
          {SILENCE_BUCKETS.map((bucket) => (
            <button
              key={bucket}
              type="button"
              onClick={() => onSilenceBucketChange(bucket)}
              className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                silenceBucket === bucket
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {bucket}
            </button>
          ))}
        </div>
      </div>

      <div className="border-t border-slate-100 pt-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <Briefcase className="w-4 h-4 text-blue-700 shrink-0" />
            <div className="text-xs">
              <div className="font-semibold text-slate-900 truncate">
                {businessProfile.companyName.trim() || 'Паспорт вашего бизнеса'}
              </div>
              <div className="text-slate-500">
                {filledBusinessBlocks > 0
                  ? `Настроен: ${filledBusinessBlocks} из 5 блоков (маржа, конкуренты, кейсы)`
                  : 'Задайте маржу, кейсы и отстройку от конкурентов за 2 мин'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenBusinessProfile}
            className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-white hover:bg-blue-50 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {filledBusinessBlocks > 0 ? 'Изменить' : 'Обучить под бизнес'}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowAdvantage((v) => !v)}
          className="w-full flex items-center justify-between text-xs font-semibold text-slate-600 hover:text-slate-900 py-1 cursor-pointer"
        >
          <span>
            Разовый козырь для Варианта 1
            {companyAdvantage.trim() ? ' (настроен)' : ' (необязательно)'}
          </span>
          {showAdvantage ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </button>

        {showAdvantage ? (
          <div>
            <input
              type="text"
              maxLength={240}
              value={companyAdvantage}
              onChange={(e) => onCompanyAdvantageChange(e.target.value)}
              placeholder="Например: бесплатный тест-аудит, рассрочка 0% или кейс +34% к заявкам"
              className="w-full px-3 py-2 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700 focus:bg-white"
            />
          </div>
        ) : null}
      </div>

      <button
        type="button"
        disabled={!canSubmit}
        onClick={onAnalyze}
        className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-6 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 rounded-xl shadow-2xs transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
      >
        <Sparkles className="w-4 h-4" />
        {isLoading ? 'Анализирую переписку...' : 'Вернуть клиента в диалог'}
      </button>
    </section>
  );
}
