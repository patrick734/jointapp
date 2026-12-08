import { SITE } from "@/config/site";

/** The Jointly mark: two linked rings, one cyan and one rose, for money held together. Drawn on a 64 grid; the cut-out
 *  uses the panel colour so the rings read as linked. */
export const CYAN = "#22D3EE";
export const ROSE = "#FB7185";
export const CUT = "#0A0D10";
export const MARK: [string, string][] = [
  ["M23 16a16 16 0 1 1 0 32a16 16 0 1 1 0 -32zm0 6a10 10 0 1 0 0 20a10 10 0 1 0 0 -20z", CYAN],
  ["M41 14a18 18 0 1 1 0 36a18 18 0 1 1 0 -36zm0 10a8 8 0 1 0 0 16a8 8 0 1 0 0 -16z", CUT],
  ["M41 16a16 16 0 1 1 0 32a16 16 0 1 1 0 -32zm0 6a10 10 0 1 0 0 20a10 10 0 1 0 0 -20z", ROSE],
  ["M30.111 17.667A16 16 0 0 1 37.333 24.89A8 8 0 0 0 33 32A10 10 0 0 0 25.778 22.394A18 18 0 0 1 30.111 17.667z", CYAN],
];

export function LogoMark({ size = 32, glow = false }: { size?: number; glow?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" style={glow ? { filter: "drop-shadow(0 0 10px rgba(34,211,238,0.35))" } : undefined}>
      {MARK.map(([d, fill], i) => (
        <path key={i} d={d} fill={fill} />
      ))}
    </svg>
  );
}

/** The brand name as a logo, in cyan. */
export function Wordmark({ className = "" }: { className?: string }) {
  return <span className={`font-semibold tracking-tight text-gold ${className}`}>{SITE.brand.name}</span>;
}
