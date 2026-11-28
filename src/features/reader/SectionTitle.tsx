import { LABEL_SEPARATOR } from '../../engine/metadata';
import { cx } from '../../ui/primitives';

/**
 * A contents label with one level of parent ("Book Four · XI"). When space is short, the parent
 * truncates first; the entry truncates only when the parent has no room left.
 */
export function SectionTitle({
  parent,
  label,
  className,
  testId,
}: {
  parent: string;
  label: string;
  className?: string;
  testId?: string;
}) {
  const title = parent && label ? `${parent}${LABEL_SEPARATOR}${label}` : label;
  return (
    <span dir="auto" className={cx('flex min-w-0 items-baseline', className)} title={title} data-testid={testId}>
      {parent && label ? (
        <>
          <span className="min-w-0 shrink-[1000] truncate">{parent}</span>
          <span className="shrink-0 whitespace-pre" aria-hidden>
            {LABEL_SEPARATOR}
          </span>
        </>
      ) : null}
      <span className="min-w-0 truncate">{label}</span>
    </span>
  );
}
