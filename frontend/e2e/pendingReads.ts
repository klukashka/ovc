interface TrackedRead {
  readonly label: string;
  readonly document: number;
  readonly startedAt: number;
  readonly startedOn: string;
  readonly status: number | null;
}

function described(read: TrackedRead, now: number): string {
  const answer = read.status === null ? 'no response' : `response ${String(read.status)} without its end`;
  return `${read.label}: started ${String(now - read.startedAt)} ms ago on ${read.startedOn}, ${answer}`;
}

export class DocumentReads<Key extends object> {
  private document = 0;
  private readonly documentRequests = new Set<Key>();
  private readonly reads = new Map<Key, TrackedRead>();

  documentRequestStarted(key: Key): void {
    this.documentRequests.add(key);
  }

  documentRequestEnded(key: Key): void {
    this.documentRequests.delete(key);
  }

  mainFrameNavigated(): void {
    if (this.documentRequests.size === 0) {
      return;
    }
    this.documentRequests.clear();
    this.document += 1;
    for (const [key, read] of this.reads) {
      if (read.document !== this.document) {
        this.reads.delete(key);
      }
    }
  }

  started(key: Key, label: string, startedOn: string, startedAt: number): void {
    this.reads.set(key, { label, document: this.document, startedAt, startedOn, status: null });
  }

  answered(key: Key, status: number): void {
    const read = this.reads.get(key);
    if (read !== undefined) {
      this.reads.set(key, { ...read, status });
    }
  }

  ended(key: Key): void {
    this.reads.delete(key);
  }

  pending(now: number): string[] {
    return [...this.reads.values()].map((read) => described(read, now));
  }
}
