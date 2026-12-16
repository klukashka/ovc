import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { SelectChevron, selectClass } from '../../components/ui/Form.tsx';
import type { QuestionBlock } from './blocks.ts';

type ShortText = Extract<QuestionBlock, { readonly type: 'short_text' }>;

export function ComparisonProfile({
  block,
  onChange,
  disabled = false,
}: {
  readonly block: ShortText;
  readonly onChange: (next: ShortText) => void;
  readonly disabled?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-label">{t('builder.spelling.comparison')}</span>
      <span className="relative min-w-0">
        <select
          className={selectClass}
          disabled={disabled}
          value={block.comparisonProfile ?? ''}
          onChange={(e) => {
            const v = e.currentTarget.value;
            onChange({ ...block, comparisonProfile: v === 'es_exam_v1' || v === 'fr_exam_v1' ? v : undefined });
          }}
        >
          <option value="">{t('builder.spelling.regular')}</option>
          <option value="es_exam_v1">{t('builder.spelling.spanishExam')}</option>
          <option value="fr_exam_v1">{t('builder.spelling.frenchExam')}</option>
        </select>
        <SelectChevron />
      </span>
    </label>
  );
}
