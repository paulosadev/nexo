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
      <path d="M84 8 H172 V30 a16 16 0 0 1 -16 16 H100 a16 16 0 0 1 -16 -16 Z" fill="#9bcbff" />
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
