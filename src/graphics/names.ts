// How lines and areas and their fields are called in the panels.
import { t } from '../i18n/t';
import type { CodeList, TextField } from '../symbols/codelist';
import { textFieldName } from '../symbols/describe';
import { graphicContext } from '../symbols/search';

/** "Name" for field T (decision 53). */
export const graphicTextName = (f: TextField) => (f.id === 'T' ? t('graphics.name') : textFieldName(f));

/** The official name, with the heading it is under where more than one has that name. */
export function graphicName(list: CodeList, code: string): string {
  const name = list.entity('25', code)?.name ?? t('symbol.placeholder.noName');
  const context = graphicContext(list, code);
  return context === undefined ? name : t('graphics.nameIn', { name, context });
}
