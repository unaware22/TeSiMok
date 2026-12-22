/**
 * components/ranks.js
 * 5 Luxury Multi-Layered Metallic Vector Rank Emblems:
 * 1. bronze  — Suki (Burnished Bronze & Ember Crest)
 * 2. silver  — Pasukan Ragnamok (Tempered Titanium Winged Vanguard Crest)
 * 3. gold    — Prajurit Rongawi (Imperial Gold & Emerald Halberd Crest)
 * 4. diamond — Jendral Rongawi (Astral Sapphire-Platinum Winged Commander Crest)
 * 5. master  — King Rongawi (Sovereign Crimson-Obsidian & Molten-Gold Royal Crown Crest)
 *
 * Rendered via isolated data:image/svg+xml URIs so SVG gradients/filters never collide
 * across dozens of leaderboard rows and stay razor-sharp from 14px up to 120px+.
 */

function toSvgUri(svgBody) {
  const full = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" fill="none">${svgBody}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(full)}`;
}

const RANK_SVG_MAP = {
  // ------------------------------------------------------------
  // 1. SUKI — Forged Burnished Bronze & Warm Copper Shield Crest
  // ------------------------------------------------------------
  bronze: toSvgUri(`
    <defs>
      <linearGradient id="br-rim" x1="20" y1="10" x2="108" y2="118" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#F6C69A"/>
        <stop offset="32%" stop-color="#C97E47"/>
        <stop offset="68%" stop-color="#7D4422"/>
        <stop offset="100%" stop-color="#E4A36F"/>
      </linearGradient>
      <linearGradient id="br-body" x1="64" y1="18" x2="64" y2="112" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#4A2918"/>
        <stop offset="55%" stop-color="#2B160D"/>
        <stop offset="100%" stop-color="#1A0C06"/>
      </linearGradient>
      <linearGradient id="br-metal" x1="40" y1="30" x2="88" y2="92" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#FFE0BF"/>
        <stop offset="45%" stop-color="#D68A52"/>
        <stop offset="100%" stop-color="#7B401F"/>
      </linearGradient>
      <radialGradient id="br-gem" cx="50%" cy="35%" r="60%">
        <stop offset="0%" stop-color="#FFEAD1"/>
        <stop offset="45%" stop-color="#E58B42"/>
        <stop offset="100%" stop-color="#6F2E0E"/>
      </radialGradient>
    </defs>

    <!-- Outer forged side fins -->
    <path d="M18 44L30 34V68L20 60L18 44Z" fill="url(#br-rim)" stroke="#3A1D0F" stroke-width="2"/>
    <path d="M110 44L98 34V68L108 60L110 44Z" fill="url(#br-rim)" stroke="#3A1D0F" stroke-width="2"/>

    <!-- Top crest horn -->
    <path d="M64 8L78 20L64 26L50 20L64 8Z" fill="url(#br-metal)" stroke="#3A1D0F" stroke-width="2"/>

    <!-- Main layered bronze shield -->
    <path d="M64 16L102 30V65C102 90 85 108 64 118C43 108 26 90 26 65V30L64 16Z" fill="url(#br-rim)" stroke="#3A1D0F" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M64 24L94 35V64C94 84 80 99 64 108C48 99 34 84 34 64V35L64 24Z" fill="url(#br-body)" stroke="#F6C69A" stroke-opacity="0.45" stroke-width="1.5"/>

    <!-- Split specular shield bevel -->
    <path d="M64 24L94 35V64C94 84 80 99 64 108V24Z" fill="#FFFFFF" fill-opacity="0.06"/>

    <!-- Forged bronze spear chevron -->
    <path d="M64 42L84 62L76 70L64 58L52 70L44 62L64 42Z" fill="url(#br-metal)" stroke="#3A1D0F" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M64 62L78 76L64 92L50 76L64 62Z" fill="url(#br-gem)" stroke="#FFE0BF" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M64 65L72 75L64 80L56 75L64 65Z" fill="#FFFFFF" fill-opacity="0.35"/>

    <!-- Corner rivets -->
    <circle cx="38" cy="40" r="2.6" fill="#F6C69A"/>
    <circle cx="90" cy="40" r="2.6" fill="#F6C69A"/>
    <circle cx="64" cy="112" r="2.8" fill="#FFE0BF"/>
  `),

  // ------------------------------------------------------------
  // 2. PASUKAN RAGNAMOK — Tempered Titanium & Sapphire Winged Crest
  // ------------------------------------------------------------
  silver: toSvgUri(`
    <defs>
      <linearGradient id="sv-rim" x1="16" y1="8" x2="112" y2="120" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#FFFFFF"/>
        <stop offset="28%" stop-color="#CBD5E1"/>
        <stop offset="62%" stop-color="#64748B"/>
        <stop offset="88%" stop-color="#E2E8F0"/>
        <stop offset="100%" stop-color="#94A3B8"/>
      </linearGradient>
      <linearGradient id="sv-wing" x1="10" y1="30" x2="118" y2="80" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#F8FAFC"/>
        <stop offset="50%" stop-color="#94A3B8"/>
        <stop offset="100%" stop-color="#475569"/>
      </linearGradient>
      <linearGradient id="sv-core" x1="64" y1="20" x2="64" y2="110" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#1E293B"/>
        <stop offset="60%" stop-color="#0F172A"/>
        <stop offset="100%" stop-color="#090D16"/>
      </linearGradient>
      <linearGradient id="sv-gem" x1="50" y1="44" x2="78" y2="86" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#E0F2FE"/>
        <stop offset="45%" stop-color="#38BDF8"/>
        <stop offset="100%" stop-color="#0369A1"/>
      </linearGradient>
    </defs>

    <!-- Twin titanium vanguard wings -->
    <path d="M6 34L32 28L36 52L14 54L6 34Z" fill="url(#sv-wing)" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>
    <path d="M12 56L34 52L36 74L18 72L12 56Z" fill="url(#sv-rim)" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>
    <path d="M122 34L96 28L92 52L114 54L122 34Z" fill="url(#sv-wing)" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>
    <path d="M116 56L94 52L92 74L110 72L116 56Z" fill="url(#sv-rim)" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>

    <!-- Top steel spire -->
    <path d="M64 6L76 22L64 28L52 22L64 6Z" fill="url(#sv-rim)" stroke="#1E293B" stroke-width="2"/>

    <!-- Angular armored shield -->
    <path d="M64 18L100 30L96 74L64 118L32 74L28 30L64 18Z" fill="url(#sv-rim)" stroke="#1E293B" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M64 26L92 36L89 71L64 107L39 71L36 36L64 26Z" fill="url(#sv-core)" stroke="#E2E8F0" stroke-opacity="0.55" stroke-width="1.5"/>
    <path d="M64 26L92 36L89 71L64 107V26Z" fill="#38BDF8" fill-opacity="0.08"/>

    <!-- Double battle chevrons -->
    <path d="M44 48L64 62L84 48L84 57L64 71L44 57V48Z" fill="url(#sv-rim)"/>
    <path d="M47 64L64 76L81 64L81 72L64 85L47 72V64Z" fill="url(#sv-rim)" fill-opacity="0.88"/>

    <!-- Sapphire power crystal -->
    <path d="M64 34L75 49L64 64L53 49L64 34Z" fill="url(#sv-gem)" stroke="#FFFFFF" stroke-width="1.4"/>
    <path d="M64 37L71 49L64 53L57 49L64 37Z" fill="#FFFFFF" fill-opacity="0.55"/>
    <path d="M64 90L70 98L64 104L58 98L64 90Z" fill="#38BDF8"/>
  `),

  // ------------------------------------------------------------
  // 3. PRAJURIT RONGAWI — Imperial Gold & Emerald Warrior Crest
  // ------------------------------------------------------------
  gold: toSvgUri(`
    <defs>
      <linearGradient id="gd-rim" x1="14" y1="8" x2="114" y2="120" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#FFF7CC"/>
        <stop offset="28%" stop-color="#F5C451"/>
        <stop offset="58%" stop-color="#B97B12"/>
        <stop offset="84%" stop-color="#FCE08B"/>
        <stop offset="100%" stop-color="#8C5608"/>
      </linearGradient>
      <linearGradient id="gd-body" x1="64" y1="20" x2="64" y2="112" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#2E2009"/>
        <stop offset="55%" stop-color="#1A1104"/>
        <stop offset="100%" stop-color="#0E0902"/>
      </linearGradient>
      <linearGradient id="gd-em" x1="50" y1="42" x2="78" y2="88" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#D1FAE5"/>
        <stop offset="40%" stop-color="#10B981"/>
        <stop offset="100%" stop-color="#065F46"/>
      </linearGradient>
    </defs>

    <!-- Twin golden warrior horns / swept wings -->
    <path d="M8 22C20 22 31 28 36 38L30 58C18 52 10 38 8 22Z" fill="url(#gd-rim)" stroke="#4A2E05" stroke-width="2" stroke-linejoin="round"/>
    <path d="M120 22C108 22 97 28 92 38L98 58C110 52 118 38 120 22Z" fill="url(#gd-rim)" stroke="#4A2E05" stroke-width="2" stroke-linejoin="round"/>
    <path d="M14 62L32 58L34 80L20 78L14 62Z" fill="url(#gd-rim)" stroke="#4A2E05" stroke-width="1.8"/>
    <path d="M114 62L96 58L94 80L108 78L114 62Z" fill="url(#gd-rim)" stroke="#4A2E05" stroke-width="1.8"/>

    <!-- Imperial triple crown crest top -->
    <path d="M44 26L48 12L57 19L64 6L71 19L80 12L84 26H44Z" fill="url(#gd-rim)" stroke="#4A2E05" stroke-width="2" stroke-linejoin="round"/>

    <!-- Royal beveled gold shield -->
    <path d="M64 20L100 32L95 76C92 94 79 108 64 119C49 108 36 94 33 76L28 32L64 20Z" fill="url(#gd-rim)" stroke="#4A2E05" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M64 29L91 38L87 74C84 88 75 99 64 108C53 99 44 88 41 74L37 38L64 29Z" fill="url(#gd-body)" stroke="#FFF7CC" stroke-opacity="0.55" stroke-width="1.4"/>

    <!-- Golden inner lattice & crossed sword hilt -->
    <path d="M64 34V102M43 58H85" stroke="url(#gd-rim)" stroke-width="4" stroke-linecap="round"/>
    <path d="M48 44L64 56L80 44L76 62L86 74L64 88L42 74L52 62L48 44Z" fill="url(#gd-rim)" fill-opacity="0.22" stroke="url(#gd-rim)" stroke-width="1.6"/>

    <!-- Emerald warrior centerpiece gem -->
    <path d="M64 43L79 62L64 84L49 62L64 43Z" fill="url(#gd-em)" stroke="#FFF7CC" stroke-width="2" stroke-linejoin="round"/>
    <path d="M64 47L73 61L64 66L55 61L64 47Z" fill="#FFFFFF" fill-opacity="0.5"/>
    <circle cx="64" cy="18" r="3" fill="#FFF7CC"/>
  `),

  // ------------------------------------------------------------
  // 4. JENDRAL RONGAWI — Astral Platinum & Diamond-Cyan Commander Crest
  // ------------------------------------------------------------
  diamond: toSvgUri(`
    <defs>
      <linearGradient id="dm-rim" x1="10" y1="6" x2="118" y2="122" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#FFFFFF"/>
        <stop offset="25%" stop-color="#BAE6FD"/>
        <stop offset="52%" stop-color="#38BDF8"/>
        <stop offset="78%" stop-color="#E0F2FE"/>
        <stop offset="100%" stop-color="#1D4ED8"/>
      </linearGradient>
      <linearGradient id="dm-wing" x1="6" y1="20" x2="122" y2="90" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#F0F9FF"/>
        <stop offset="48%" stop-color="#7DD3FC"/>
        <stop offset="100%" stop-color="#1E40AF"/>
      </linearGradient>
      <linearGradient id="dm-body" x1="64" y1="22" x2="64" y2="114" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#0F294A"/>
        <stop offset="55%" stop-color="#08172E"/>
        <stop offset="100%" stop-color="#040B18"/>
      </linearGradient>
      <linearGradient id="dm-crystal" x1="42" y1="36" x2="86" y2="92" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#FFFFFF"/>
        <stop offset="32%" stop-color="#67E8F9"/>
        <stop offset="68%" stop-color="#0284C7"/>
        <stop offset="100%" stop-color="#1E3A8A"/>
      </linearGradient>
    </defs>

    <!-- Sweeping multi-blade astral general wings -->
    <path d="M4 22L34 32L32 48L10 42L4 22Z" fill="url(#dm-wing)" stroke="#0C2444" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M8 46L34 50L34 66L14 62L8 46Z" fill="url(#dm-rim)" stroke="#0C2444" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M16 68L36 68L38 84L22 82L16 68Z" fill="url(#dm-wing)" stroke="#0C2444" stroke-width="1.8" stroke-linejoin="round"/>

    <path d="M124 22L94 32L96 48L118 42L124 22Z" fill="url(#dm-wing)" stroke="#0C2444" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M120 46L94 50L94 66L114 62L120 46Z" fill="url(#dm-rim)" stroke="#0C2444" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M112 68L92 68L90 84L106 82L112 68Z" fill="url(#dm-wing)" stroke="#0C2444" stroke-width="1.8" stroke-linejoin="round"/>

    <!-- Top commander star spire + flanking pins -->
    <path d="M64 4L73 20L64 27L55 20L64 4Z" fill="#FFFFFF" stroke="#0284C7" stroke-width="1.6"/>
    <path d="M46 14L53 23L46 27L41 21L46 14Z" fill="#7DD3FC" stroke="#0C2444" stroke-width="1.4"/>
    <path d="M82 14L87 21L82 27L75 23L82 14Z" fill="#7DD3FC" stroke="#0C2444" stroke-width="1.4"/>

    <!-- Diamond-cut platinum frame -->
    <path d="M64 19L100 34L94 78L64 121L34 78L28 34L64 19Z" fill="url(#dm-rim)" stroke="#0C2444" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M64 28L91 39L86 75L64 110L42 75L37 39L64 28Z" fill="url(#dm-body)" stroke="#BAE6FD" stroke-opacity="0.65" stroke-width="1.5"/>

    <!-- Faceted giant diamond crystal centerpiece -->
    <path d="M64 36L86 60L64 96L42 60L64 36Z" fill="url(#dm-crystal)" stroke="#FFFFFF" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M42 60H86M64 36L54 60L64 96L74 60L64 36Z" stroke="#E0F2FE" stroke-opacity="0.85" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M64 36L54 60H74L64 36Z" fill="#FFFFFF" fill-opacity="0.52"/>
    <path d="M54 60L64 96L64 60H54Z" fill="#0369A1" fill-opacity="0.45"/>

    <!-- Four commander stars -->
    <circle cx="64" cy="16" r="2.5" fill="#FFFFFF"/>
    <circle cx="64" cy="112" r="2.8" fill="#67E8F9"/>
  `),

  // ------------------------------------------------------------
  // 5. KING RONGAWI — Sovereign Crimson-Obsidian & Molten-Gold Royal Crown Crest
  // ------------------------------------------------------------
  master: toSvgUri(`
    <defs>
      <linearGradient id="kg-gold" x1="12" y1="6" x2="116" y2="122" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#FFFBEB"/>
        <stop offset="22%" stop-color="#FDE047"/>
        <stop offset="48%" stop-color="#EAB308"/>
        <stop offset="76%" stop-color="#B45309"/>
        <stop offset="100%" stop-color="#FEF08A"/>
      </linearGradient>
      <linearGradient id="kg-crimson" x1="64" y1="18" x2="64" y2="118" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#FF3B5C"/>
        <stop offset="45%" stop-color="#B91C1C"/>
        <stop offset="100%" stop-color="#450A0A"/>
      </linearGradient>
      <linearGradient id="kg-obsidian" x1="64" y1="28" x2="64" y2="112" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#2D0A12"/>
        <stop offset="55%" stop-color="#160408"/>
        <stop offset="100%" stop-color="#090204"/>
      </linearGradient>
      <radialGradient id="kg-ruby" cx="46%" cy="34%" r="64%">
        <stop offset="0%" stop-color="#FFF1F2"/>
        <stop offset="30%" stop-color="#FF2E54"/>
        <stop offset="72%" stop-color="#9F1239"/>
        <stop offset="100%" stop-color="#4C0519"/>
      </radialGradient>
    </defs>

    <!-- Sovereign radiant gold & crimson royal wings -->
    <path d="M4 26L34 34L32 52L8 46L4 26Z" fill="url(#kg-gold)" stroke="#450A0A" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M8 50L34 52L35 70L13 66L8 50Z" fill="url(#kg-crimson)" stroke="#FDE047" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M16 72L36 72L40 88L22 86L16 72Z" fill="url(#kg-gold)" stroke="#450A0A" stroke-width="1.6" stroke-linejoin="round"/>

    <path d="M124 26L94 34L96 52L120 46L124 26Z" fill="url(#kg-gold)" stroke="#450A0A" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M120 50L94 52L93 70L115 66L120 50Z" fill="url(#kg-crimson)" stroke="#FDE047" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M112 72L92 72L88 88L106 86L112 72Z" fill="url(#kg-gold)" stroke="#450A0A" stroke-width="1.6" stroke-linejoin="round"/>

    <!-- Supreme King's 5-Point Imperial Crown -->
    <path d="M36 34L30 14L46 22L54 9L64 20L74 9L82 22L98 14L92 34H36Z" fill="url(#kg-gold)" stroke="#450A0A" stroke-width="2" stroke-linejoin="round"/>
    <path d="M64 3L68 13L64 18L60 13L64 3Z" fill="#FFFBEB" stroke="#B45309" stroke-width="1"/>
    <circle cx="30" cy="13" r="2.8" fill="#FFFBEB" stroke="#B45309" stroke-width="1"/>
    <circle cx="98" cy="13" r="2.8" fill="#FFFBEB" stroke="#B45309" stroke-width="1"/>
    <circle cx="54" cy="9" r="2.4" fill="#FF2E54"/>
    <circle cx="74" cy="9" r="2.4" fill="#FF2E54"/>

    <!-- Outer molten-gold sovereign shield -->
    <path d="M64 26L101 38L95 82C91 99 78 112 64 123C50 112 37 99 33 82L27 38L64 26Z" fill="url(#kg-gold)" stroke="#450A0A" stroke-width="2.4" stroke-linejoin="round"/>
    <!-- Inner crimson-enamel rim -->
    <path d="M64 33L93 43L88 80C85 93 75 104 64 113C53 104 43 93 40 80L35 43L64 33Z" fill="url(#kg-crimson)" stroke="#FEF08A" stroke-width="1.5"/>
    <!-- Deep obsidian core -->
    <path d="M64 39L86 47L82 77C80 88 72 97 64 104C56 97 48 88 46 77L42 47L64 39Z" fill="url(#kg-obsidian)" stroke="#FDE047" stroke-opacity="0.65" stroke-width="1.2"/>

    <!-- Golden sovereign rays inside shield -->
    <path d="M64 43L71 62L84 68L71 74L64 97L57 74L44 68L57 62L64 43Z" fill="url(#kg-gold)" stroke="#450A0A" stroke-width="1.2" stroke-linejoin="round"/>

    <!-- Blazing Royal Ruby Core -->
    <path d="M64 52L76 68L64 85L52 68L64 52Z" fill="url(#kg-ruby)" stroke="#FFFBEB" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M64 56L71 67L64 71L57 67L64 56Z" fill="#FFFFFF" fill-opacity="0.62"/>

    <!-- Crown jewel band & bottom apex -->
    <rect x="44" y="29" width="40" height="4" rx="2" fill="#450A0A"/>
    <circle cx="64" cy="31" r="2.6" fill="#FF2E54"/>
    <circle cx="53" cy="31" r="1.8" fill="#FFFBEB"/>
    <circle cx="75" cy="31" r="1.8" fill="#FFFBEB"/>
    <path d="M64 113L69 119L64 124L59 119L64 113Z" fill="#FFFBEB"/>
  `),
};

export function getRankEmblemUrl(tierId = 'bronze') {
  return RANK_SVG_MAP[tierId] || RANK_SVG_MAP.bronze;
}

export function RankEmblem({ tierId = 'bronze', size = 24 } = {}) {
  const img = document.createElement('img');
  img.src = getRankEmblemUrl(tierId);
  img.alt = '';
  img.setAttribute('aria-hidden', 'true');
  img.draggable = false;
  img.width = size;
  img.height = size;
  img.className = `rank-emblem rank-emblem--${tierId}`;
  img.style.width = `${size}px`;
  img.style.height = `${size}px`;
  return img;
}
