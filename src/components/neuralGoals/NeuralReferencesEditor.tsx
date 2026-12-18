import { useRef, useState } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ExternalLink,
  GripVertical,
  Link2,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { NeuralActionButton } from '@/components/ui/NeuralActionButton';
import {
  MAX_REFERENCES_PER_CATEGORY,
  MAX_REFERENCE_TITLE_LENGTH,
  MAX_REFERENCE_URL_LENGTH,
  extractReferenceDomain,
  inferReferenceResourceType,
  validateNeuralReference,
} from '@/lib/neuralReferences';
import { generateRandomUUID } from '@/lib/uuid';
import type { NeuralReference } from '@/types/category';

interface SortableReferenceRowProps {
  reference: NeuralReference;
  index: number;
  total: number;
  isEditing: boolean;
  onStartEdit: (ref: NeuralReference) => void;
  onSaveEdit: (id: string, title: string, url: string) => string | null;
  onCancelEdit: () => void;
  onRemove: (id: string) => void;
  onMove: (index: number, direction: -1 | 1) => void;
}

function SortableReferenceRow({
  reference,
  index,
  total,
  isEditing,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  onRemove,
  onMove,
}: SortableReferenceRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: reference.id, disabled: isEditing });

  const [editTitle, setEditTitle] = useState(reference.title);
  const [editUrl, setEditUrl] = useState(reference.url);
  const [editError, setEditError] = useState<string | null>(null);

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const { icon: ResourceIcon, label: resourceLabel } = inferReferenceResourceType(reference.url);
  const domain = extractReferenceDomain(reference.url);

  if (isEditing) {
    return (
      <div
        ref={setNodeRef}
        style={style}
        className="rounded-xl border border-accent/40 bg-surface p-3 shadow-soft space-y-2.5"
      >
        {editError && (
          <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
            {editError}
          </p>
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          <input
            type="text"
            value={editTitle}
            onChange={(e) => {
              setEditTitle(e.target.value);
              if (editError) setEditError(null);
            }}
            placeholder="Reference title"
            aria-label="Edit reference title"
            maxLength={MAX_REFERENCE_TITLE_LENGTH}
            className="w-full rounded-lg border border-line bg-surface-2/60 px-3 py-1.5 text-xs text-ink focus:border-accent focus:bg-surface focus:outline-none"
          />
          <input
            type="url"
            value={editUrl}
            onChange={(e) => {
              setEditUrl(e.target.value);
              if (editError) setEditError(null);
            }}
            placeholder="https://..."
            aria-label="Edit reference URL"
            maxLength={MAX_REFERENCE_URL_LENGTH}
            className="w-full rounded-lg border border-line bg-surface-2/60 px-3 py-1.5 text-xs font-mono text-ink focus:border-accent focus:bg-surface focus:outline-none"
          />
        </div>
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setEditTitle(reference.title);
              setEditUrl(reference.url);
              setEditError(null);
              onCancelEdit();
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-xs font-medium text-muted hover:text-ink"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              const err = onSaveEdit(reference.id, editTitle, editUrl);
              if (err) setEditError(err);
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-xs font-semibold text-canvas hover:opacity-90"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            Save
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group flex items-center justify-between gap-2.5 rounded-xl border border-line bg-surface px-3 py-2.5 transition hover:border-accent/35 ${
        isDragging ? 'z-20 opacity-90 shadow-lift ring-2 ring-accent/40' : ''
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        {total > 1 && (
          <button
            type="button"
            aria-label={`Drag to reorder ${reference.title}`}
            className="cursor-grab touch-none rounded p-0.5 text-muted/70 hover:bg-surface-2 hover:text-ink active:cursor-grabbing"
            {...attributes}
            {...listeners}
          >
            <GripVertical className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}

        <span
          title={resourceLabel}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-accent"
        >
          <ResourceIcon className="h-3.5 w-3.5" aria-hidden="true" />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="truncate text-xs font-semibold text-ink">{reference.title}</p>
            <span className="inline-flex shrink-0 items-center rounded-md border border-line bg-surface-2/80 px-1.5 py-0.5 text-[10px] font-medium text-muted">
              {resourceLabel}
            </span>
          </div>
          <p className="truncate font-mono text-[11px] text-muted">
            {domain ? `${domain} · ` : ''}
            {reference.url}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {total > 1 && index > 0 && (
          <button
            type="button"
            onClick={() => onMove(index, -1)}
            aria-label={`Move ${reference.title} up`}
            className="rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink"
          >
            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
        {total > 1 && index < total - 1 && (
          <button
            type="button"
            onClick={() => onMove(index, 1)}
            aria-label={`Move ${reference.title} down`}
            className="rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink"
          >
            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
        <a
          href={reference.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open ${reference.title} in new tab`}
          title="Open in new tab"
          className="rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-accent"
        >
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
        <button
          type="button"
          onClick={() => {
            setEditTitle(reference.title);
            setEditUrl(reference.url);
            setEditError(null);
            onStartEdit(reference);
          }}
          aria-label={`Edit ${reference.title}`}
          className="rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink"
        >
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => onRemove(reference.id)}
          aria-label={`Remove ${reference.title}`}
          className="rounded-lg p-1.5 text-muted transition hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export interface NeuralReferencesEditorProps {
  references: NeuralReference[];
  onChange: (next: NeuralReference[]) => void | Promise<void>;
  emptyMessage?: string;
}

export function NeuralReferencesEditor({
  references,
  onChange,
  emptyMessage = 'No learning references added yet. Save docs, playlists, repos, or courses here.',
}: NeuralReferencesEditorProps) {
  const [draftTitle, setDraftTitle] = useState('');
  const [draftUrl, setDraftUrl] = useState('');
  const [draftError, setDraftError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleAdd = () => {
    if (references.length >= MAX_REFERENCES_PER_CATEGORY) {
      setDraftError(`Maximum of ${MAX_REFERENCES_PER_CATEGORY} references reached.`);
      return;
    }

    const check = validateNeuralReference({ title: draftTitle, url: draftUrl }, references);
    if (!check.valid) {
      setDraftError(check.error || 'Invalid reference.');
      return;
    }

    const next: NeuralReference[] = [
      ...references,
      {
        id: generateRandomUUID(),
        title: check.title,
        url: check.url,
      },
    ];

    setDraftTitle('');
    setDraftUrl('');
    setDraftError(null);
    void onChange(next);
  };

  const handleSaveEdit = (id: string, title: string, url: string): string | null => {
    const check = validateNeuralReference({ title, url }, references, id);
    if (!check.valid) {
      return check.error || 'Invalid reference.';
    }

    const next = references.map((ref) =>
      ref.id === id ? { ...ref, title: check.title, url: check.url } : ref
    );
    setEditingId(null);
    void onChange(next);
    return null;
  };

  const handleRemove = (id: string) => {
    if (editingId === id) setEditingId(null);
    void onChange(references.filter((ref) => ref.id !== id));
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= references.length) return;
    void onChange(arrayMove(references, index, target));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = references.findIndex((r) => r.id === active.id);
    const newIndex = references.findIndex((r) => r.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;
    void onChange(arrayMove(references, oldIndex, newIndex));
  };

  return (
    <div className="space-y-3">
      {/* Add Reference Bar */}
      <div className="rounded-xl border border-line bg-surface-2/40 p-3 space-y-2.5">
        <div className="grid gap-2 sm:grid-cols-[1fr_1.3fr_auto]">
          <input
            ref={titleInputRef}
            type="text"
            value={draftTitle}
            onChange={(e) => {
              setDraftTitle(e.target.value);
              if (draftError) setDraftError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAdd();
              }
            }}
            placeholder="Title (e.g., Official Docs)"
            aria-label="Reference title"
            maxLength={MAX_REFERENCE_TITLE_LENGTH}
            className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink placeholder:text-muted/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
          />
          <input
            type="url"
            value={draftUrl}
            onChange={(e) => {
              setDraftUrl(e.target.value);
              if (draftError) setDraftError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAdd();
              }
            }}
            placeholder="https://..."
            aria-label="Reference URL"
            maxLength={MAX_REFERENCE_URL_LENGTH}
            className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-xs font-mono text-ink placeholder:text-muted/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
          />
          <NeuralActionButton
            type="button"
            variant="neutral"
            presentation="full"
            onClick={handleAdd}
            icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
            className="justify-center whitespace-nowrap"
          >
            Add Reference
          </NeuralActionButton>
        </div>

        {draftError && (
          <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
            {draftError}
          </p>
        )}
      </div>

      {/* Reference List */}
      {references.length === 0 ? (
        <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-dashed border-line bg-surface/50 px-4 py-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5 text-xs text-muted">
            <Link2 className="h-4 w-4 shrink-0 text-muted/70" aria-hidden="true" />
            <span>{emptyMessage}</span>
          </div>
          <NeuralActionButton
            type="button"
            variant="neutral"
            presentation="full"
            onClick={() => titleInputRef.current?.focus()}
            icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
            className="shrink-0"
          >
            Add Reference
          </NeuralActionButton>
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={references.map((r) => r.id)}
            strategy={verticalListSortingStrategy}
          >
            <div className="space-y-2">
              {references.map((ref, idx) => (
                <SortableReferenceRow
                  key={ref.id}
                  reference={ref}
                  index={idx}
                  total={references.length}
                  isEditing={editingId === ref.id}
                  onStartEdit={(r) => setEditingId(r.id)}
                  onSaveEdit={handleSaveEdit}
                  onCancelEdit={() => setEditingId(null)}
                  onRemove={handleRemove}
                  onMove={handleMove}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}
    </div>
  );
}
