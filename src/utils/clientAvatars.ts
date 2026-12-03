export interface ClientAvatarMeta {
  src: string;
  alt: string;
  name: string;
  role: string;
  initials: string;
}

const ASSET_BASE = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');

export const CLIENT_AVATARS_BY_SCENARIO: Record<string, ClientAvatarMeta> = {
  price_shock: {
    src: `${ASSET_BASE}src/assets/images/avatar_sergey_1796296124240.jpg`,
    alt: 'Сергей, собственник мебельного производства',
    name: 'Сергей',
    role: 'Собственник мебельного цеха',
    initials: 'С',
  },
  kp_ghost: {
    src: `${ASSET_BASE}src/assets/images/avatar_alexey_1796296125963.jpg`,
    alt: 'Алексей, коммерческий директор логистики',
    name: 'Алексей',
    role: 'Коммерческий директор',
    initials: 'А',
  },
  competitor: {
    src: `${ASSET_BASE}src/assets/images/avatar_ilya_1796296125350.jpg`,
    alt: 'Илья, совладелец сети клиник',
    name: 'Илья',
    role: 'Совладелец сети клиник',
    initials: 'И',
  },
  partner_delay: {
    src: `${ASSET_BASE}src/assets/images/avatar_dmitry_1796296125412.jpg`,
    alt: 'Дмитрий, сооснователь B2B-сервиса',
    name: 'Дмитрий',
    role: 'Сооснователь B2B-сервиса',
    initials: 'Д',
  },
  burned_before: {
    src: `${ASSET_BASE}src/assets/images/avatar_marina_1796296126143.jpg`,
    alt: 'Марина, владелица сети студий',
    name: 'Марина',
    role: 'Владелица сети студий',
    initials: 'М',
  },
  b2c_cold: {
    src: `${ASSET_BASE}src/assets/images/avatar_anna_1796296126340.jpg`,
    alt: 'Анна, частный клиент',
    name: 'Анна',
    role: 'Частный клиент',
    initials: 'А',
  },
};

export function getScenarioAvatar(scenarioId: string, label: string): ClientAvatarMeta {
  const known = CLIENT_AVATARS_BY_SCENARIO[scenarioId];
  if (known) return known;
  const cleanFirst = label.replace(/^[^:]+:\s*/, '').trim().charAt(0).toUpperCase() || 'К';
  return {
    src: '',
    alt: label,
    name: label.replace(/^[^:]+:\s*/, '').slice(0, 24) || 'Клиент',
    role: 'Свой кейс из базы знаний',
    initials: cleanFirst,
  };
}
