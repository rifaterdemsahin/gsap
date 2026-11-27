import type { SlideNode } from '../schema/presentationSchema';
import type { AudienceQuestion } from '../services/llmShowGenerator';

export type BufferItemStatus =
  | 'queued'
  | 'generating'
  | 'ready'
  | 'active'
  | 'completed'
  | 'failed';

export interface DynamicBufferItem {
  question: AudienceQuestion;
  status: BufferItemStatus;
  generatedSlide?: SlideNode;
  provider?: string;
  latencyMs?: number;
  error?: string;
}

export class DynamicShowBuffer {
  private items: DynamicBufferItem[] = [];
  private readonly maxCapacity: number;

  constructor(maxCapacity: number = 25) {
    this.maxCapacity = maxCapacity;
  }

  public getItems(): DynamicBufferItem[] {
    return [...this.items];
  }

  public getReadyItems(): DynamicBufferItem[] {
    return this.items.filter((item) => item.status === 'ready');
  }

  public enqueue(
    questionText: string,
    askedBy: string = 'Audience',
    priority: 'normal' | 'high' = 'normal',
  ): DynamicBufferItem {
    const cleanText = questionText.trim();
    if (!cleanText) {
      throw new Error('Question text cannot be empty');
    }

    const item: DynamicBufferItem = {
      question: {
        id: `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        questionText: cleanText,
        askedBy: askedBy.trim() || 'Audience',
        receivedAtIso: new Date().toISOString(),
        priority,
      },
      status: 'queued',
    };

    if (priority === 'high') {
      this.items.unshift(item);
    } else {
      this.items.push(item);
    }

    // Ring-buffer eviction of oldest completed items if capacity exceeded
    if (this.items.length > this.maxCapacity) {
      const completedIdx = this.items.findIndex((i) => i.status === 'completed');
      if (completedIdx >= 0) {
        this.items.splice(completedIdx, 1);
      } else {
        this.items.pop();
      }
    }

    return item;
  }

  public updateStatus(
    questionId: string,
    patch: Partial<Omit<DynamicBufferItem, 'question'>>,
  ): DynamicBufferItem | undefined {
    const idx = this.items.findIndex((i) => i.question.id === questionId);
    if (idx < 0) return undefined;
    this.items[idx] = { ...this.items[idx], ...patch };
    return this.items[idx];
  }

  public markActiveCompleted(): void {
    this.items = this.items.map((item) =>
      item.status === 'active' ? { ...item, status: 'completed' } : item,
    );
  }

  public remove(questionId: string): void {
    this.items = this.items.filter((i) => i.question.id !== questionId);
  }
}
