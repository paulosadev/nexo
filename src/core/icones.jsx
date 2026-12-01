// Ícones de traço (sem emoji). Herdam a cor do texto (currentColor).
function Svg({ tamanho = 16, children, ...resto }) {
  return (
    <svg
      width={tamanho}
      height={tamanho}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...resto}
    >
      {children}
    </svg>
  );
}

// marca do Nexo: o "notch" azul pendurado sobre o N (mesmo desenho do ícone do app)
export function LogoNexo({ tamanho = 14 }) {
  return (
    <svg width={tamanho} height={tamanho} viewBox="66 4 124 208" aria-hidden="true" className="logo-nexo">
      <path d="M84 8 H172 V30 a16 16 0 0 1 -16 16 H100 a16 16 0 0 1 -16 -16 Z" style={{ fill: 'var(--logo-acento, #9bcbff)' }} />
      <path d="M78 206 V86 H102 L154 166 V86 H178 V206 H154 L102 126 V206 Z" fill="currentColor" />
    </svg>
  );
}

export const IconeFoco = (p) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="4.5" />
    <circle cx="12" cy="12" r="0.8" fill="currentColor" />
  </Svg>
);

export const IconeCasa = (p) => (
  <Svg {...p}>
    <path d="M4 10.5 12 4l8 6.5" />
    <path d="M6 9v10h12V9" />
    <path d="M10 19v-5h4v5" />
  </Svg>
);

export const IconeMenu = (p) => (
  <Svg {...p}>
    <circle cx="6" cy="12" r="1" fill="currentColor" />
    <circle cx="12" cy="12" r="1" fill="currentColor" />
    <circle cx="18" cy="12" r="1" fill="currentColor" />
  </Svg>
);

export const IconeLampada = (p) => (
  <Svg {...p}>
    <path d="M9 18h6" />
    <path d="M10 21h4" />
    <path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3Z" />
  </Svg>
);

export const IconeTomada = (p) => (
  <Svg {...p}>
    <path d="M9 3v5" />
    <path d="M15 3v5" />
    <path d="M6 8h12v3a6 6 0 0 1-12 0V8Z" />
    <path d="M12 17v4" />
  </Svg>
);

export const IconeAr = (p) => (
  <Svg {...p}>
    <rect x="3" y="5" width="18" height="8" rx="2" />
    <path d="M7 10h10" />
    <path d="M8 16.5c0 1.5-1 2.5-1 2.5" />
    <path d="M12 16.5V20" />
    <path d="M16 16.5c0 1.5 1 2.5 1 2.5" />
  </Svg>
);

export const IconeProjetor = (p) => (
  <Svg {...p}>
    <rect x="3" y="8" width="18" height="9" rx="2" />
    <circle cx="15.5" cy="12.5" r="2.5" />
    <path d="M7 12.5h3" />
    <path d="M6 17v2" />
    <path d="M18 17v2" />
  </Svg>
);

export const IconeEnergia = (p) => (
  <Svg strokeWidth="2.2" {...p}>
    <path d="M12 3v8" />
    <path d="M6.3 7.2a8 8 0 1 0 11.4 0" />
  </Svg>
);

export const IconeSeta = (p) => (
  <Svg strokeWidth="2.4" {...p}>
    <path d="M6 9l6 6 6-6" />
  </Svg>
);

export const IconeSetas = (p) => (
  <Svg {...p}>
    <path d="m7 15 5 5 5-5" />
    <path d="m7 9 5-5 5 5" />
  </Svg>
);

export const IconeFrio = (p) => (
  <Svg {...p}>
    <path d="M12 2v20" />
    <path d="M4 7l16 10" />
    <path d="M20 7 4 17" />
  </Svg>
);

export const IconeQuente = (p) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5" />
  </Svg>
);

export const IconeVentilar = (p) => (
  <Svg {...p}>
    <path d="M3 8h10a3 3 0 1 0-3-3" />
    <path d="M3 12h15a3 3 0 1 1-3 3" />
    <path d="M3 16h7" />
  </Svg>
);

export const IconeCima = (p) => (
  <Svg {...p}>
    <path d="M6 15l6-6 6 6" />
  </Svg>
);

export const IconeBaixo = (p) => (
  <Svg {...p}>
    <path d="M6 9l6 6 6-6" />
  </Svg>
);

export const IconeEsquerda = (p) => (
  <Svg {...p}>
    <path d="M15 6l-6 6 6 6" />
  </Svg>
);

export const IconeDireita = (p) => (
  <Svg {...p}>
    <path d="M9 6l6 6-6 6" />
  </Svg>
);

export const IconeInicio = (p) => (
  <Svg {...p}>
    <path d="M4 10.5 12 4l8 6.5" />
    <path d="M6 9v10h12V9" />
  </Svg>
);

export const IconeMudo = (p) => (
  <Svg {...p}>
    <path d="M11 5 6 9H3v6h3l5 4V5Z" />
    <path d="m22 9-6 6" />
    <path d="m16 9 6 6" />
  </Svg>
);

export const IconeVoltar = (p) => (
  <Svg {...p}>
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h11a5 5 0 0 1 0 10h-3" />
  </Svg>
);

export const IconeMusica = (p) => (
  <Svg {...p}>
    <path d="M9 18V5l11-2v13" />
    <circle cx="6" cy="18" r="3" />
    <circle cx="17" cy="16" r="3" />
  </Svg>
);

export const IconeSistema = (p) => (
  <Svg {...p}>
    <rect x="3" y="4" width="18" height="12" rx="2" />
    <path d="M8 20h8" />
    <path d="M12 16v4" />
  </Svg>
);

export const IconePlay = (p) => (
  <Svg {...p}>
    <path d="M7 4.5v15l12-7.5-12-7.5Z" fill="currentColor" />
  </Svg>
);

export const IconePausa = (p) => (
  <Svg {...p}>
    <rect x="6" y="4.5" width="4" height="15" rx="1" fill="currentColor" />
    <rect x="14" y="4.5" width="4" height="15" rx="1" fill="currentColor" />
  </Svg>
);

export const IconeProxima = (p) => (
  <Svg {...p}>
    <path d="M5 5v14l10-7-10-7Z" fill="currentColor" />
    <path d="M19 5v14" />
  </Svg>
);

export const IconeAnterior = (p) => (
  <Svg {...p}>
    <path d="M19 5v14L9 12l10-7Z" fill="currentColor" />
    <path d="M5 5v14" />
  </Svg>
);

export const IconeVolume = (p) => (
  <Svg {...p}>
    <path d="M11 5 6 9H3v6h3l5 4V5Z" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7" />
    <path d="M18.5 5.5a9 9 0 0 1 0 13" />
  </Svg>
);

export const IconeCadeado = (p) => (
  <Svg {...p}>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </Svg>
);

export const IconeCamera = (p) => (
  <Svg {...p}>
    <path d="M4 8h3l2-3h6l2 3h3v11H4V8Z" />
    <circle cx="12" cy="13" r="3.5" />
  </Svg>
);

export const IconeBusca = (p) => (
  <Svg {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m20 20-4.2-4.2" />
  </Svg>
);

export const IconeGlobo = (p) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M3.5 12h17" />
    <path d="M12 3.5c2.5 2.6 3.5 5.4 3.5 8.5s-1 5.9-3.5 8.5c-2.5-2.6-3.5-5.4-3.5-8.5s1-5.9 3.5-8.5Z" />
  </Svg>
);

export const IconeApp = (p) => (
  <Svg {...p}>
    <rect x="4" y="4" width="7" height="7" rx="1.5" />
    <rect x="13" y="4" width="7" height="7" rx="1.5" />
    <rect x="4" y="13" width="7" height="7" rx="1.5" />
    <rect x="13" y="13" width="7" height="7" rx="1.5" />
  </Svg>
);

export const IconeEditar = (p) => (
  <Svg {...p}>
    <path d="M4 20h4L19 9l-4-4L4 16v4Z" />
    <path d="m13.5 6.5 4 4" />
  </Svg>
);

export const IconeEngrenagem = (p) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
  </Svg>
);

export const IconeTv = (p) => (
  <Svg {...p}>
    <rect x="3" y="5" width="18" height="12" rx="2" />
    <path d="M8 21h8" />
    <path d="m9 2 3 3 3-3" />
  </Svg>
);

export const IconeMicrofone = (p) => (
  <Svg {...p}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0" />
    <path d="M12 17.5V21" />
  </Svg>
);

export const IconeMicrofoneMudo = (p) => (
  <Svg {...p}>
    <path d="M15 9.3V6a3 3 0 0 0-5.7-1.3" />
    <path d="M9 9v2a3 3 0 0 0 4.9 2.3" />
    <path d="M5.5 11a6.5 6.5 0 0 0 10.6 5" />
    <path d="M18.4 12.4c.07-.45.1-.9.1-1.4" />
    <path d="M12 17.5V21" />
    <path d="m3 3 18 18" />
  </Svg>
);

// aba Início: um painel com quatro blocos
export const IconeVisao = (p) => (
  <Svg {...p}>
    <rect x="4" y="4" width="7" height="7" rx="2" />
    <rect x="13" y="4" width="7" height="7" rx="2" />
    <rect x="4" y="13" width="7" height="7" rx="2" />
    <rect x="13" y="13" width="7" height="7" rx="2" />
  </Svg>
);

export const IconeTarefa = (p) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="m8.5 12.2 2.4 2.4 4.6-5" />
  </Svg>
);

export const IconeAdicionar = (p) => (
  <Svg {...p}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
);

// clima
export const IconeSol = (p) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" />
  </Svg>
);

export const IconeNuvem = (p) => (
  <Svg {...p}>
    <path d="M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 9.6 4.25 4.25 0 0 0 7 18Z" />
  </Svg>
);

export const IconeSolNuvem = (p) => (
  <Svg {...p}>
    <path d="M8.5 4.5v1.3M3.8 9.2h1.3M5.2 5.9l.9.9M12 6.4a3.6 3.6 0 0 0-6.3 3.2" />
    <path d="M9 19h8.5a3.5 3.5 0 0 0 .5-6.96 5 5 0 0 0-9.6-1.3A3.75 3.75 0 0 0 9 19Z" />
  </Svg>
);

export const IconeChuva = (p) => (
  <Svg {...p}>
    <path d="M7 15h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 6.6 4.25 4.25 0 0 0 7 15Z" />
    <path d="m9 18-1 2.5M13 18l-1 2.5M17 18l-1 2.5" />
  </Svg>
);

export const IconeTempestade = (p) => (
  <Svg {...p}>
    <path d="M7 15h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 6.6 4.25 4.25 0 0 0 7 15Z" />
    <path d="m12.5 15-2 3.5h3l-2 3.5" />
  </Svg>
);

export const IconeNeblina = (p) => (
  <Svg {...p}>
    <path d="M4 10h16M6 14h12M8 18h8M7 6h10" />
  </Svg>
);

export const IconeCalendario = (p) => (
  <Svg {...p}>
    <rect x="4" y="5" width="16" height="15" rx="3" />
    <path d="M4 10h16M9 3v4M15 3v4" />
  </Svg>
);

export const IconeRepetir = (p) => (
  <Svg {...p}>
    <path d="M4 12a7 7 0 0 1 12-4.9L18 9" />
    <path d="M18 4v5h-5" />
    <path d="M20 12a7 7 0 0 1-12 4.9L6 15" />
    <path d="M6 20v-5h5" />
  </Svg>
);
