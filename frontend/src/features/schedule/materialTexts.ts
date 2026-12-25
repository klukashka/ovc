import { useTranslation } from 'react-i18next';

import { type Language, isLanguage } from '../../lib/i18n/languages.ts';

export interface MaterialTexts {
  readonly materials: string;
  readonly noMaterials: string;
  readonly device: string;
  readonly fromLibrary: string;
  readonly count: (count: number, limit: number) => string;
  readonly attach: string;
  readonly close: string;
  readonly remove: (title: string) => string;
  readonly uploaded: string;
  readonly uploadHint: string;
  readonly expiredUpload: string;
  readonly oneFile: string;
  readonly attachMaterial: string;
  readonly detach: string;
  readonly noLibraryMaterials: string;
  readonly materialsLimit: string;
  readonly materialGone: string;
  readonly libraryRoot: string;
  readonly libraryPath: string;
  readonly libraryFolders: string;
  readonly librarySearch: string;
  readonly clearSearch: string;
}

const materialTexts: Readonly<Record<Language, MaterialTexts>> = {
  en: {
    materials: 'Materials',
    noMaterials: 'No materials',
    device: 'From device',
    fromLibrary: 'From library',
    count: (count, limit) => `${String(count)} of ${String(limit)}`,
    attach: 'Attach',
    close: 'Close',
    remove: (title) => `Remove ${title} from the lesson`,
    uploaded: 'Uploaded',
    uploadHint: 'Uploaded files stay in your library even if you discard the lesson draft.',
    expiredUpload: 'The upload is no longer available. Choose the file again.',
    oneFile: 'Choose one file at a time.',
    attachMaterial: 'Attach material',
    detach: 'Detach',
    noLibraryMaterials: 'No materials here',
    materialsLimit: 'A lesson holds at most 20 materials.',
    materialGone: 'A chosen material is no longer in the library, or this student or group can no longer get lessons.',
    libraryRoot: 'Library',
    libraryPath: 'Folder path',
    libraryFolders: 'Folders',
    librarySearch: 'Search the library',
    clearSearch: 'Clear the search',
  },
  ru: {
    materials: 'Материалы',
    noMaterials: 'Материалов нет',
    device: 'С устройства',
    fromLibrary: 'Из библиотеки',
    count: (count, limit) => `${String(count)} из ${String(limit)}`,
    attach: 'Прикрепить',
    close: 'Закрыть',
    remove: (title) => `Убрать ${title} из урока`,
    uploaded: 'Загружено',
    uploadHint: 'Загруженные файлы останутся в библиотеке, даже если отменить создание урока.',
    expiredUpload: 'Загрузка больше недоступна. Выберите файл ещё раз.',
    oneFile: 'Выберите один файл за раз.',
    attachMaterial: 'Прикрепить материал',
    detach: 'Открепить',
    noLibraryMaterials: 'Здесь нет материалов',
    materialsLimit: 'К уроку можно прикрепить не больше 20 материалов.',
    materialGone:
      'Выбранного материала больше нет в библиотеке, или этот ученик или группа больше недоступны для уроков.',
    libraryRoot: 'Библиотека',
    libraryPath: 'Путь к папке',
    libraryFolders: 'Папки',
    librarySearch: 'Поиск по библиотеке',
    clearSearch: 'Очистить поиск',
  },
};

export function useMaterialTexts(): MaterialTexts {
  const { i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  if (!isLanguage(language)) {
    throw new Error('Unsupported language for the lesson material texts');
  }
  return materialTexts[language];
}
