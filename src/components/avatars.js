/**
 * components/avatars.js
 * 12 bespoke, hand-crafted geometric/editorial vector avatar portraits.
 * Replaces raw Windows system emojis (which look like clipart/AI slop)
 * and never reuses gameplay stickers.
 */

const AVATAR_DEFS = [
  {
    id: 'cat',
    label: 'Kucing Malam',
    bg: '#23201E',
    body: `
      <path d="M22 36L28 18L42 28H58L72 18L78 36V64C78 76 66 84 50 84C34 84 22 76 22 64V36Z" fill="#EFE9DE"/>
      <path d="M27 32L31 23L39 29Z" fill="#D98B7A"/>
      <path d="M73 32L69 23L61 29Z" fill="#D98B7A"/>
      <circle cx="38" cy="52" r="4.5" fill="#1A1816"/>
      <circle cx="62" cy="52" r="4.5" fill="#1A1816"/>
      <circle cx="39.5" cy="50.5" r="1.4" fill="#FDFBF7"/>
      <circle cx="63.5" cy="50.5" r="1.4" fill="#FDFBF7"/>
      <path d="M46 60L50 64L54 60Z" fill="#D96B5B"/>
      <path d="M42 68Q50 73 58 68" stroke="#1A1816" stroke-width="2.6" stroke-linecap="round" fill="none"/>
    `,
  },
  {
    id: 'fox',
    label: 'Rubah Merah',
    bg: '#F2E7D8',
    body: `
      <path d="M20 34L28 16L44 30H56L72 16L80 34L74 72L50 84L26 72L20 34Z" fill="#C94B2B"/>
      <path d="M26 56L50 84L74 56L62 52L50 64L38 52Z" fill="#FDFBF7"/>
      <path d="M26 30L30 22L38 29Z" fill="#2A221E"/>
      <path d="M74 30L70 22L62 29Z" fill="#2A221E"/>
      <rect x="35" y="45" width="7" height="7" rx="3.5" fill="#1F1B16"/>
      <rect x="58" y="45" width="7" height="7" rx="3.5" fill="#1F1B16"/>
      <polygon points="46,62 54,62 50,68" fill="#1F1B16"/>
    `,
  },
  {
    id: 'shades',
    label: 'Kacamata Gelap',
    bg: '#2A333E',
    body: `
      <circle cx="50" cy="54" r="30" fill="#E8C49E"/>
      <path d="M20 48C20 30 33 20 50 20C67 20 80 30 80 48C74 38 63 34 50 34C37 34 26 38 20 48Z" fill="#1C1917"/>
      <rect x="24" y="45" width="22" height="14" rx="4" fill="#151312"/>
      <rect x="54" y="45" width="22" height="14" rx="4" fill="#151312"/>
      <rect x="46" y="49" width="8" height="3.5" fill="#151312"/>
      <path d="M28 49L34 49" stroke="#EFE9DE" stroke-width="2" stroke-linecap="round" opacity="0.5"/>
      <path d="M58 49L64 49" stroke="#EFE9DE" stroke-width="2" stroke-linecap="round" opacity="0.5"/>
      <path d="M41 70Q50 75 59 69" stroke="#1C1917" stroke-width="2.8" stroke-linecap="round" fill="none"/>
    `,
  },
  {
    id: 'ninja',
    label: 'Shinobi Merah',
    bg: '#1D1B1A',
    body: `
      <circle cx="50" cy="52" r="30" fill="#2C2927"/>
      <rect x="20" y="39" width="60" height="14" fill="#B92626"/>
      <rect x="28" y="42" width="44" height="15" rx="7" fill="#E7C6A5"/>
      <rect x="35" y="47" width="8" height="4.5" rx="2" fill="#1A1816"/>
      <rect x="57" y="47" width="8" height="4.5" rx="2" fill="#1A1816"/>
      <path d="M74 44L88 38L84 48Z" fill="#B92626"/>
      <path d="M74 49L86 55L81 47Z" fill="#8F1D1D"/>
    `,
  },
  {
    id: 'bear',
    label: 'Beruang Kopi',
    bg: '#E8DFD1',
    body: `
      <circle cx="28" cy="28" r="11" fill="#6F4E37"/>
      <circle cx="72" cy="28" r="11" fill="#6F4E37"/>
      <circle cx="28" cy="28" r="5" fill="#A67B5B"/>
      <circle cx="72" cy="28" r="5" fill="#A67B5B"/>
      <circle cx="50" cy="54" r="30" fill="#6F4E37"/>
      <ellipse cx="50" cy="63" rx="15" ry="12" fill="#D4B499"/>
      <circle cx="38" cy="48" r="4" fill="#1A1512"/>
      <circle cx="62" cy="48" r="4" fill="#1A1512"/>
      <ellipse cx="50" cy="58" rx="5.5" ry="4" fill="#1A1512"/>
      <path d="M44 67Q50 71 56 67" stroke="#1A1512" stroke-width="2.5" stroke-linecap="round" fill="none"/>
    `,
  },
  {
    id: 'frog',
    label: 'Kodok Santai',
    bg: '#DFE8DC',
    body: `
      <circle cx="32" cy="34" r="12" fill="#467C4E"/>
      <circle cx="68" cy="34" r="12" fill="#467C4E"/>
      <circle cx="32" cy="34" r="6.5" fill="#FDFBF7"/>
      <circle cx="68" cy="34" r="6.5" fill="#FDFBF7"/>
      <circle cx="33" cy="34" r="3.2" fill="#1A1E1B"/>
      <circle cx="69" cy="34" r="3.2" fill="#1A1E1B"/>
      <ellipse cx="50" cy="58" rx="32" ry="24" fill="#467C4E"/>
      <ellipse cx="50" cy="66" rx="22" ry="12" fill="#A6C99E"/>
      <path d="M34 58Q50 67 66 58" stroke="#1E3822" stroke-width="2.8" stroke-linecap="round" fill="none"/>
    `,
  },
  {
    id: 'bot',
    label: 'Unit Retro',
    bg: '#23272E',
    body: `
      <line x1="50" y1="14" x2="50" y2="26" stroke="#A6AEBA" stroke-width="3.5" stroke-linecap="round"/>
      <circle cx="50" cy="14" r="4.5" fill="#D94B38"/>
      <rect x="22" y="26" width="56" height="50" rx="12" fill="#DCE2E8"/>
      <rect x="30" y="38" width="40" height="18" rx="6" fill="#1B1F26"/>
      <rect x="37" y="44" width="8" height="6" rx="2" fill="#4CC38A"/>
      <rect x="55" y="44" width="8" height="6" rx="2" fill="#4CC38A"/>
      <rect x="38" y="64" width="24" height="4" rx="2" fill="#7D8794"/>
    `,
  },
  {
    id: 'ghost',
    label: 'Arwah Kertas',
    bg: '#2B2630',
    body: `
      <path d="M24 52C24 33 35 20 50 20C65 20 76 33 76 52V80L67 72L58 80L50 72L42 80L33 72L24 80V52Z" fill="#F4EFE6"/>
      <circle cx="40" cy="48" r="4.5" fill="#1F1B24"/>
      <circle cx="60" cy="48" r="4.5" fill="#1F1B24"/>
      <ellipse cx="50" cy="59" rx="4" ry="5" fill="#1F1B24"/>
    `,
  },
  {
    id: 'astro',
    label: 'Kosmonot',
    bg: '#1C2430',
    body: `
      <circle cx="50" cy="52" r="31" fill="#EFECE6"/>
      <rect x="27" y="34" width="46" height="32" rx="14" fill="#1E2836"/>
      <path d="M35 42C39 39 45 38 51 39" stroke="#85C1E9" stroke-width="3" stroke-linecap="round" opacity="0.7"/>
      <circle cx="42" cy="51" r="3" fill="#EFECE6"/>
      <circle cx="58" cy="51" r="3" fill="#EFECE6"/>
      <rect x="16" y="44" width="6" height="16" rx="3" fill="#B92626"/>
      <rect x="78" y="44" width="6" height="16" rx="3" fill="#B92626"/>
    `,
  },
  {
    id: 'owl',
    label: 'Burung Hantu',
    bg: '#ECE4D7',
    body: `
      <path d="M24 30L34 22L44 30H56L66 22L76 30V64C76 76 64 84 50 84C36 84 24 76 24 64V30Z" fill="#5A4B41"/>
      <circle cx="38" cy="48" r="12" fill="#FDFBF7"/>
      <circle cx="62" cy="48" r="12" fill="#FDFBF7"/>
      <circle cx="38" cy="48" r="5.5" fill="#1E1916"/>
      <circle cx="62" cy="48" r="5.5" fill="#1E1916"/>
      <circle cx="40" cy="46" r="1.6" fill="#FDFBF7"/>
      <circle cx="64" cy="46" r="1.6" fill="#FDFBF7"/>
      <polygon points="45,56 55,56 50,65" fill="#D9942A"/>
    `,
  },
  {
    id: 'panda',
    label: 'Panda Tinta',
    bg: '#E4E7E2',
    body: `
      <circle cx="27" cy="29" r="10" fill="#1E1D1B"/>
      <circle cx="73" cy="29" r="10" fill="#1E1D1B"/>
      <circle cx="50" cy="54" r="29" fill="#FDFBF7"/>
      <ellipse cx="37" cy="50" rx="9" ry="7" transform="rotate(-18 37 50)" fill="#1E1D1B"/>
      <ellipse cx="63" cy="50" rx="9" ry="7" transform="rotate(18 63 50)" fill="#1E1D1B"/>
      <circle cx="38" cy="49" r="2.6" fill="#FDFBF7"/>
      <circle cx="62" cy="49" r="2.6" fill="#FDFBF7"/>
      <ellipse cx="50" cy="61" rx="5" ry="3.5" fill="#1E1D1B"/>
      <path d="M44 68Q50 72 56 68" stroke="#1E1D1B" stroke-width="2.4" stroke-linecap="round" fill="none"/>
    `,
  },
  {
    id: 'crown',
    label: 'Raja Cetak',
    bg: '#2A2118',
    body: `
      <path d="M22 68L26 36L40 50L50 30L60 50L74 36L78 68H22Z" fill="#D49B2A"/>
      <rect x="22" y="68" width="56" height="8" rx="3" fill="#B07D18"/>
      <circle cx="50" cy="27" r="4" fill="#F3C969"/>
      <circle cx="25" cy="33" r="3.5" fill="#F3C969"/>
      <circle cx="75" cy="33" r="3.5" fill="#F3C969"/>
      <circle cx="50" cy="58" r="4" fill="#B92626"/>
    `,
  },
];

// Map any old emoji keys to crisp bespoke avatars automatically
const EMOJI_TO_ID = {
  '😎': 'shades',
  '🤠': 'fox',
  '🦊': 'fox',
  '🐱': 'cat',
  '🐼': 'panda',
  '🐸': 'frog',
  '🦁': 'crown',
  '🐙': 'ghost',
  '🤖': 'bot',
  '👻': 'ghost',
  '🥷': 'ninja',
  '🧠': 'astro',
  '🎭': 'cat',
  '🦖': 'frog',
  '🦉': 'owl',
  '🦝': 'bear',
};

const DATA_URL_CACHE = new Map();

export function normalizeAvatarId(raw) {
  if (!raw || typeof raw !== 'string') return 'shades';
  const stripped = raw.startsWith('preset:') ? raw.slice(7) : raw;
  if (AVATAR_DEFS.some((a) => a.id === stripped)) return stripped;
  if (EMOJI_TO_ID[raw]) return EMOJI_TO_ID[raw];
  return 'shades';
}

export function getPresetAvatarDataUrl(rawId = 'shades') {
  const id = normalizeAvatarId(rawId);
  if (DATA_URL_CACHE.has(id)) return DATA_URL_CACHE.get(id);

  const def = AVATAR_DEFS.find((a) => a.id === id) || AVATAR_DEFS[0];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${def.bg}"/>${def.body}</svg>`;
  const url = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  DATA_URL_CACHE.set(id, url);
  return url;
}

export const BUILTIN_AVATARS = AVATAR_DEFS.map((a) => ({
  id: a.id,
  key: `preset:${a.id}`,
  label: a.label,
  url: getPresetAvatarDataUrl(a.id),
}));
