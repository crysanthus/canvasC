import type { CanvasDocument } from './types';

export function cloneDocument(doc: CanvasDocument): CanvasDocument {
  if (typeof structuredClone === 'function') {
    return structuredClone(doc);
  }
  return JSON.parse(JSON.stringify(doc)) as CanvasDocument;
}

export class HistoryManager {
  private undoStack: CanvasDocument[] = [];
  private redoStack: CanvasDocument[] = [];
  private maxSize: number;
  private transactionStart: CanvasDocument | null = null;

  constructor(maxSize = 80) {
    this.maxSize = maxSize;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  record(previousDoc: CanvasDocument): void {
    this.undoStack.push(cloneDocument(previousDoc));
    if (this.undoStack.length > this.maxSize) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  beginTransaction(currentDoc: CanvasDocument): void {
    if (!this.transactionStart) {
      this.transactionStart = cloneDocument(currentDoc);
    }
  }

  commitTransaction(currentDoc: CanvasDocument): boolean {
    if (!this.transactionStart) return false;
    const prev = this.transactionStart;
    this.transactionStart = null;
    if (JSON.stringify(prev) === JSON.stringify(currentDoc)) {
      return false;
    }
    this.record(prev);
    return true;
  }

  cancelTransaction(): CanvasDocument | null {
    const start = this.transactionStart;
    this.transactionStart = null;
    return start;
  }

  undo(currentDoc: CanvasDocument): CanvasDocument | null {
    const prev = this.undoStack.pop();
    if (!prev) return null;
    this.redoStack.push(cloneDocument(currentDoc));
    return cloneDocument(prev);
  }

  redo(currentDoc: CanvasDocument): CanvasDocument | null {
    const next = this.redoStack.pop();
    if (!next) return null;
    this.undoStack.push(cloneDocument(currentDoc));
    return cloneDocument(next);
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
    this.transactionStart = null;
  }
}
