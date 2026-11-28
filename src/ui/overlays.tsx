import { ChevronRight, X } from 'lucide-react';
import { AlertDialog, DropdownMenu, Dialog as RadixDialog } from 'radix-ui';
import { type ComponentPropsWithoutRef, forwardRef, type ReactNode, useRef } from 'react';
import { cx, ICON_MENU, IconButton } from './primitives';

/* Dialog ------------------------------------------------------------------ */

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  closeLabel: string;
  width?: 'sm' | 'md';
}

const overlayClass =
  'fixed inset-0 z-40 bg-[rgb(var(--shadow-rgb)/18%)] animate-overlay data-[state=closed]:pointer-events-none';
const surfaceClass =
  'fixed top-1/2 left-1/2 z-50 w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 rounded-md border border-line bg-paper text-dialog text-ink shadow-3 outline-none animate-dialog';

/** A modal dialog. Text is 16 px (SPEC 6.3). */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  closeLabel,
  width = 'sm',
}: DialogProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className={overlayClass} />
        <RadixDialog.Content
          className={cx(surfaceClass, width === 'sm' ? 'max-w-[440px]' : 'max-w-[560px]')}
          ref={contentRef}
          tabIndex={-1}
          onOpenAutoFocus={(event) => {
            // Focus the dialog, not the close button, so no tooltip opens and Esc closes the dialog.
            event.preventDefault();
            contentRef.current?.focus();
          }}
        >
          <div className="flex items-start justify-between gap-4 px-6 pt-6">
            <RadixDialog.Title className="font-display text-[22px] leading-7 font-medium text-ink">
              {title}
            </RadixDialog.Title>
            <RadixDialog.Close asChild>
              <IconButton icon={X} label={closeLabel} className="-mt-1 -mr-2" />
            </RadixDialog.Close>
          </div>
          {description ? (
            <RadixDialog.Description asChild>
              <div className="px-6 pt-2 text-muted">{description}</div>
            </RadixDialog.Description>
          ) : (
            <RadixDialog.Description className="sr-only">{title}</RadixDialog.Description>
          )}
          {children ? <div className="px-6 pt-4">{children}</div> : null}
          {footer ? (
            <div className="flex flex-wrap items-center justify-end gap-2 px-6 pt-6 pb-6">{footer}</div>
          ) : (
            <div className="h-6" />
          )}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

interface ConfirmProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
}

/** A confirmation dialog (alert dialog role). */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
}: ConfirmProps) {
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className={overlayClass} />
        <AlertDialog.Content className={cx(surfaceClass, 'max-w-[420px] p-6')}>
          <AlertDialog.Title className="font-display text-[22px] leading-7 font-medium text-ink">
            {title}
          </AlertDialog.Title>
          <AlertDialog.Description className="mt-2 text-muted text-pretty">{description}</AlertDialog.Description>
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <AlertDialog.Cancel className="inline-flex h-8 items-center rounded-sm px-3 font-medium text-ink text-menu transition-colors transition-quick hover:bg-wash max-sm:h-10">
              {cancelLabel}
            </AlertDialog.Cancel>
            <AlertDialog.Action
              onClick={onConfirm}
              className="inline-flex h-8 items-center rounded-sm bg-primary px-3 font-medium text-menu text-on-primary shadow-1 transition-opacity transition-quick hover:opacity-92 max-sm:h-10"
            >
              {confirmLabel}
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

/* Menu -------------------------------------------------------------------- */

export const Menu = DropdownMenu.Root;
export const MenuTrigger = DropdownMenu.Trigger;

export const MenuContent = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<typeof DropdownMenu.Content>>(
  function MenuContent({ className, sideOffset = 6, align = 'end', ...rest }, ref) {
    return (
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          ref={ref}
          sideOffset={sideOffset}
          align={align}
          collisionPadding={8}
          className={cx(
            'z-50 min-w-[200px] rounded-sm border border-line bg-paper p-1 text-ink text-menu shadow-3 animate-popover',
            className,
          )}
          {...rest}
        />
      </DropdownMenu.Portal>
    );
  },
);

interface MenuItemProps extends ComponentPropsWithoutRef<typeof DropdownMenu.Item> {
  icon?: typeof X;
  hint?: ReactNode;
}

const itemClass =
  'relative flex h-8 cursor-default select-none items-center gap-2.5 rounded-xs px-2 outline-none data-[disabled]:opacity-45 data-[highlighted]:bg-wash max-sm:h-10';

export function MenuItem({ icon: Icon, hint, children, className, ...rest }: MenuItemProps) {
  return (
    <DropdownMenu.Item className={cx(itemClass, className)} {...rest}>
      {Icon ? <Icon {...ICON_MENU} className="text-muted" /> : null}
      <span className="flex-1 truncate">{children}</span>
      {hint ? <span className="text-meta text-muted">{hint}</span> : null}
    </DropdownMenu.Item>
  );
}

export function MenuSeparator() {
  return <DropdownMenu.Separator className="mx-1 my-1 h-px bg-line" />;
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <DropdownMenu.Label className="px-2 pt-1.5 pb-1 text-meta text-muted">{children}</DropdownMenu.Label>;
}

export const MenuRadioGroup = DropdownMenu.RadioGroup;

export function MenuRadioItem({
  children,
  className,
  ...rest
}: ComponentPropsWithoutRef<typeof DropdownMenu.RadioItem>) {
  return (
    <DropdownMenu.RadioItem className={cx(itemClass, 'pl-7', className)} {...rest}>
      <DropdownMenu.ItemIndicator className="absolute left-2.5 flex items-center">
        <span className="size-1.5 rounded-full bg-accent" />
      </DropdownMenu.ItemIndicator>
      <span className="flex-1 truncate">{children}</span>
    </DropdownMenu.RadioItem>
  );
}

export const MenuSub = DropdownMenu.Sub;

type SubTriggerProps = ComponentPropsWithoutRef<typeof DropdownMenu.SubTrigger> & { icon?: typeof X };

export function MenuSubTrigger({ icon: Icon, children, className, ...rest }: SubTriggerProps) {
  return (
    <DropdownMenu.SubTrigger className={cx(itemClass, 'data-[state=open]:bg-wash', className)} {...rest}>
      {Icon ? <Icon {...ICON_MENU} className="text-muted" /> : null}
      <span className="flex-1 truncate">{children}</span>
      <ChevronRight {...ICON_MENU} className="text-muted" />
    </DropdownMenu.SubTrigger>
  );
}

export const MenuSubContent = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<typeof DropdownMenu.SubContent>>(
  function MenuSubContent({ className, ...rest }, ref) {
    return (
      <DropdownMenu.Portal>
        <DropdownMenu.SubContent
          ref={ref}
          collisionPadding={8}
          className={cx(
            'z-50 max-h-[min(420px,var(--radix-dropdown-menu-content-available-height))] min-w-[200px] overflow-y-auto rounded-sm border border-line bg-paper p-1 text-ink text-menu shadow-3 animate-popover',
            className,
          )}
          {...rest}
        />
      </DropdownMenu.Portal>
    );
  },
);
