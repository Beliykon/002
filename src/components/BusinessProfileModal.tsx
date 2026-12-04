import { useState } from 'react';
import { Briefcase, Check, RotateCcw, Share2, Sparkles, X } from 'lucide-react';
import {
  BUSINESS_PRESETS,
  countFilledBusinessBlocks,
  EMPTY_BUSINESS_PROFILE,
} from '../data/businessPresets';
import type { BusinessProfile } from '../types/reanimator';

interface BusinessProfileModalProps {
  isOpen: boolean;
  profile: BusinessProfile;
  averageCheck: number;
  onSave: (next: BusinessProfile) => void;
  onClose: () => void;
}

function encodeProfileShareHash(profile: BusinessProfile, averageCheck: number): string {
  const payload = JSON.stringify({ p: profile, c: averageCheck });
  const bytes = new TextEncoder().encode(payload);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `#bp=${base64}`;
}

export function BusinessProfileModal({
  isOpen,
  profile,
  averageCheck,
  onSave,
  onClose,
}: BusinessProfileModalProps) {
  const [draft, setDraft] = useState<BusinessProfile>(profile);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  if (!isOpen) return null;

  const handleCopyPartnerLink = async () => {
    onSave(draft);
    const hash = encodeProfileShareHash(draft, averageCheck);
    const url = `${window.location.origin}${window.location.pathname}${hash}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // Fallback: update location hash directly so user can copy from bar
      window.location.hash = hash;
    }
  };

  const filledCount = countFilledBusinessBlocks(draft);

  const handleApplyPreset = (presetProfile: BusinessProfile) => {
    setDraft(presetProfile);
    setSavedNotice(false);
  };

  const handleSubmit = () => {
    onSave(draft);
    setSavedNotice(true);
    setTimeout(() => {
      onClose();
    }, 350);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Паспорт бизнеса для обучения ИИ"
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full shadow-xl overflow-hidden my-auto">
        <div className="bg-[#0F172A] text-white px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center text-emerald-400 shrink-0">
              <Briefcase className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight">
                Паспорт бизнеса (обучение под вашу нишу)
              </h2>
              <p className="text-xs text-slate-300">
                Заполнено {filledCount} из 5 блоков — применяются в Реаниматоре, Анти-сливе и Тренажёре
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно"
            className="p-1.5 text-slate-400 hover:text-white rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-blue-700" />
              Быстрый пример для показа партнёру:
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {BUSINESS_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleApplyPreset(preset.profile)}
                  className="px-2.5 py-1 text-xs font-semibold text-blue-700 bg-white hover:bg-blue-50 border border-blue-200 rounded-md transition-colors cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setDraft(EMPTY_BUSINESS_PROFILE)}
                title="Очистить поля"
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                1. Название компании
              </label>
              <input
                type="text"
                value={draft.companyName}
                onChange={(e) => setDraft({ ...draft, companyName: e.target.value })}
                placeholder="Например: СтальПроф Инжиниринг"
                className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700 focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Сфера и главный продукт
              </label>
              <input
                type="text"
                value={draft.niche}
                onChange={(e) => setDraft({ ...draft, niche: e.target.value })}
                placeholder="Например: Ангары под ключ / Сеть клиник"
                className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700 focus:bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-4">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                2. Потолок скидки (%)
              </label>
              <input
                type="number"
                min={0}
                max={50}
                value={draft.maxDiscountPercent}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    maxDiscountPercent: Math.max(0, Math.min(50, Number(e.target.value) || 0)),
                  })
                }
                className="w-full px-3 py-2 text-sm font-mono font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700 focus:bg-white tabular-nums"
              />
            </div>
            <div className="sm:col-span-8">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Чем заменяем скидку (бартерные бонусы)
              </label>
              <input
                type="text"
                value={draft.barterBonuses}
                onChange={(e) => setDraft({ ...draft, barterBonuses: e.target.value })}
                placeholder="Например: бесплатный замер, фиксация цены, рассрочка 0%, шеф-монтаж"
                className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700 focus:bg-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              3. Отстройка от конкурентов (почему у них дешевле, а у вас надёжнее)
            </label>
            <textarea
              rows={2}
              value={draft.competitorAdvantages}
              onChange={(e) => setDraft({ ...draft, competitorAdvantages: e.target.value })}
              placeholder="Например: конкуренты удешевляют за счёт тонкой стали и выносят доставку за смету; у нас ГОСТ и фиксированная цена."
              className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg resize-y focus:outline-none focus:ring-2 focus:ring-blue-700 focus:bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              4. Живые кейсы с цифрами и сроками
            </label>
            <textarea
              rows={2}
              value={draft.casesWithNumbers}
              onChange={(e) => setDraft({ ...draft, casesWithNumbers: e.target.value })}
              placeholder="Например: за 28 дней сдали объект в Подольске, клиент сэкономил 420 000 ₽ на простое."
              className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg resize-y focus:outline-none focus:ring-2 focus:ring-blue-700 focus:bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              5. Отраслевой словарь и внутренние запреты менеджерам
            </label>
            <textarea
              rows={2}
              value={draft.nicheTermsAndBans}
              onChange={(e) => setDraft({ ...draft, nicheTermsAndBans: e.target.value })}
              placeholder="Например: упоминать НДС 20%, ЭДО, ГОСТ; запрещено обещать скидку с порога."
              className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg resize-y focus:outline-none focus:ring-2 focus:ring-blue-700 focus:bg-white"
            />
          </div>
        </div>

        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => void handleCopyPartnerLink()}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
              copiedLink
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            {copiedLink ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700" />
                Ссылка с паспортом скопирована!
              </>
            ) : (
              <>
                <Share2 className="w-3.5 h-3.5 text-blue-700" />
                Ссылка для партнёра (с этим паспортом)
              </>
            )}
          </button>

          <div className="flex items-center gap-3 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-sm font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors cursor-pointer"
            >
              <Check className="w-4 h-4" />
              {savedNotice ? 'Сохранено!' : 'Применить для всех модулей'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
