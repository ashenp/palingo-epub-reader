import { Copy, NotebookPen, Trash2 } from 'lucide-react';
import { Popover } from 'radix-ui';
import { type ReactNode, useMemo, useRef, useState } from 'react';
import type { ScreenRect } from '../../engine/types';
import type { MessageId } from '../../i18n/messages/en';
import { useT } from '../../i18n/provider';
import type { AnnotationRecord, HighlightColor } from '../../library/db';
import { cx, Tooltip } from '../../ui/primitives';
import { highlightDotClass } from './AnnotationTabs';
import { copyText, highlightSelection, removeAnnotation, setHighlightColor, setNote } from './annotations-actions';
import { useReader } from './reader-store';
import { virtualAnchor } from './virtual-anchor';

const COLORS: HighlightColor[] = ['gold', 'rose', 'sage', 'sky'];
const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

function FloatingBar({
  rect,
  label,
  onClose,
  children,
  testId,
}: {
  rect: ScreenRect;
  label: string;
  onClose: () => void;
  children: ReactNode;
  testId: string;
}) {
  const anchor = useMemo(() => virtualAnchor(rect), [rect]);
  return (
    <Popover.Root open onOpenChange={(open) => (open ? undefined : onClose())}>
      <Popover.Anchor virtualRef={anchor} />
      <Popover.Portal>
        <Popover.Content
          side="top"
          align="center"
          sideOffset={10}
          collisionPadding={{ top: 56, bottom: 48, left: 12, right: 12 }}
          avoidCollisions
          // Keep the focus (and the selection) in the book.
          onOpenAutoFocus={(event) => event.preventDefault()}
          role="toolbar"
          aria-label={label}
          data-testid={testId}
          className="z-40 flex h-11 items-center gap-0.5 rounded-sm border border-line bg-paper px-1.5 text-ink shadow-3 animate-popover"
        >
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function ColorDot({
  color,
  label,
  active,
  onSelect,
}: {
  color: HighlightColor;
  label: string;
  active?: boolean;
  onSelect: () => void;
}) {
  return (
    <Tooltip label={label} side="top">
      <button
        type="button"
        aria-label={label}
        aria-pressed={active}
        data-color={color}
        onClick={onSelect}
        className="flex size-8 items-center justify-center rounded-full transition-colors transition-quick hover:bg-wash max-sm:size-10"
      >
        <span
          aria-hidden
          className={cx(
            'block size-5 rounded-full shadow-[inset_0_0_0_1px_rgb(var(--shadow-rgb)/14%)]',
            highlightDotClass(color),
            active && 'ring-2 ring-accent ring-offset-2 ring-offset-paper',
          )}
        />
      </button>
    </Tooltip>
  );
}

function ActionButton({ icon: Icon, label, onClick }: { icon: typeof Copy; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-8 items-center gap-1.5 rounded-xs px-2 text-menu text-ink transition-colors transition-quick hover:bg-wash max-sm:h-10"
    >
      <Icon size={16} strokeWidth={1.5} aria-hidden />
      {label}
    </button>
  );
}

function Divider() {
  return <span aria-hidden className="mx-1 h-5 w-px bg-line" />;
}

/** Popover for a new selection: four colours, Note, Copy (SPEC 6.6). */
function SelectionPopover() {
  const { t } = useT();
  const selection = useReader((state) => state.selection);
  const engine = useReader((state) => state.engine);
  const set = useReader((state) => state.set);
  if (!selection) return null;
  const close = () => set({ selection: null });
  return (
    <FloatingBar rect={selection.rect} label={t('selection.label')} onClose={close} testId="selection-popover">
      {COLORS.map((color) => (
        <ColorDot
          key={color}
          color={color}
          label={t('selection.highlight', { color: t(`color.${color}` as MessageId) })}
          onSelect={() => void highlightSelection(color)}
        />
      ))}
      <Divider />
      <ActionButton
        icon={NotebookPen}
        label={t('selection.note')}
        onClick={async () => {
          const rect = selection.rect;
          const record = await highlightSelection('gold');
          if (record) set({ noteEditor: { cfi: record.cfi, rect } });
        }}
      />
      <ActionButton
        icon={Copy}
        label={t('selection.copy')}
        onClick={async () => {
          await copyText(selection.text);
          engine?.clearSelection();
          set({ selection: null, announcement: t('common.copied') });
        }}
      />
    </FloatingBar>
  );
}

/** Popover for an existing highlight: change the colour, note, copy, delete. */
function HighlightPopover() {
  const { t } = useT();
  const hit = useReader((state) => state.highlightHit);
  const record = useReader((state) =>
    state.annotations.find((item) => item.cfi === hit?.cfi && item.type === 'highlight'),
  );
  const set = useReader((state) => state.set);
  if (!hit || !record) return null;
  const close = () => set({ highlightHit: null });
  return (
    <FloatingBar rect={hit.rect} label={t('highlight.label')} onClose={close} testId="highlight-popover">
      {COLORS.map((color) => (
        <ColorDot
          key={color}
          color={color}
          active={record.color === color}
          label={t('highlight.color', { color: t(`color.${color}` as MessageId) })}
          onSelect={() => void setHighlightColor(record.id, color)}
        />
      ))}
      <Divider />
      <ActionButton
        icon={NotebookPen}
        label={record.note ? t('highlight.editNote') : t('selection.note')}
        onClick={() => set({ highlightHit: null, noteEditor: { cfi: record.cfi, rect: hit.rect } })}
      />
      <ActionButton
        icon={Copy}
        label={t('selection.copy')}
        onClick={async () => {
          await copyText(record.text);
          set({ highlightHit: null, announcement: t('common.copied') });
        }}
      />
      <Tooltip label={t('highlight.delete')} side="top">
        <button
          type="button"
          aria-label={t('highlight.delete')}
          onClick={() => {
            close();
            void removeAnnotation(record.id);
          }}
          className="flex size-8 items-center justify-center rounded-xs text-ink transition-colors transition-quick hover:bg-wash max-sm:size-10"
        >
          <Trash2 size={16} strokeWidth={1.5} aria-hidden />
        </button>
      </Tooltip>
    </FloatingBar>
  );
}

/** A small note editor. Saves on blur and on Cmd/Ctrl+Enter. */
function NoteEditor() {
  const editor = useReader((state) => state.noteEditor);
  const record = useReader((state) =>
    state.annotations.find((item) => item.cfi === editor?.cfi && item.type === 'highlight'),
  );
  if (!editor || !record) return null;
  // A new key for each highlight resets the text field.
  return <NoteEditorForm key={record.id} record={record} rect={editor.rect} />;
}

function NoteEditorForm({ record, rect }: { record: AnnotationRecord; rect: ScreenRect }) {
  const { t } = useT();
  const set = useReader((state) => state.set);
  const lang = useReader((state) => state.book?.language);
  const [text, setText] = useState(record.note);
  const area = useRef<HTMLTextAreaElement>(null);
  const anchor = useMemo(() => virtualAnchor(rect), [rect]);

  const save = () => void setNote(record.id, text.trim());
  const close = () => {
    save();
    set({ noteEditor: null });
  };
  return (
    <Popover.Root open onOpenChange={(open) => (open ? undefined : close())}>
      <Popover.Anchor virtualRef={anchor} />
      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="center"
          sideOffset={10}
          collisionPadding={{ top: 56, bottom: 48, left: 12, right: 12 }}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            area.current?.focus();
          }}
          aria-label={t('note.label')}
          data-testid="note-editor"
          className="z-40 w-[340px] max-w-[calc(100vw-24px)] rounded-sm border border-line bg-paper p-3 text-ink shadow-3 animate-popover"
        >
          <label htmlFor="note-text" className="sr-only">
            {t('note.label')}
          </label>
          <textarea
            id="note-text"
            ref={area}
            lang={lang || undefined}
            value={text}
            rows={4}
            placeholder={t('note.placeholder')}
            onChange={(event) => setText(event.target.value)}
            onBlur={save}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                close();
              }
            }}
            className="block w-full resize-none rounded-xs border border-line bg-page/60 px-3 py-2 font-display text-[15px] leading-[22px] text-body placeholder:text-muted focus-visible:border-accent"
          />
          <p className="mt-2 text-tiny text-muted text-pretty">
            {t('note.hint', { shortcut: IS_MAC ? '⌘ ↵' : 'Ctrl ↵' })}
          </p>
          <div className="mt-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setText('');
                void setNote(record.id, '');
                set({ noteEditor: null });
              }}
              disabled={!record.note && !text}
              className="inline-flex h-8 items-center rounded-xs px-2 text-menu text-muted transition-colors transition-quick hover:bg-wash hover:text-ink disabled:opacity-40 max-sm:h-10"
            >
              {t('note.delete')}
            </button>
            <button
              type="button"
              onClick={close}
              className="inline-flex h-8 items-center rounded-sm border border-line px-3 font-medium text-menu text-ink transition-colors transition-quick hover:bg-wash max-sm:h-10"
            >
              {t('note.save')}
            </button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function AnnotationPopovers() {
  return (
    <>
      <SelectionPopover />
      <HighlightPopover />
      <NoteEditor />
    </>
  );
}
