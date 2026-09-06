import React from 'react';
import { Minus, Square, Copy, X } from 'lucide-react';
import { RoninLogo } from '../common/RoninLogo';
import { useWindowRibbon } from '../../hooks/useWindowRibbon';
import { useReducedMotion } from '../../animation/hooks/useReducedMotion';

export interface RoninWindowRibbonProps {
  /** Optional delay before hiding in ms (default 800ms) */
  hideDelayMs?: number;
}

export const RoninWindowRibbon: React.FC<RoninWindowRibbonProps> = ({ hideDelayMs = 800 }) => {
  const reducedMotion = useReducedMotion();
  const {
    isVisible,
    isMaximized,
    isSuppressed,
    revealRibbon,
    handleMinimize,
    handleToggleMaximize,
    handleClose,
    handleStartDragging,
    handleFocus,
    handleBlur,
    handlePointerEnter,
    handlePointerLeave,
  } = useWindowRibbon({ hideDelayMs });

  // Suppressed completely in fullscreen or cinema routes
  if (isSuppressed) {
    return null;
  }

  return (
    <>
      {/* 
        Top-Edge Invisible Activation Sensor (approx 6px / h-1.5)
        Placed at z-[45] so it sits above Navbar (z-40) but below PiP (z-50).
        Disabled when ribbon is revealed or when suppressed.
      */}
      <div
        onPointerEnter={revealRibbon}
        onPointerOver={revealRibbon}
        onMouseEnter={revealRibbon}
        onMouseOver={revealRibbon}
        onMouseMove={revealRibbon}
        className={`fixed top-0 left-0 right-0 h-1.5 z-[45] bg-transparent ${
          isVisible ? 'pointer-events-none' : 'pointer-events-auto'
        }`}
        aria-hidden="true"
      />

      {/* 
        Custom Frameless Window Ribbon
        Overlays at z-[45] without displacing Navbar or document layout.
      */}
      <header
        role="region"
        aria-label="Window Controls"
        onPointerEnter={handlePointerEnter}
        onPointerOver={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        onMouseEnter={handlePointerEnter}
        onMouseOver={handlePointerEnter}
        onMouseLeave={handlePointerLeave}
        onFocus={handleFocus}
        onBlur={handleBlur}
        className={`fixed top-0 left-0 right-0 h-8 z-[45] flex items-center justify-between bg-[#0e1019]/95 backdrop-blur-md border-b border-white/[0.08] shadow-md shadow-black/40 ${
          reducedMotion ? 'transition-none' : 'transition-[transform,opacity] duration-150 ease-out'
        } ${
          isVisible
            ? 'translate-y-0 opacity-100 pointer-events-auto'
            : '-translate-y-full opacity-0 pointer-events-none'
        }`}
      >
        {/* Left Section: Branding & Drag Area */}
        <div
          data-tauri-drag-region
          onPointerDown={handleStartDragging}
          onDoubleClick={handleToggleMaximize}
          className="flex items-center gap-2 pl-3 pr-2 h-full cursor-default select-none shrink-0"
        >
          <RoninLogo size={16} showText={false} />
          <span className="text-[11px] font-bold font-display tracking-tight text-slate-300">
            Ronin<span className="text-brand-400">PLEX</span>
          </span>
        </div>

        {/* Center Section: Expansive Window Drag Region */}
        <div
          data-tauri-drag-region
          onPointerDown={handleStartDragging}
          onDoubleClick={handleToggleMaximize}
          className="flex-1 h-full cursor-default select-none"
          title="Drag to move window • Double-click to toggle maximize"
        />

        {/* Right Section: Native Windows Caption Controls */}
        <div
          data-tauri-drag-region="false"
          className="flex items-center h-full shrink-0 select-none pointer-events-auto"
        >
          {/* Minimize Button */}
          <button
            type="button"
            onClick={handleMinimize}
            aria-label="Minimize Window"
            title="Minimize"
            className="w-11 h-8 flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 active:bg-white/20 transition-colors focus-visible:ring-1 focus-visible:ring-brand-400 focus-visible:outline-none cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>

          {/* Maximize / Restore Button */}
          <button
            type="button"
            onClick={handleToggleMaximize}
            aria-label={isMaximized ? 'Restore Window' : 'Maximize Window'}
            title={isMaximized ? 'Restore' : 'Maximize'}
            className="w-11 h-8 flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 active:bg-white/20 transition-colors focus-visible:ring-1 focus-visible:ring-brand-400 focus-visible:outline-none cursor-pointer"
          >
            {isMaximized ? (
              <Copy className="w-3 h-3" />
            ) : (
              <Square className="w-3 h-3" />
            )}
          </button>

          {/* Close Button with Windows Destructive Red Hover */}
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close Window"
            title="Close"
            className="w-11 h-8 flex items-center justify-center text-slate-400 hover:text-white hover:bg-red-600 active:bg-red-700 transition-colors focus-visible:ring-1 focus-visible:ring-red-400 focus-visible:outline-none cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>
    </>
  );
};
export default RoninWindowRibbon;
