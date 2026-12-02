import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { STOP_PHRASES } from '../data/presets';

export function StopPhrasesView() {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text.replace(/^«|»$/g, ''));
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="space-y-6">
      <div className="max-w-2xl">
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
          Стоп-слова 2027 и честные замены
        </h1>
        <p className="text-sm text-slate-600 mt-1 leading-relaxed">
          Шаблонные фразы, которые мгновенно выдают скрипт и вызывают игнор, — и живые
          альтернативы с уважением к личному пространству клиента.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                <th className="py-3.5 px-5 w-1/4">Стоп-фраза</th>
                <th className="py-3.5 px-5 w-1/3">Почему не работает в 2027</th>
                <th className="py-3.5 px-5">Рабочая альтернатива</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {STOP_PHRASES.map((item) => (
                <tr key={item.id} className="align-top">
                  <td className="py-4 px-5 font-semibold text-red-800">{item.phrase}</td>
                  <td className="py-4 px-5 space-y-1.5">
                    <p className="text-slate-700 leading-relaxed">{item.whyItFails}</p>
                    <p className="text-xs text-slate-500 italic">{item.clientThought}</p>
                  </td>
                  <td className="py-4 px-5">
                    <div className="flex items-start justify-between gap-4">
                      <p className="text-slate-900 leading-relaxed">
                        {item.healthyAlternative}
                      </p>
                      <button
                        type="button"
                        onClick={() => handleCopy(item.id, item.healthyAlternative)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {copiedId === item.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                            Скопировано!
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Скопировать
                          </>
                        )}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
