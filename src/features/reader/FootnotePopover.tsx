import { ArrowRight, X } from 'lucide-react';
import { Popover } from 'radix-ui';
import { useCallback, useMemo, useRef } from 'react';
import { useT } from '../../i18n/provider';
import { Button, IconButton } from '../../ui/primitives';
import { useReader } from './reader-store';
import { virtualAnchor } from './virtual-anchor';

/** Footnotes and endnotes open in a popover next to the link (SPEC 5.4). */
export function FootnotePopover() {
  const { t } = useT();
  const footnote = useReader((state) => state.footnote);
  const engine = useReader((state) => state.engine);
  const set = useReader((state) => state.set);
  const lang = useReader((state) => state.book?.language);
  const content = useRef<HTMLDivElement>(null);
  const anchor = useMemo(() => (footnote ? virtualAnchor(footnote.rect) : null), [footnote]);
  // Radix portals mount after the first render, so attach the note in a callback ref.
  const body = useCallback(
    (node: HTMLDivElement | null) => {
      if (node && footnote) node.replaceChildren(footnote.element);
    },
    [footnote],
  );

  if (!footnote || !anchor) return null;
  return (
    <Popover.Root open onOpenChange={(open) => (open ? undefined : set({ footnote: null }))}>
      <Popover.Anchor virtualRef={anchor} />
      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="center"
          sideOffset={10}
          collisionPadding={16}
          aria-label={t('reader.footnote')}
          data-testid="footnote-popover"
          ref={content}
          tabIndex={-1}
          onOpenAutoFocus={(event) => {
            // Focus the note, not the close button, so no tooltip opens and Esc closes the note.
            event.preventDefault();
            content.current?.focus({ preventScroll: true });
          }}
          className="z-40 w-[380px] outline-none max-w-[calc(100vw-32px)] rounded-sm border border-line bg-paper text-ink shadow-3 animate-popover"
        >
          <div className="flex items-center justify-between border-b border-line py-1 pr-1 pl-4">
            <p className="text-meta text-muted small-caps">{t('reader.footnote')}</p>
            <Popover.Close asChild>
              <IconButton icon={X} iconSize={16} label={t('common.close')} shortcut="Esc" tooltipSide="top" />
            </Popover.Close>
          </div>
          <div
            ref={body}
            data-testid="footnote-body"
            lang={lang || undefined}
            className="max-h-[40vh] overflow-y-auto px-4 pt-3 pb-1 font-display text-[16px] leading-[1.55] text-body [&_p+p]:mt-2"
          />
          <div className="flex justify-end px-2 pb-2">
            <Button
              icon={ArrowRight}
              className="flex-row-reverse"
              onClick={() => {
                set({ footnote: null, canGoBack: true });
                void engine?.goTo(footnote.href);
              }}
            >
              {t('reader.footnote.goTo')}
            </Button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
