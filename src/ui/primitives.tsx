import type { LucideIcon } from 'lucide-react';
import { Tooltip as RadixTooltip } from 'radix-ui';
import { type ButtonHTMLAttributes, forwardRef, type ReactNode } from 'react';

/** Join class names. */
export function cx(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(' ');
}

/** Lucide icon defaults: 1.5 px stroke; 18 px in bars, 16 px in menus. */
export const ICON_BAR = { size: 18, strokeWidth: 1.5, 'aria-hidden': true } as const;
export const ICON_MENU = { size: 16, strokeWidth: 1.5, 'aria-hidden': true } as const;

type Variant = 'primary' | 'quiet' | 'text' | 'outline';

const VARIANTS: Record<Variant, string> = {
  primary:
    'bg-primary text-on-primary hover:opacity-92 active:opacity-85 shadow-1 forced-colors:border forced-colors:border-[ButtonText]',
  quiet: 'text-ink hover:bg-wash active:bg-wash',
  outline: 'text-ink border border-line hover:bg-wash hover:border-line-strong',
  text: 'text-ink underline decoration-accent decoration-2 underline-offset-[6px] hover:decoration-accent-text px-0!',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  icon?: LucideIcon;
}

/** A text button. One `primary` button per screen (SPEC 6.1). */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'quiet', icon: Icon, className, children, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cx(
        'inline-flex h-8 shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-sm px-3 font-medium text-menu',
        'transition-[background-color,opacity,border-color,text-decoration-color] transition-quick',
        'disabled:pointer-events-none disabled:opacity-45 max-sm:h-10',
        VARIANTS[variant],
        className,
      )}
      {...rest}
    >
      {Icon ? <Icon {...ICON_MENU} /> : null}
      {children}
    </button>
  );
});

/** Keyboard key, for tooltips and the shortcut list. */
export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-xs border border-current/25 px-1 font-ui text-tiny tabular">
      {children}
    </kbd>
  );
}

interface TooltipProps {
  label: string;
  shortcut?: string;
  side?: 'top' | 'bottom' | 'left' | 'right';
  children: ReactNode;
}

/** A localized tooltip that also shows the shortcut key (SPEC 6.1 rule 5). */
export function Tooltip({ label, shortcut, side = 'bottom', children }: TooltipProps) {
  return (
    <RadixTooltip.Root>
      <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
      <RadixTooltip.Portal>
        <RadixTooltip.Content
          side={side}
          sideOffset={6}
          className="z-50 flex items-center gap-2 rounded-xs bg-ink px-2 py-1 text-meta text-page shadow-2 animate-popover forced-colors:border"
        >
          {label}
          {shortcut ? <Kbd>{shortcut}</Kbd> : null}
        </RadixTooltip.Content>
      </RadixTooltip.Portal>
    </RadixTooltip.Root>
  );
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: LucideIcon;
  label: string;
  shortcut?: string;
  active?: boolean;
  tooltipSide?: 'top' | 'bottom' | 'left' | 'right';
  iconSize?: number;
}

/** An icon-only button with a tooltip and an accessible label. 32 px, 40 px below 640 px. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon: Icon, label, shortcut, active, tooltipSide, className, iconSize = 18, type = 'button', ...rest },
  ref,
) {
  return (
    <Tooltip label={label} shortcut={shortcut} side={tooltipSide}>
      <button
        ref={ref}
        type={type}
        aria-label={label}
        className={cx(
          'inline-flex size-8 shrink-0 items-center justify-center rounded-sm text-ink max-sm:size-10',
          'transition-[background-color,color] transition-quick hover:bg-wash',
          'disabled:pointer-events-none disabled:opacity-45',
          active && 'bg-wash',
          className,
        )}
        {...rest}
      >
        <Icon size={iconSize} strokeWidth={1.5} aria-hidden />
      </button>
    </Tooltip>
  );
});

/** Visually hidden text for screen readers. */
export function VisuallyHidden({ children }: { children: ReactNode }) {
  return <span className="sr-only">{children}</span>;
}
