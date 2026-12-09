import {
  createDefaultProps,
  type BlockType,
  type BuilderBlock,
} from './builderSchema';

export interface HistoryState<T> {
  past: T[];
  present: T;
  future: T[];
}

export const MAX_HISTORY_ENTRIES = 50;

export function createHistoryState<T>(initial: T): HistoryState<T> {
  return {
    past: [],
    present: initial,
    future: [],
  };
}

export function pushHistoryState<T>(
  state: HistoryState<T>,
  nextPresent: T,
  maxEntries = MAX_HISTORY_ENTRIES
): HistoryState<T> {
  const nextPast = [...state.past, state.present];
  const trimmedPast =
    nextPast.length > maxEntries ? nextPast.slice(nextPast.length - maxEntries) : nextPast;
  return {
    past: trimmedPast,
    present: nextPresent,
    future: [],
  };
}

export function undoHistoryState<T>(state: HistoryState<T>): HistoryState<T> {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  const nextPast = state.past.slice(0, -1);
  return {
    past: nextPast,
    present: previous,
    future: [state.present, ...state.future],
  };
}

export function redoHistoryState<T>(state: HistoryState<T>): HistoryState<T> {
  if (state.future.length === 0) return state;
  const next = state.future[0];
  const nextFuture = state.future.slice(1);
  return {
    past: [...state.past, state.present],
    present: next,
    future: nextFuture,
  };
}

export function addBlockToList(
  blocks: BuilderBlock[],
  blockType: BlockType,
  newId: string,
  insertIndex?: number
): BuilderBlock[] {
  const newBlock: BuilderBlock = {
    id: newId,
    blockType,
    isVisible: true,
    props: createDefaultProps(blockType),
  };
  if (insertIndex === undefined || insertIndex < 0 || insertIndex >= blocks.length) {
    return [...blocks, newBlock];
  }
  const next = [...blocks];
  next.splice(insertIndex, 0, newBlock);
  return next;
}

export function deleteBlockFromList(blocks: BuilderBlock[], blockId: string): BuilderBlock[] {
  return blocks.filter((b) => b.id !== blockId);
}

export function duplicateBlockInList(
  blocks: BuilderBlock[],
  blockId: string,
  newId: string
): BuilderBlock[] {
  const idx = blocks.findIndex((b) => b.id === blockId);
  if (idx === -1) return blocks;
  const source = blocks[idx];
  const copy: BuilderBlock = {
    id: newId,
    blockType: source.blockType,
    isVisible: source.isVisible,
    props: JSON.parse(JSON.stringify(source.props)) as Record<string, unknown>,
  };
  const next = [...blocks];
  next.splice(idx + 1, 0, copy);
  return next;
}

export function reorderBlockInList(
  blocks: BuilderBlock[],
  fromIndex: number,
  toIndex: number
): BuilderBlock[] {
  if (
    fromIndex < 0 ||
    fromIndex >= blocks.length ||
    toIndex < 0 ||
    toIndex >= blocks.length ||
    fromIndex === toIndex
  ) {
    return blocks;
  }
  const next = [...blocks];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function updateBlockPropsInList(
  blocks: BuilderBlock[],
  blockId: string,
  nextProps: Record<string, unknown>
): BuilderBlock[] {
  return blocks.map((b) => (b.id === blockId ? { ...b, props: nextProps } : b));
}

export function toggleBlockVisibilityInList(
  blocks: BuilderBlock[],
  blockId: string
): BuilderBlock[] {
  return blocks.map((b) => (b.id === blockId ? { ...b, isVisible: !b.isVisible } : b));
}
