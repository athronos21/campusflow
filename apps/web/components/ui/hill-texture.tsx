export default function HillTexture() {
  return (
    <svg
      className="absolute inset-0 h-full w-full hidden sm:block"
      viewBox="0 0 1440 400"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <g fill="none" stroke="currentColor" strokeWidth="1.5" className="text-foreground">
        <path d="M0,320 C180,260 320,300 520,250 C720,200 860,280 1080,230 C1240,195 1360,240 1440,210 L1440,400 L0,400 Z" opacity="0.5" />
        <path d="M0,350 C200,310 380,340 600,300 C820,260 980,330 1200,290 C1320,270 1400,300 1440,285 L1440,400 L0,400 Z" opacity="0.35" />
        <path d="M0,280 C160,230 340,270 540,220 C740,175 900,250 1120,205 C1280,175 1380,215 1440,195" opacity="0.4" />
        <path d="M0,240 C200,200 420,235 640,195 C860,158 1040,220 1260,185 C1350,170 1410,195 1440,182" opacity="0.3" />
      </g>
    </svg>
  );
}
