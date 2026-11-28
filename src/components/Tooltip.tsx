import React, { useState } from 'react';

export interface TooltipProps {
  label: string;
  shortcut?: string;
  description?: string;
  placement?: 'top' | 'bottom';
  children: React.ReactNode;
  className?: string;
}

/**
 * High-clarity hover tooltip that presents:
 * 1. What the button does (actionable description)
 * 2. The exact keyboard shortcut (e.g. N, Space, C, F, Q, /)
 */
export const Tooltip: React.FC<TooltipProps> = ({
  label,
  shortcut,
  description,
  placement = 'top',
  children,
  className = '',
}) => {
  const [isVisible, setIsVisible] = useState(false);

  return (
    <div
      className={`tooltip-wrapper ${className}`}
      onMouseEnter={() => setIsVisible(true)}
      onMouseLeave={() => setIsVisible(false)}
      onFocus={() => setIsVisible(true)}
      onBlur={() => setIsVisible(false)}
    >
      {children}
      {isVisible && (
        <div
          role="tooltip"
          className={`action-tooltip tooltip-${placement}`}
        >
          <div className="tooltip-header">
            <span className="tooltip-title">{label}</span>
            {shortcut && <kbd className="tooltip-kbd">{shortcut}</kbd>}
          </div>
          {description && <div className="tooltip-desc">{description}</div>}
        </div>
      )}
    </div>
  );
};
