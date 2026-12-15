/** BTTC wordmark: heavy geometric letters in red with a short accent bar. */
export default function Logo({ className = "h-8", light = false }: { className?: string; light?: boolean }) {
  const ink = light ? "#ffffff" : "#b91c1c";
  return (
    <svg viewBox="0 0 132 40" className={className} role="img" aria-label="BTTC">
      <text
        x="0" y="29" fill={ink}
        style={{ font: "800 30px var(--font-geist-sans), Arial, sans-serif", letterSpacing: "4px" }}
      >
        BTTC
      </text>
      <rect x="1" y="35" width="22" height="4" rx="2" fill={light ? "#fecaca" : "#ef4444"} />
    </svg>
  );
}
