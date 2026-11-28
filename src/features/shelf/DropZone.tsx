import { useEffect, useRef, useState } from 'react';
import { useT } from '../../i18n/provider';
import { useLibrary } from '../../library/store';

function hasFiles(event: DragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes('Files');
}

/**
 * Drag-and-drop anywhere on the page. While files are over the page, a 2 px
 * dashed accent frame inset 12 px and a centred label show. The grid does not move.
 */
export function DropZone() {
  const { t } = useT();
  const importFiles = useLibrary((state) => state.importFiles);
  const [active, setActive] = useState(false);
  const depth = useRef(0);

  useEffect(() => {
    const onEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth.current += 1;
      setActive(true);
    };
    const onOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    };
    const onLeave = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setActive(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth.current = 0;
      setActive(false);
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (files.length) void importFiles(files);
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [importFiles]);

  return (
    <div
      aria-hidden={!active}
      data-testid="drop-zone"
      data-active={active}
      className="pointer-events-none fixed inset-0 z-30 opacity-0 transition-opacity transition-quick data-[active=true]:opacity-100"
    >
      <div className="absolute inset-0 bg-page/70" />
      <div className="absolute inset-3 flex flex-col items-center justify-center rounded-md border-2 border-dashed border-accent">
        <p className="font-display text-[28px] leading-9 font-medium text-ink">{t('shelf.drop')}</p>
        <p className="mt-1 text-meta text-muted">{t('shelf.drop.hint')}</p>
      </div>
    </div>
  );
}
