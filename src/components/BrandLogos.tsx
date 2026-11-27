"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

/**
 * Logos officiels : écusson « Police Municipale » et « le cnfpt ».
 *
 * Par défaut, les logos sont rendus en vectoriel (SVG). Pour afficher les fichiers
 * d'origine à la place, il suffit de déposer ces deux fichiers dans `public/logos/` :
 *   - public/logos/police-municipale.png
 *   - public/logos/cnfpt.png
 * Ils sont détectés automatiquement (aucune modification de code nécessaire).
 */

const POLICE_RATIO = 0.8; // largeur / hauteur (écusson)
const CNFPT_RATIO = 1.251;

/* ------------------------------------------------------------------ */
/* Écusson Police Municipale (vectoriel)                               */
/* ------------------------------------------------------------------ */

const OUTER = "M5 16 Q100 3 195 16 L195 140 C195 186 148 222 100 246 C52 222 5 186 5 140 Z";
const RIM = "M12 22 Q100 11 188 22 L189 140 C189 182 146 216 100 241 C54 216 11 182 11 140 Z";
const INNER = "M17 26 Q100 17 183 26 L183 138 C183 180 140 214 100 236 C60 214 17 180 17 138 Z";
const FLAG = "M87 198 H113 V219 L100 227 L87 219 Z";

function buildLaurel() {
  const P0 = [76, 198];
  const P1 = [20, 172];
  const P2 = [30, 104];
  const count = 9;
  const leaves: { x: number; y: number; rot: number; s: number }[] = [];
  for (let i = 0; i < count; i++) {
    const t = 0.05 + (i / (count - 1)) * 0.9;
    const u = 1 - t;
    const x = u * u * P0[0] + 2 * u * t * P1[0] + t * t * P2[0];
    const y = u * u * P0[1] + 2 * u * t * P1[1] + t * t * P2[1];
    const dx = 2 * u * (P1[0] - P0[0]) + 2 * t * (P2[0] - P1[0]);
    const dy = 2 * u * (P1[1] - P0[1]) + 2 * t * (P2[1] - P1[1]);
    const base = (Math.atan2(dx, -dy) * 180) / Math.PI;
    const s = 1.05 - t * 0.2;
    const r = (n: number) => Number(n.toFixed(2));
    leaves.push({ x: r(x), y: r(y), rot: r(base - 40), s: r(s) });
    leaves.push({ x: r(x), y: r(y), rot: r(base + 36), s: r(s) });
  }
  return leaves;
}

const LAUREL = buildLaurel();
const LEAF = "M0 0 C3.2 -2.6 3.4 -8.4 0 -12.5 C-3.4 -8.4 -3.2 -2.6 0 0Z";

export function PoliceBadgeSvg({ className, sheen = false }: { className?: string; sheen?: boolean }) {
  const uid = useId().replace(/:/g, "");
  const bg = `${uid}-bg`;
  const hex = `${uid}-hex`;
  const inner = `${uid}-inner`;
  const flag = `${uid}-flag`;
  const shine = `${uid}-shine`;
  const cream = "#ece9df";

  return (
    <svg viewBox="0 0 200 250" className={className} role="img" aria-label="Écusson Police Municipale" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id={bg} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2b4b88" />
          <stop offset="1" stopColor="#14284f" />
        </linearGradient>
        <pattern id={hex} width="11" height="19" patternUnits="userSpaceOnUse">
          <path d="M5.5 0 L11 3.17 L11 9.52 L5.5 12.7 L0 9.52 L0 3.17Z" fill="rgba(255,255,255,.035)" stroke="rgba(255,255,255,.12)" strokeWidth=".7" />
          <path d="M0 9.5 L5.5 12.7 L5.5 19" fill="none" stroke="rgba(255,255,255,.12)" strokeWidth=".7" />
          <path d="M11 9.5 L5.5 12.7" fill="none" stroke="rgba(255,255,255,.12)" strokeWidth=".7" />
        </pattern>
        <clipPath id={inner}>
          <path d={INNER} />
        </clipPath>
        <clipPath id={flag}>
          <path d={FLAG} />
        </clipPath>
        <linearGradient id={shine} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset=".5" stopColor="#fff" stopOpacity=".42" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>

      <path d={OUTER} fill="#13264b" stroke="#0a1730" strokeWidth="1.6" strokeLinejoin="round" />
      <path d={RIM} fill="none" stroke={cream} strokeWidth="4.6" strokeLinejoin="round" />
      <path d={INNER} fill={`url(#${bg})`} />

      <g clipPath={`url(#${inner})`}>
        <rect x="10" y="95" width="180" height="150" fill={`url(#${hex})`} />

        <g fill={cream} stroke="#0b1a38" strokeWidth=".35">
          {LAUREL.map((l, i) => (
            <path key={`l${i}`} d={LEAF} transform={`translate(${l.x} ${l.y}) rotate(${l.rot}) scale(${l.s})`} />
          ))}
          <g transform="translate(200 0) scale(-1 1)">
            {LAUREL.map((l, i) => (
              <path key={`r${i}`} d={LEAF} transform={`translate(${l.x} ${l.y}) rotate(${l.rot}) scale(${l.s})`} />
            ))}
          </g>
        </g>
        <path d="M76 198 Q20 172 30 104" fill="none" stroke={cream} strokeWidth="1.1" />
        <path d="M124 198 Q180 172 170 104" fill="none" stroke={cream} strokeWidth="1.1" />

        <g fill={cream} stroke="#0b1a38" strokeWidth=".8" paintOrder="stroke" fontFamily="Georgia, 'Times New Roman', serif" fontWeight="700" textAnchor="middle">
          <text x="80" y="147" fontSize="64">R</text>
          <text x="123" y="172" fontSize="64">F</text>
        </g>

        {sheen && <rect className="badge-sheen" x="0" y="0" width="70" height="250" fill={`url(#${shine})`} />}
      </g>

      <g fill={cream} stroke="#0b1a38" strokeWidth=".9" paintOrder="stroke" strokeLinejoin="round" textAnchor="middle" fontFamily="var(--font-jakarta), 'Arial Black', Arial, sans-serif" fontWeight="800">
        <text x="100" y="60" fontSize="33" textLength="116" lengthAdjust="spacingAndGlyphs">POLICE</text>
        <text x="100" y="81" fontSize="19" textLength="140" lengthAdjust="spacingAndGlyphs">MUNICIPALE</text>
      </g>
      <path d="M27 92 Q100 85 173 92" fill="none" stroke={cream} strokeWidth="2.6" strokeLinecap="round" />

      <g clipPath={`url(#${flag})`}>
        <rect x="87" y="198" width="8.7" height="30" fill="#2450a8" />
        <rect x="95.7" y="198" width="8.6" height="30" fill="#f4f2ea" />
        <rect x="104.3" y="198" width="8.7" height="30" fill="#e23a3a" />
      </g>
      <path d={FLAG} fill="none" stroke={cream} strokeWidth=".9" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Logo « le cnfpt » (vectoriel)                                        */
/* ------------------------------------------------------------------ */

function ScriptStrokes({ stroke }: { stroke: string }) {
  return (
    <g fill="none" stroke={stroke} strokeWidth="66" strokeLinecap="round" strokeLinejoin="round">
      <path d="M318 468 C170 520 40 690 30 860 C25 1005 140 1085 290 1078 C405 1072 485 1012 527 972 C625 885 705 790 772 768 C802 772 802 870 790 946" />
      <path d="M815 800 C850 752 905 733 935 748 C965 765 978 825 992 905" />
      <path d="M1068 1520 C1088 1385 1110 1250 1130 1095 C1168 885 1222 640 1292 420 C1352 245 1420 108 1490 62 C1535 50 1525 185 1482 305 C1420 480 1340 622 1232 742 C1172 810 1122 850 1104 852" />
      <path d="M958 1186 C1200 1172 1500 1132 1730 1092" />
      <path d="M1402 820 C1362 1050 1302 1380 1252 1700" />
      <path d="M1455 788 C1565 772 1622 802 1600 862 C1570 930 1500 940 1432 936" />
      <path d="M1822 322 C1838 452 1752 602 1702 762 C1692 882 1792 962 1882 1032 C1992 1092 2082 1112 2150 1106" />
      <path d="M1818 682 C1950 662 2050 652 2102 670" />
    </g>
  );
}

export function CnfptLogoSvg({ className }: { className?: string }) {
  const uid = useId().replace(/:/g, "");
  const bar = `${uid}-bar`;
  return (
    <svg viewBox="0 0 2156 1723" className={className} role="img" aria-label="Le CNFPT" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <clipPath id={bar}>
          <rect x="527" y="0" width="385" height="1530" />
        </clipPath>
      </defs>
      <ScriptStrokes stroke="#4b4b4b" />
      <rect x="527" y="0" width="385" height="1530" fill="#00007f" />
      <g clipPath={`url(#${bar})`}>
        <ScriptStrokes stroke="#ffffff" />
      </g>
      <g fill="none" stroke="#ffffff" strokeWidth="44" strokeLinecap="round" strokeLinejoin="round">
        <path d="M690 175 C640 300 592 450 590 560 C590 600 600 620 607 628" />
        <path d="M640 632 C700 612 780 562 830 532 C842 502 802 490 762 506 C722 526 706 578 742 602 C802 622 872 602 912 574" />
      </g>
      <rect x="1500" y="1233" width="137" height="139" fill="#00007f" />
      <rect x="1637" y="1233" width="138" height="139" fill="#ffffff" stroke="#d6d9df" strokeWidth="4" />
      <rect x="1775" y="1233" width="139" height="139" fill="#ff4560" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Remplacement automatique par les fichiers d'origine                 */
/* ------------------------------------------------------------------ */

function BrandImage({ src, alt, width, height, fallback }: { src: string; alt: string; width: number; height: number; fallback: ReactNode }) {
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (el && el.complete && el.naturalWidth === 0) setFailed(true);
  }, []);

  return (
    <span className="inline-flex shrink-0 items-center justify-center" style={{ width, height }}>
      {failed ? (
        fallback
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img ref={ref} src={src} alt={alt} onError={() => setFailed(true)} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
      )}
    </span>
  );
}

export function PoliceBadge({ height = 48, sheen = false, className = "" }: { height?: number; sheen?: boolean; className?: string }) {
  return (
    <span className={`inline-flex ${className}`}>
      <BrandImage
        src="/logos/police-municipale.png"
        alt="Écusson Police Municipale"
        width={Math.round(height * POLICE_RATIO)}
        height={height}
        fallback={<PoliceBadgeSvg sheen={sheen} className="h-full w-full drop-shadow-[0_5px_8px_rgba(0,10,40,.35)]" />}
      />
    </span>
  );
}

export function CnfptLogo({ height = 36, className = "" }: { height?: number; className?: string }) {
  return (
    <span className={`inline-flex ${className}`}>
      <BrandImage
        src="/logos/cnfpt.png"
        alt="Logo CNFPT"
        width={Math.round(height * CNFPT_RATIO)}
        height={height}
        fallback={<CnfptLogoSvg className="h-full w-full" />}
      />
    </span>
  );
}

/** Pastille blanche regroupant les deux logos (lisible sur fond sombre). */
export function LogoPlate({ badgeHeight = 40, cnfptHeight = 30, className = "" }: { badgeHeight?: number; cnfptHeight?: number; className?: string }) {
  return (
    <div className={`logo-plate inline-flex items-center gap-3 rounded-2xl bg-white px-3.5 py-2 ${className}`}>
      <PoliceBadge height={badgeHeight} />
      <span className="h-8 w-px bg-slate-200" aria-hidden="true" />
      <CnfptLogo height={cnfptHeight} />
    </div>
  );
}
