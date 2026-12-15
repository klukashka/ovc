import { parseStudentBlocks, promptResources, type StudentBlock, type StudentFile } from '../assignment/studentView.ts';
import { type TemplateBlockResponse, type TemplateFile, isChoice, parseBlock } from '../builder/blocks.ts';
import type { Bookmark, BankKind, BankNodeName, BankTask, SolutionBlock } from './api.ts';

export interface TaskView {
  readonly bank: BankKind;
  readonly id: string;
  readonly title: string | null;
  readonly bookmark?: Bookmark | undefined;
  readonly sourceName: string | null;
  readonly topic: BankNodeName;
  readonly part: number | null;
  readonly line: number | null;
  readonly blocks: readonly StudentBlock[];
  readonly solution: readonly SolutionBlock[] | null;
}

function studentFile(file: TemplateFile): StudentFile {
  return {
    filename: file.filename,
    mediaType: file.media_type,
    sizeBytes: file.size_bytes,
    width: file.width,
    height: file.height,
    url: file.url,
    expiresAt: file.expires_at,
  };
}

export function ownStudentBlocks(blocks: readonly TemplateBlockResponse[]): readonly StudentBlock[] {
  return blocks.map((response): StudentBlock => {
    const block = parseBlock(response);
    const resources = promptResources(response.resources);
    const promptFiles = { images: (response.images ?? []).map(studentFile), ...resources };
    switch (block.type) {
      case 'instruction':
        return { type: 'instruction', id: block.id, text: block.text, ...resources };
      case 'material': {
        const material = response.material;
        return {
          type: 'material',
          id: block.id,
          material:
            material === undefined || material.deleted ? null : { ...studentFile(material), title: material.title },
        };
      }
      case 'single_choice':
      case 'multiple_choice':
        return {
          type: block.type,
          id: block.id,
          prompt: block.prompt,
          ...promptFiles,
          options: block.options.map((option) => ({ id: option.id, text: option.text })),
        };
      case 'matching':
      case 'ordering':
      case 'cloze':
      case 'table':
        return {
          type: block.type,
          id: block.id,
          prompt: block.prompt,
          ...promptFiles,
          structure: {
            labels: block.structure.labels,
            columns: block.structure.columns,
            holes: block.structure.holes,
            ...(block.structure.decimal_pair === true ? { decimal_pair: true } : {}),
            ...(block.structure.digit_max === undefined ? {} : { digit_max: block.structure.digit_max }),
            choices: block.type === 'matching' || block.type === 'ordering' ? [...block.structure.keys].sort() : [],
          },
        };
      case 'short_text':
      case 'short_number':
        return { type: block.type, id: block.id, prompt: block.prompt, ...promptFiles };
      case 'long_text':
        return { type: block.type, id: block.id, prompt: block.prompt, ...promptFiles, maxLength: block.maxLength };
      case 'file':
        return {
          type: block.type,
          id: block.id,
          prompt: block.prompt,
          ...promptFiles,
          allowedKinds: block.allowedKinds,
          allowedExtensions: block.allowedExtensions,
          maxFiles: block.maxFiles,
          ...(block.allowTextAnswer ? { allowTextAnswer: true } : {}),
        };
    }
  });
}

export function ownSolution(blocks: readonly TemplateBlockResponse[]): readonly SolutionBlock[] {
  return blocks.flatMap((response): SolutionBlock[] => {
    const block = parseBlock(response);
    if (block.type === 'instruction' || block.type === 'material') {
      return [];
    }
    const explanation = block.explanation === '' ? {} : { explanation: block.explanation };
    if (isChoice(block)) {
      return [
        {
          block_id: block.id,
          options: block.options.map((option) => ({ id: option.id, correct: option.correct })),
          ...explanation,
        },
      ];
    }
    switch (block.type) {
      case 'matching':
      case 'ordering':
      case 'cloze':
      case 'table':
        return [{ block_id: block.id, structure: block.structure, ...explanation }];
      case 'short_text':
        return [{ block_id: block.id, accepted_answers: [...block.acceptedAnswers], ...explanation }];
      case 'short_number':
        return [{ block_id: block.id, value: block.value, tolerance: block.tolerance, ...explanation }];
      case 'long_text':
      case 'file':
        return [{ block_id: block.id, ...explanation }];
    }
  });
}

export function taskView(task: BankTask): TaskView {
  const common = { id: task.id, topic: task.topic, part: task.part, line: task.line };
  if (task.bank === 'shared') {
    return {
      ...common,
      bank: 'shared',
      title: null,
      sourceName: task.source_name,
      bookmark: task.bookmark,
      blocks: parseStudentBlocks(task.blocks),
      solution: null,
    };
  }
  return {
    ...common,
    bank: 'own',
    title: task.title,
    sourceName: null,
    blocks: ownStudentBlocks(task.blocks),
    solution: ownSolution(task.blocks),
  };
}

export function earliestExpiry(views: readonly TaskView[]): number | null {
  const times = views
    .flatMap((view) =>
      view.blocks.flatMap((block) => {
        if (block.type === 'material') {
          return block.material === null ? [] : [block.material.expiresAt];
        }
        const expiries = (block.resources ?? []).map((resource) => resource.expires_at);
        if (block.type !== 'instruction') expiries.push(...block.images.map((image) => image.expiresAt));
        return expiries;
      }),
    )
    .map((time) => Date.parse(time))
    .filter((time) => Number.isFinite(time));
  return times.length === 0 ? null : Math.min(...times);
}
