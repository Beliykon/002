import type { BusinessProfile } from '../types/reanimator';

export const EMPTY_BUSINESS_PROFILE: BusinessProfile = {
  companyName: '',
  niche: '',
  maxDiscountPercent: 5,
  barterBonuses: '',
  competitorAdvantages: '',
  casesWithNumbers: '',
  nicheTermsAndBans: '',
};

export interface BusinessPresetOption {
  id: string;
  label: string;
  profile: BusinessProfile;
}

export const BUSINESS_PRESETS: BusinessPresetOption[] = [
  {
    id: 'manufacturing_b2b',
    label: 'Производство / B2B',
    profile: {
      companyName: 'СтальПроф Инжиниринг',
      niche: 'Быстровозводимые ангары, металлоконструкции и цеха под ключ',
      maxDiscountPercent: 3,
      barterBonuses:
        'Бесплатный инженерный аудит сметы конкурента, фиксация цены на металл на 14 дней, шеф-монтаж или рассрочка 40/40/20.',
      competitorAdvantages:
        'Гаражные бригады демпингуют за счёт тонкой трубы 3–4 мм и исключения фундамента/доставки из сметы. У нас честный ГОСТ от 6 мм и фиксированная смета без доплат.',
      casesWithNumbers:
        'Ангар 900 м² в Подольске собрали за 28 дней под ключ — заказчик окупил цех за 5 месяцев вместо 9.',
      nicheTermsAndBans:
        'Термины: КМД, пролёт, снеговая нагрузка, ЭДО, НДС 20%. Запрещено: обещать «скидку с порога» и говорить «актуально».',
    },
  },
  {
    id: 'clinic_services_b2c',
    label: 'Клиники / Услуги B2C',
    profile: {
      companyName: 'Сеть студий и клиник Эксперт',
      niche: 'Эстетические и медицинские услуги, премиальный сервис',
      maxDiscountPercent: 5,
      barterBonuses:
        'Бесплатная диагностика и план лечения/ухода (обычно 4 500 ₽), разбивка оплаты 0% на 3 месяца, приоритетная запись.',
      competitorAdvantages:
        'Частные мастера ставят цену на 25–30% ниже за счёт экономии на расходниках, стерилизации и отсутствия договора-гарантии на результат.',
      casesWithNumbers:
        'За 6 месяцев 480+ повторных обращений по рекомендациям; 94% клиентов отмечают отсутствие скрытых доплат после приёма.',
      nicheTermsAndBans:
        'Тон: бережный, без дожима. Запрещено: называть цену в лоб без ценности и обещать «супер-акцию только сегодня».',
    },
  },
  {
    id: 'logistics_saas_b2b',
    label: 'Опт / Логистика / IT',
    profile: {
      companyName: 'ТрафикЛогистик Платформа',
      niche: 'B2B-логистика, CRM-автоматизация и корпоративные поставки',
      maxDiscountPercent: 5,
      barterBonuses:
        'Пилотный запуск на 14 дней на 1 направлении, перенос базы бесплатно, персональный менеджер без доплаты.',
      competitorAdvantages:
        'Дешёвые интеграторы дают шаблон без контроля менеджеров и исчезают через 2 недели. Мы даём SLA в договоре и обучение команды за наш счёт.',
      casesWithNumbers:
        'У клиента в опте (12 менеджеров) за 3 недели подняли возврат спящих заявок с 8% до 27%, +640 000 ₽ к кассе.',
      nicheTermsAndBans:
        'Упоминать: SLA, Wazzup, amoCRM, Битрикс24, закрывающие по ЭДО. Запрещено: «вы подумали?», «удалось ли ознакомиться с КП?».',
    },
  },
];

export function countFilledBusinessBlocks(profile: BusinessProfile): number {
  let count = 0;
  if (profile.companyName.trim() || profile.niche.trim()) count += 1;
  if (profile.barterBonuses.trim()) count += 1;
  if (profile.competitorAdvantages.trim()) count += 1;
  if (profile.casesWithNumbers.trim()) count += 1;
  if (profile.nicheTermsAndBans.trim()) count += 1;
  return count;
}

export function extractLikelyClientKey(chatText: string): { key: string; displayName: string } | null {
  const labeledMatch = chatText.match(/Клиент\s*\(([^,)\n]{2,24})/i);
  let name = labeledMatch?.[1]?.trim().split(/\s+/)[0] ?? '';

  if (!name) {
    for (const rawLine of chatText.split(/\r?\n/)) {
      const cleanLine = rawLine
        .replace(/^(?:\[[^\]]+\]\s*|\d{1,2}[./-]\d{1,2}.*?\s[-—]?\s*)/, '')
        .trim();
      const speakerMatch = cleanLine.match(/^([А-ЯЁ][а-яё]{2,18})\s*:\s*\S+/);
      if (speakerMatch?.[1]) {
        const cand = speakerMatch[1].trim();
        if (
          ![
            'Менеджер',
            'Оператор',
            'Продавец',
            'Роп',
            'РОП',
            'Бот',
            'Администратор',
            'Система',
            'Клиент',
            'Покупатель',
            'Заказчик',
            'Лид',
          ].includes(cand)
        ) {
          name = cand;
          break;
        }
      }
    }
  }

  if (!name) {
    const greetingMatch = chatText.match(
      /(?:Здравствуйте|Добрый\s+день|Привет|Коллеги)[,!\s]+([А-ЯЁ][а-яё]{2,18})/
    );
    if (greetingMatch?.[1]) {
      const cand = greetingMatch[1].trim();
      if (!['Подскажите', 'Отправляю', 'Мы', 'Понял', 'Поняла', 'Хорошо'].includes(cand)) {
        name = cand;
      }
    }
  }

  if (!name || name.length < 2) return null;
  return {
    key: name.toLowerCase(),
    displayName: name,
  };
}
