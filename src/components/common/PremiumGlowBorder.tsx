import React from 'react';

export interface PremiumGlowBorderProps {
  children: React.ReactNode;
  className?: string;
  innerClassName?: string;
  borderRadius?: string;
  intensity?: 'subtle' | 'medium' | 'cinematic';
  as?: React.ElementType;
}

// Continuous 360-degree dual-beam orbital gradient:
// Replaces former narrow sliver with dead zones (transparent 275deg) with continuous
// 360-degree dual-beam orbital coverage across all 4 edges (top, right, bottom, left).
const BEAM_GRADIENT =
  'conic-gradient(from 0deg, rgba(147, 197, 253, 0.95) 0deg, rgba(99, 102, 241, 0.85) 30deg, rgba(168, 85, 247, 0.35) 75deg, rgba(139, 92, 246, 0.2) 90deg, rgba(168, 85, 247, 0.35) 105deg, rgba(99, 102, 241, 0.85) 150deg, rgba(147, 197, 253, 0.95) 180deg, rgba(99, 102, 241, 0.85) 210deg, rgba(168, 85, 247, 0.35) 255deg, rgba(139, 92, 246, 0.2) 270deg, rgba(168, 85, 247, 0.35) 285deg, rgba(99, 102, 241, 0.85) 330deg, rgba(147, 197, 253, 0.95) 360deg)';

export const PremiumGlowBorder: React.FC<PremiumGlowBorderProps> = ({
  children,
  className = '',
  innerClassName = '',
  borderRadius = 'rounded-2xl',
  intensity = 'subtle',
  as: Component = 'div',
}) => {
  // Intensity opacity maps
  const opacityMap = {
    subtle: 'opacity-70 group-hover:opacity-90',
    medium: 'opacity-85 group-hover:opacity-100',
    cinematic: 'opacity-95 group-hover:opacity-100',
  };

  return (
    <Component
      className={`relative p-[1.5px] overflow-hidden group border border-white/10 ${borderRadius} ${className}`}
    >
      {/* Masked Border Track: Conic orbital beam strictly restricted to 1.5px perimeter boundary */}
      <div
        aria-hidden="true"
        className={`absolute inset-0 pointer-events-none p-[1.5px] ${borderRadius}`}
        style={{
          mask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          maskComposite: 'exclude',
          WebkitMaskComposite: 'xor',
        }}
      >
        <div
          className={`absolute inset-[-150%] animate-rotate-glow motion-reduce:animate-none pointer-events-none transition-opacity duration-700 ${opacityMap[intensity]}`}
          style={{
            background: BEAM_GRADIENT,
            willChange: 'transform',
          }}
        />
      </div>

      {/* Surface Content Inner Container */}
      <div
        className={`relative z-10 w-full h-full overflow-hidden ${borderRadius} ${innerClassName}`}
      >
        {children}
      </div>
    </Component>
  );
};
