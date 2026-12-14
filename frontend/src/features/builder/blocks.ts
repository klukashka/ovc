import type { components } from '../../lib/api/schema.ts';

export type TemplateBlockResponse = components['schemas']['TemplateBlock'];
export type TemplateBlockInput = components['schemas']['TemplateBlockInput'];
export type TemplateFile = components['schemas']['TemplateFile'];
export type TemplateMaterial = components['schemas']['TemplateMaterial'];

export const blockTypes = [
  'instruction',
  'material',
  'single_choice',
  'multiple_choice',
  'short_text',
  'short_number',
  'matching',
  'ordering',
  'cloze',
  'table',
  'long_text',
  'file',
] as const;

export type BlockType = (typeof blockTypes)[number];

export const fileKinds = ['images', 'pdf', 'office', 'audio'] as const;

export type FileKind = (typeof fileKinds)[number];

export type Scoring = 'all_or_nothing' | 'partial' | 'one_error';

export const limits = {
  title: 200,
  text: 10_000,
  option: 500,
  acceptedAnswer: 500,
  decimal: 64,
  blocks: 100,
  options: 10,
  acceptedAnswers: 20,
  images: 3,
  points: { min: 0, max: 100 },
  maxLength: { min: 1, max: 20_000 },
  maxFiles: { min: 1, max: 5 },
} as const;

export interface ChoiceOption {
  readonly id: string;
  readonly text: string;
  readonly correct: boolean;
}

interface QuestionFields {
  readonly id: string;
  readonly prompt: string;
  readonly imageIds: readonly string[];
  readonly points: number;
  readonly explanation: string;
}

export type BlockLink = { readonly kind: 'linked' } | { readonly kind: 'from'; readonly blockId: string };

export type StructuredType = 'matching' | 'ordering' | 'cloze' | 'table';
export type Structure = components['schemas']['StructuredQuestion'];
export function initialStructure(type: StructuredType): Structure {
  if (type === 'cloze') return { keys: [''], labels: ['', ''], columns: 0, holes: [], scale: [1, 0] };
  if (type === 'table')
    return { keys: ['', ''], labels: ['', '', '', '', '', ''], columns: 2, holes: [3, 5], scale: [2, 1, 0] };
  return { keys: ['', ''], labels: type === 'matching' ? ['', ''] : [], columns: 0, holes: [], scale: [2, 1, 0] };
}
export function withPoints(q: QuestionBlock, points: number): QuestionBlock {
  if (!('structure' in q)) return { ...q, points };
  const { structure } = q;
  return {
    ...q,
    points,
    structure: { ...structure, scale: structure.scale.map((v, i) => (i === 0 ? points : Math.min(v, points))) },
  };
}
type BlockContent =
  | (QuestionFields & { readonly type: StructuredType; readonly structure: Structure })
  | { readonly type: 'instruction'; readonly id: string; readonly text: string }
  | { readonly type: 'material'; readonly id: string; readonly materialId: string }
  | (QuestionFields & { readonly type: 'single_choice'; readonly options: readonly ChoiceOption[] })
  | (QuestionFields & {
      readonly type: 'multiple_choice';
      readonly options: readonly ChoiceOption[];
      readonly scoring: Scoring;
    })
  | (QuestionFields & {
      readonly type: 'short_text';
      readonly comparisonProfile?: TemplateBlockInput['comparison_profile'];
      readonly acceptedAnswers: readonly string[];
    })
  | (QuestionFields & { readonly type: 'short_number'; readonly value: string; readonly tolerance: string })
  | (QuestionFields & { readonly type: 'long_text'; readonly maxLength: number })
  | (QuestionFields & {
      readonly type: 'file';
      readonly allowedExtensions?: readonly string[] | undefined;
      readonly allowedKinds: readonly FileKind[];
      readonly maxFiles: number;
      readonly allowTextAnswer?: boolean;
    });

export type Block = BlockContent & { readonly link?: BlockLink; readonly resourceIds?: readonly string[] };

export type QuestionBlock = Exclude<Block, { readonly type: 'instruction' } | { readonly type: 'material' }>;

export type ChoiceBlock = Extract<Block, { readonly type: 'single_choice' | 'multiple_choice' }>;

export function isQuestion(block: Block): block is QuestionBlock {
  return block.type !== 'instruction' && block.type !== 'material';
}

export function isChoice(block: Block): block is ChoiceBlock {
  return block.type === 'single_choice' || block.type === 'multiple_choice';
}

export class MalformedBlockError extends Error {
  constructor(field: string) {
    super(`A template block arrived without a valid ${field}`);
    this.name = 'MalformedBlockError';
  }
}

function required<Value>(value: Value | undefined, field: string): Value {
  if (value === undefined) {
    throw new MalformedBlockError(field);
  }
  return value;
}

function isFileKind(value: string): value is FileKind {
  return fileKinds.some((kind) => kind === value);
}

function parsedOptions(block: TemplateBlockResponse): readonly ChoiceOption[] {
  return required(block.options, 'options').map((option) => ({
    id: option.id,
    text: option.text,
    correct: required(option.correct, 'correct'),
  }));
}

function questionFields(block: TemplateBlockResponse): QuestionFields {
  return {
    id: block.id,
    prompt: required(block.prompt, 'prompt'),
    imageIds: block.image_ids ?? [],
    points: required(block.points, 'points'),
    explanation: block.explanation ?? '',
  };
}

export function parseBlock(block: TemplateBlockResponse): Block {
  const content = {
    ...parseContent(block),
    ...(block.resource_ids?.length ? { resourceIds: block.resource_ids } : {}),
  };
  return block.bank_linked === true ? { ...content, link: { kind: 'linked' } } : content;
}

function parseContent(block: TemplateBlockResponse): BlockContent {
  switch (block.type) {
    case 'instruction':
      return { type: 'instruction', id: block.id, text: required(block.text, 'text') };
    case 'material':
      return { type: 'material', id: block.id, materialId: required(block.material_id, 'material_id') };
    case 'single_choice':
      return { ...questionFields(block), type: 'single_choice', options: parsedOptions(block) };
    case 'multiple_choice':
      return {
        ...questionFields(block),
        type: 'multiple_choice',
        options: parsedOptions(block),
        scoring: required(block.scoring, 'scoring'),
      };
    case 'matching':
    case 'ordering':
    case 'cloze':
    case 'table':
      return { ...questionFields(block), type: block.type, structure: required(block.structure, 'structure') };
    case 'short_text':
      return {
        ...questionFields(block),
        type: 'short_text',
        comparisonProfile: block.comparison_profile,
        acceptedAnswers: block.accepted_answers ?? [],
      };
    case 'short_number':
      return {
        ...questionFields(block),
        type: 'short_number',
        value: required(block.value, 'value'),
        tolerance: required(block.tolerance, 'tolerance'),
      };
    case 'long_text':
      return { ...questionFields(block), type: 'long_text', maxLength: required(block.max_length, 'max_length') };
    case 'file': {
      const kinds = required(block.allowed_kinds, 'allowed_kinds');
      if (!kinds.every(isFileKind)) {
        throw new MalformedBlockError('allowed_kinds');
      }
      return {
        ...questionFields(block),
        type: 'file',
        allowedKinds: kinds.filter(isFileKind),
        allowedExtensions: block.allowed_extensions,
        maxFiles: required(block.max_files, 'max_files'),
        ...(block.allow_text_answer ? { allowTextAnswer: true } : {}),
      };
    }
  }
}

function questionInput(block: QuestionBlock): TemplateBlockInput {
  return {
    id: block.id,
    type: block.type,
    prompt: block.prompt,
    image_ids: [...block.imageIds],
    points: block.points,
    explanation: block.explanation,
  };
}

function optionInputs(options: readonly ChoiceOption[]): components['schemas']['TemplateOption'][] {
  return options.map((option) => ({ id: option.id, text: option.text, correct: option.correct }));
}

export function blockInput(block: Block): TemplateBlockInput {
  const input = {
    ...contentInput(block),
    ...(block.resourceIds?.length ? { resource_ids: [...block.resourceIds] } : {}),
  };
  return block.link?.kind === 'from' ? { ...input, link_from: block.link.blockId } : input;
}

function contentInput(block: Block): TemplateBlockInput {
  switch (block.type) {
    case 'instruction':
      return { id: block.id, type: block.type, text: block.text };
    case 'material':
      return { id: block.id, type: block.type, material_id: block.materialId };
    case 'single_choice':
      return { ...questionInput(block), options: optionInputs(block.options) };
    case 'multiple_choice':
      return { ...questionInput(block), options: optionInputs(block.options), scoring: block.scoring };
    case 'matching':
    case 'ordering':
    case 'cloze':
    case 'table':
      return { ...questionInput(block), structure: block.structure };
    case 'short_text':
      return {
        ...questionInput(block),
        ...(block.comparisonProfile ? { comparison_profile: block.comparisonProfile } : {}),
        accepted_answers: [...block.acceptedAnswers],
      };
    case 'short_number':
      return { ...questionInput(block), value: block.value, tolerance: block.tolerance };
    case 'long_text':
      return { ...questionInput(block), max_length: block.maxLength };
    case 'file':
      return {
        ...questionInput(block),
        allowed_kinds: [...block.allowedKinds],
        ...(block.allowedExtensions === undefined ? {} : { allowed_extensions: [...block.allowedExtensions] }),
        max_files: block.maxFiles,
        ...(block.allowTextAnswer ? { allow_text_answer: true } : {}),
      };
  }
}

export type NewBlockType = Exclude<BlockType, 'material'>;

const defaultPoints = 1;
const defaultMaxLength = 2000;

function newOption(newId: () => string): ChoiceOption {
  return { id: newId(), text: '', correct: false };
}

function newQuestion(newId: () => string): QuestionFields {
  return { id: newId(), prompt: '', imageIds: [], points: defaultPoints, explanation: '' };
}

export function newBlock(type: NewBlockType, newId: () => string): Block {
  switch (type) {
    case 'instruction':
      return { type, id: newId(), text: '' };
    case 'single_choice':
      return { ...newQuestion(newId), type, options: [newOption(newId), newOption(newId)] };
    case 'multiple_choice':
      return {
        ...newQuestion(newId),
        type,
        options: [newOption(newId), newOption(newId)],
        scoring: 'all_or_nothing',
      };
    case 'matching':
    case 'ordering':
    case 'cloze':
    case 'table':
      return { ...newQuestion(newId), type, points: type === 'cloze' ? 1 : 2, structure: initialStructure(type) };
    case 'short_text':
      return { ...newQuestion(newId), type, acceptedAnswers: [] };
    case 'short_number':
      return { ...newQuestion(newId), type, value: '', tolerance: '0' };
    case 'long_text':
      return { ...newQuestion(newId), type, maxLength: defaultMaxLength };
    case 'file':
      return { ...newQuestion(newId), type, allowedKinds: ['images', 'pdf'], maxFiles: 1 };
  }
}

export function newMaterialBlock(materialId: string, newId: () => string): Block {
  return { type: 'material', id: newId(), materialId };
}

function duplicateLink(link: BlockLink | undefined, blockId: string): BlockLink | null {
  switch (link?.kind) {
    case 'linked':
      return { kind: 'from', blockId };
    case 'from':
      return link;
    case undefined:
      return null;
  }
}

export function duplicateBlock(block: Block, newId: () => string): Block {
  const { link, ...content } = block;
  const copy: Block = isChoice(content)
    ? { ...content, id: newId(), options: content.options.map((option) => ({ ...option, id: newId() })) }
    : { ...content, id: newId() };
  const copyLink = duplicateLink(link, block.id);
  return copyLink === null ? copy : { ...copy, link: copyLink };
}

export function storedCopy(block: Block): Block {
  return block.link?.kind === 'from' ? { ...block, link: { kind: 'linked' } } : block;
}

export { cutToCodePoints } from '../../lib/cutToCodePoints.ts';

export function clampInteger(value: number, range: { readonly min: number; readonly max: number }): number {
  return Math.min(range.max, Math.max(range.min, Math.trunc(value)));
}

export function parseInteger(text: string, range: { readonly min: number; readonly max: number }): number | null {
  if (!/^[0-9]{1,6}$/.test(text.trim())) {
    return null;
  }
  const value = Number(text.trim());
  return value < range.min || value > range.max ? null : value;
}

export function moveBlock(blocks: readonly Block[], index: number, offset: -1 | 1): readonly Block[] {
  const target = index + offset;
  const moving = blocks[index];
  const other = blocks[target];
  if (moving === undefined || other === undefined) {
    return blocks;
  }
  const moved = [...blocks];
  moved[index] = other;
  moved[target] = moving;
  return moved;
}

export function placeBlock(blocks: readonly Block[], from: number, to: number): readonly Block[] {
  const moving = blocks[from];
  if (moving === undefined || to < 0 || to >= blocks.length || from === to) {
    return blocks;
  }
  const rest = blocks.filter((_, index) => index !== from);
  return [...rest.slice(0, to), moving, ...rest.slice(to)];
}
