import React from 'react';
import HillTexture from './hill-texture';

export interface DigitalBateHeroProps {
  variant: 'dawn' | 'canopy';
  includeHillTexture?: boolean;
  includeAmbientGlows?: boolean;
  children: React.ReactNode;
  className?: string;
}

export function DigitalBateHero({
  variant,
  includeHillTexture = true,
  includeAmbientGlows = true,
  children,
  className = '',
}: DigitalBateHeroProps) {
  const bgClass = variant === 'dawn' ? 'bg-dawn' : 'bg-canopy';

  return (
    <section className={`${bgClass} grain relative overflow-hidden ${className}`}>
      {includeAmbientGlows && (
        <>
          <div className="ambient-glow-ochre absolute -top-24 -right-24 h-[28rem] w-[28rem] rounded-full blur-3xl" />
          <div className="ambient-glow-sage absolute -bottom-32 -left-24 h-[26rem] w-[26rem] rounded-full blur-3xl" />
        </>
      )}
      {includeHillTexture && <HillTexture />}
      <div className="relative z-10">{children}</div>
    </section>
  );
}
