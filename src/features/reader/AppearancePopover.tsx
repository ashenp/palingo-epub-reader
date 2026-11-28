import { ChevronDown, Minus, Plus } from 'lucide-react';
import { Popover, RadioGroup, Slider, Switch, ToggleGroup } from 'radix-ui';
import type { ReactNode } from 'react';
import type { ColumnChoice, FlowChoice, FontChoice, MarginChoice } from '../../engine/types';
import type { MessageId } from '../../i18n/messages/en';
import { useT } from '../../i18n/provider';
import { useResolvedTheme } from '../../settings/hooks';
import { FONT_SIZE, LINE_HEIGHT, type ResolvedTheme } from '../../settings/schema';
import { useSettings } from '../../settings/store';
import { Menu, MenuContent, MenuRadioGroup, MenuRadioItem, MenuTrigger } from '../../ui/overlays';
import { cx } from '../../ui/primitives';
import { useReader } from './reader-store';
import { trackMenu } from './TopBar';
import { returnFocusAfterKey } from './use-keys';

const THEMES: ResolvedTheme[] = ['paper', 'sepia', 'night', 'black'];
const FONTS: FontChoice[] = ['publisher', 'newsreader', 'literata', 'inter', 'serif', 'sans'];

/** A round theme swatch. `data-theme` makes it show that theme's tokens. */
function Swatch({ theme, label }: { theme: ResolvedTheme; label: string }) {
  return (
    <RadioGroup.Item
      value={theme}
      aria-label={label}
      title={label}
      // A 32 px target around a 28 px swatch; the 2 px gold ring sits in the gap.
      className="flex size-9 items-center justify-center rounded-full outline-offset-2 transition-shadow transition-quick data-[state=checked]:shadow-[inset_0_0_0_2px_var(--color-accent)] forced-colors:data-[state=checked]:outline-2 forced-colors:data-[state=checked]:outline-solid"
    >
      <span
        aria-hidden
        data-theme={theme}
        className="flex size-7 items-center justify-center rounded-full border border-line-strong bg-paper font-display text-[13px] text-body"
      >
        A
      </span>
    </RadioGroup.Item>
  );
}

function Row({
  label,
  children,
  note,
  action,
}: {
  label: string;
  children: ReactNode;
  note?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex min-h-5 items-center justify-between gap-3">
        <span className="text-meta text-muted">{label}</span>
        {action}
      </div>
      {children}
      {note ? <p className="text-meta text-muted text-pretty">{note}</p> : null}
    </div>
  );
}

interface SegmentedProps<T extends string> {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
  label: string;
}

function Segmented<T extends string>({ value, options, onChange, disabled, label }: SegmentedProps<T>) {
  return (
    <ToggleGroup.Root
      type="single"
      value={value}
      aria-label={label}
      disabled={disabled}
      onValueChange={(next) => {
        if (next) onChange(next as T);
      }}
      className="grid h-8 auto-cols-fr grid-flow-col rounded-sm border border-line p-0.5 max-sm:h-10"
    >
      {options.map((option) => (
        <ToggleGroup.Item
          key={option.value}
          value={option.value}
          className="rounded-xs px-2 text-meta text-ink transition-colors transition-quick hover:bg-wash data-[state=on]:bg-wash data-[state=on]:font-semibold disabled:opacity-45 disabled:hover:bg-transparent"
        >
          {option.label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}

function SwitchRow({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const id = `switch-${label.replace(/\W+/g, '-')}`;
  return (
    <div className="flex min-h-8 items-center justify-between gap-3">
      <label htmlFor={id} className={cx('text-menu text-ink', disabled && 'opacity-45')}>
        {label}
      </label>
      <Switch.Root
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
        className="relative h-5 w-9 shrink-0 rounded-full bg-line-strong transition-colors transition-quick data-[state=checked]:bg-primary disabled:opacity-45 forced-colors:border"
      >
        <Switch.Thumb className="block size-4 translate-x-0.5 rounded-full bg-paper shadow-1 transition-transform transition-quick data-[state=checked]:translate-x-[18px]" />
      </Switch.Root>
    </div>
  );
}

/** Appearance popover anchored to "Aa" (SPEC 6.6). Each change applies at once. */
export function AppearancePopover({ children }: { children: ReactNode }) {
  const { t, intl } = useT();
  const open = useReader((state) => state.appearanceOpen);
  const set = useReader((state) => state.set);
  const fixed = useReader((state) => state.metadata?.fixedLayout ?? false);
  const settings = useSettings((state) => state.settings);
  const update = useSettings((state) => state.update);
  const resolved = useResolvedTheme();
  const scrolled = settings.flow === 'scrolled';
  const lineHeight = intl.formatNumber(settings.lineHeight, { minimumFractionDigits: 1, maximumFractionDigits: 2 });

  return (
    <Popover.Root open={open} onOpenChange={(next) => set({ appearanceOpen: next })}>
      <Popover.Trigger asChild>{children}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          collisionPadding={12}
          updatePositionStrategy="always"
          onCloseAutoFocus={returnFocusAfterKey}
          tabIndex={-1}
          onOpenAutoFocus={(event) => {
            // Focus the popover itself: Tab moves into the controls, and no focus ring shows on open.
            event.preventDefault();
            (event.currentTarget as HTMLElement | null)?.focus({ preventScroll: true });
          }}
          aria-label={t('appearance.title')}
          data-testid="appearance-popover"
          className="z-40 flex max-h-[var(--radix-popover-content-available-height)] outline-none w-[320px] max-w-[calc(100vw-24px)] flex-col gap-5 overflow-y-auto rounded-md border border-line bg-paper p-5 text-ink shadow-3 animate-popover"
        >
          <Row
            label={t('appearance.theme')}
            action={
              <button
                type="button"
                onClick={() => update({ theme: 'system' })}
                aria-pressed={settings.theme === 'system'}
                className={cx(
                  '-my-1.5 -mr-2 h-8 rounded-sm px-2 text-meta transition-colors transition-quick hover:bg-wash',
                  settings.theme === 'system' ? 'font-semibold text-ink' : 'text-muted',
                )}
              >
                {t('appearance.theme.system')}
              </button>
            }
          >
            <div className="flex items-center gap-3">
              <RadioGroup.Root
                value={resolved}
                onValueChange={(value) => update({ theme: value as ResolvedTheme })}
                aria-label={t('appearance.theme')}
                orientation="horizontal"
                className="-ml-1 flex items-center gap-2"
              >
                {THEMES.map((theme) => (
                  <Swatch key={theme} theme={theme} label={t(`theme.${theme}` as MessageId)} />
                ))}
              </RadioGroup.Root>
            </div>
          </Row>

          {fixed ? <p className="text-meta text-muted text-pretty">{t('appearance.fixedLayout')}</p> : null}

          <fieldset disabled={fixed} className={cx('flex flex-col gap-5', fixed && 'opacity-45')}>
            <Row label={t('appearance.font')}>
              <Menu onOpenChange={trackMenu} modal={false}>
                <MenuTrigger asChild disabled={fixed}>
                  <button
                    type="button"
                    className="flex h-8 items-center justify-between rounded-sm border border-line px-3 text-menu text-ink transition-colors transition-quick hover:border-line-strong max-sm:h-10"
                  >
                    {t(`font.${settings.font}` as MessageId)}
                    <ChevronDown size={16} strokeWidth={1.5} aria-hidden className="text-muted" />
                  </button>
                </MenuTrigger>
                <MenuContent align="start" className="w-[var(--radix-dropdown-menu-trigger-width)]">
                  <MenuRadioGroup
                    value={settings.font}
                    onValueChange={(value) => update({ font: value as FontChoice })}
                  >
                    {FONTS.map((font) => (
                      <MenuRadioItem key={font} value={font}>
                        {t(`font.${font}` as MessageId)}
                      </MenuRadioItem>
                    ))}
                  </MenuRadioGroup>
                </MenuContent>
              </Menu>
            </Row>

            <Row label={t('appearance.size')}>
              <div className="flex h-8 items-center rounded-sm border border-line max-sm:h-10">
                <button
                  type="button"
                  aria-label={t('appearance.size.decrease')}
                  title={`${t('appearance.size.decrease')} ([)`}
                  disabled={settings.fontSize <= FONT_SIZE.min}
                  onClick={() => update({ fontSize: settings.fontSize - FONT_SIZE.step })}
                  className="flex h-full w-14 items-center justify-center gap-0.5 rounded-l-sm text-ink transition-colors transition-quick hover:bg-wash disabled:opacity-35"
                >
                  <span aria-hidden className="font-display text-[13px]">
                    A
                  </span>
                  <Minus size={12} strokeWidth={1.5} aria-hidden />
                </button>
                <output className="flex-1 text-center text-menu text-ink tabular" aria-live="polite">
                  {intl.formatNumber(settings.fontSize)}
                </output>
                <button
                  type="button"
                  aria-label={t('appearance.size.increase')}
                  title={`${t('appearance.size.increase')} (])`}
                  disabled={settings.fontSize >= FONT_SIZE.max}
                  onClick={() => update({ fontSize: settings.fontSize + FONT_SIZE.step })}
                  className="flex h-full w-14 items-center justify-center gap-0.5 rounded-r-sm text-ink transition-colors transition-quick hover:bg-wash disabled:opacity-35"
                >
                  <span aria-hidden className="font-display text-[17px]">
                    A
                  </span>
                  <Plus size={12} strokeWidth={1.5} aria-hidden />
                </button>
              </div>
            </Row>

            <Row label={t('appearance.lineHeight')}>
              <div className="flex items-center gap-3">
                <Slider.Root
                  min={LINE_HEIGHT.min}
                  max={LINE_HEIGHT.max}
                  step={LINE_HEIGHT.step}
                  value={[settings.lineHeight]}
                  onValueChange={([value]) => {
                    if (value !== undefined) update({ lineHeight: value });
                  }}
                  disabled={fixed}
                  className="relative flex h-8 flex-1 touch-none select-none items-center max-sm:h-10"
                >
                  <Slider.Track className="relative h-0.5 flex-1 rounded-full bg-line">
                    <Slider.Range className="absolute h-full rounded-full bg-accent" />
                  </Slider.Track>
                  <Slider.Thumb
                    aria-label={t('appearance.lineHeight')}
                    className="block size-4 rounded-full border border-line-strong bg-paper shadow-1 transition-transform transition-quick hover:scale-110"
                  />
                </Slider.Root>
                <span className="w-8 text-right text-meta text-muted tabular">{lineHeight}</span>
              </div>
            </Row>

            <Row label={t('appearance.margins')}>
              <Segmented<MarginChoice>
                label={t('appearance.margins')}
                value={settings.margin}
                disabled={fixed}
                onChange={(margin) => update({ margin })}
                options={(['narrow', 'medium', 'wide'] as const).map((value) => ({
                  value,
                  label: t(`margin.${value}`),
                }))}
              />
            </Row>

            <Row label={t('appearance.layout')}>
              <Segmented<FlowChoice>
                label={t('appearance.layout')}
                value={settings.flow}
                disabled={fixed}
                onChange={(flow) => update({ flow })}
                options={(['paginated', 'scrolled'] as const).map((value) => ({ value, label: t(`layout.${value}`) }))}
              />
            </Row>

            <Row
              label={t('appearance.columns')}
              note={scrolled && !fixed ? t('appearance.scrolledColumns') : undefined}
            >
              <Segmented<ColumnChoice>
                label={t('appearance.columns')}
                value={settings.columns}
                disabled={fixed || scrolled}
                onChange={(columns) => update({ columns })}
                options={[
                  { value: 'auto', label: t('columns.auto') },
                  { value: '1', label: t('columns.one') },
                  { value: '2', label: t('columns.two') },
                ]}
              />
            </Row>

            <div className="-my-1 flex flex-col">
              <SwitchRow
                label={t('appearance.justify')}
                checked={settings.justify}
                disabled={fixed}
                onChange={(justify) => update({ justify })}
              />
              <SwitchRow
                label={t('appearance.hyphenate')}
                checked={settings.hyphenate}
                disabled={fixed}
                onChange={(hyphenate) => update({ hyphenate })}
              />
            </div>
          </fieldset>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
