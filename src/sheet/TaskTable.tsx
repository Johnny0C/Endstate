// Draws the table of tasks in the Opgedragen deeltaken block (stage 6.2; layout in taskLayout.ts). Each
// line is an element of its own, so the lines are the ones that were measured. A press on a row, or
// Enter on it, selects that task.
import { t } from '../i18n/t';
import type { Project } from '../model/schema';
import type { BlockNode } from '../model/template';
import type { Rect } from './layout';
import { CELL_PAD_X_MM, CELL_PAD_Y_MM, TABLE_LINE_HEIGHT, TASK_COLUMNS, type TableRow } from './taskLayout';
import { useTaskTable } from './useTaskTable';

interface Props {
  project: Project;
  block: BlockNode;
  rect: Rect;
  label: string;
  scale: number;
  selectedId: string | undefined;
  onSelect: (taskId: string) => void;
}

export function TaskTable({ project, block, rect, label, scale, selectedId, onSelect }: Props) {
  const { area, table, scale: k } = useTaskTable(project, block, rect);
  const px = (mm: number) => mm * scale;
  const cells = (row: TableRow, role: 'columnheader' | 'cell') =>
    TASK_COLUMNS.map((c) => (
      <div
        key={c}
        role={role}
        className="sheet-table__cell"
        style={{ width: px(table.widthsMm[c]), padding: `${px(CELL_PAD_Y_MM * k)}px ${px(CELL_PAD_X_MM * k)}px` }}
      >
        {row.cells[c].map((line, i) => (
          <span key={i} className="sheet-table__line">
            {line}
          </span>
        ))}
      </div>
    ));
  return (
    <div
      className={`sheet-table ${table.missing > 0 ? 'sheet-table--overflow' : ''}`}
      role="table"
      aria-label={label}
      data-testid="task-table"
      data-missing={table.missing || undefined}
      data-size-mm={table.sizeMm}
      style={{
        left: px(area.x - rect.x),
        top: px(area.y - rect.y),
        width: px(area.w),
        height: px(area.h),
        fontSize: px(table.sizeMm),
        lineHeight: TABLE_LINE_HEIGHT,
      }}
    >
      <div
        role="row"
        className="sheet-table__row sheet-table__row--head"
        style={{ height: px(table.header.heightMm) }}
      >
        {cells(table.header, 'columnheader')}
      </div>
      {table.rows.map((row) => (
        <div
          key={row.taskId}
          role="row"
          tabIndex={0}
          className={[
            'sheet-table__row sheet-table__row--task',
            selectedId === row.taskId ? 'sheet-table__row--selected' : '',
          ].join(' ')}
          aria-selected={selectedId === row.taskId}
          data-task-id={row.taskId}
          style={{ height: px(row.heightMm) }}
          onPointerDown={(e) => {
            e.stopPropagation();
            if (e.button === 0) onSelect(row.taskId);
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            onSelect(row.taskId);
          }}
        >
          {cells(row, 'cell')}
        </div>
      ))}
      {table.missing > 0 && (
        // At the end of the widest column, where it covers the least.
        <span
          className="sheet-table__missing"
          data-testid="tasks-missing"
          style={{ right: px(table.widthsMm.who + table.widthsMm.time + table.widthsMm.phase) }}
        >
          {t(table.missing === 1 ? 'sheet.taskMissing' : 'sheet.tasksMissing', { n: table.missing })}
        </span>
      )}
    </div>
  );
}
