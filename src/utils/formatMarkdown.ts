import type { AnalysisResult } from '../types/reanimator';

export function formatAnalysisAsMarkdown(result: AnalysisResult): string {
  const s1 = result.scenarios[0];
  const s2 = result.scenarios[1];
  const s3 = result.scenarios[2];

  return `### Диагноз слива
* **Точка слива и психология молчуна:** ${result.diagnosis.verdict}
* **Шанс возврата:** ${result.diagnosis.chanceLevel} — ${result.diagnosis.chanceNote}

### Вариант 1 — Мягкий заход через пользу (Экспертный)
> "${s1?.message ?? ''}"

### Вариант 2 — Снятие напряжения (Пересборка)
> "${s2?.message ?? ''}"

### Вариант 3 — Экологичное закрытие (Триггер потери)
> "${s3?.message ?? ''}"

### Совет РОПа
${result.ropTip}`;
}
