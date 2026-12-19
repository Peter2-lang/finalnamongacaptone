import React from 'react';
import { usePrintLogos } from '../../hooks/usePrintLogos';
import { hasConfiguredLogos, logosAt, orderedEnabledLogos, type PrintLogoPosition } from '../../utils/printLogos';

/**
 * Logos for one side of an official print header. Shows the logos set by the administrator;
 * when none have been set yet, shows the document's built-in seal (`fallback`).
 */
export const PrintLogoSlot: React.FC<{ position: PrintLogoPosition; fallback?: React.ReactNode; sizeClass?: string; className?: string }> = ({ position, fallback = null, sizeClass = 'h-16 w-16', className = '' }) => {
  const logos = usePrintLogos();
  if (!hasConfiguredLogos(logos)) return <>{fallback}</>;
  const items = logosAt(logos, position);
  if (!items.length) return <div className={`${sizeClass} shrink-0`} aria-hidden="true" />;
  return (
    <div className={`flex shrink-0 items-center gap-2 ${className}`}>
      {items.map(logo => (
        <img key={logo.id} src={logo.imageUrl} alt={logo.name} className={`${sizeClass} object-contain`} crossOrigin={logo.imageUrl.startsWith('https://') ? 'anonymous' : undefined} />
      ))}
    </div>
  );
};

/** A centred row of every enabled logo (left → center → right), for stacked headers. */
export const PrintLogoRow: React.FC<{ fallback?: React.ReactNode; sizeClass?: string; className?: string }> = ({ fallback = null, sizeClass = 'h-12 w-12', className = '' }) => {
  const logos = usePrintLogos();
  if (!hasConfiguredLogos(logos)) return <>{fallback}</>;
  return (
    <div className={`flex items-center justify-center gap-3 ${className}`}>
      {orderedEnabledLogos(logos).map(logo => (
        <img key={logo.id} src={logo.imageUrl} alt={logo.name} className={`${sizeClass} object-contain`} crossOrigin={logo.imageUrl.startsWith('https://') ? 'anonymous' : undefined} />
      ))}
    </div>
  );
};
