import React, { cloneElement, isValidElement, useId, useState } from 'react';

export interface TooltipProps {
  label: string;
  shortcut?: string;
  description?: string;
  placement?: 'top' | 'bottom';
  children: React.ReactNode;
  className?: string;
}

function hasTextContent(node: React.ReactNode): boolean {
  return React.Children.toArray(node).some((child) => {
    if (typeof child === 'string') return child.trim().length > 0;
    if (typeof child === 'number') return true;
    if (isValidElement<{ children?: React.ReactNode }>(child)) {
      return hasTextContent(child.props.children);
    }
    return false;
  });
}

/**
 * ux-icon-button-labels: accessibility props for the tooltip trigger.
 * Links the tooltip via aria-describedby and names icon-only controls.
 */
export function tooltipTriggerA11yProps(
  childProps: Record<string, unknown>,
  label: string,
  tooltipId: string,
  visible: boolean,
): Record<string, string> {
  const extra: Record<string, string> = {};
  if (visible) {
    const existing = childProps['aria-describedby'];
    extra['aria-describedby'] =
      typeof existing === 'string' && existing ? `${existing} ${tooltipId}` : tooltipId;
  }
  if (
    !childProps['aria-label'] &&
    !childProps['aria-labelledby'] &&
    !hasTextContent(childProps.children as React.ReactNode)
  ) {
    extra['aria-label'] = label;
  }
  return extra;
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
  const tooltipId = useId();

  const trigger = isValidElement<Record<string, unknown>>(children)
    ? cloneElement(
        children,
        tooltipTriggerA11yProps(children.props, label, tooltipId, isVisible),
      )
    : children;

  return (
    <div
      className={`tooltip-wrapper ${className}`}
      onMouseEnter={() => setIsVisible(true)}
      onMouseLeave={() => setIsVisible(false)}
      onFocus={() => setIsVisible(true)}
      onBlur={() => setIsVisible(false)}
    >
      {trigger}
      {isVisible && (
        <div
          id={tooltipId}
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
