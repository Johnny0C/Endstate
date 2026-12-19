// The new-project form's state and checks, kept apart from the UI so they can be tested directly.
import type { StringKey } from '../i18n/en';
import { checkCustomSide, pageSizeMm, type IsoSize, type Orientation, type Paper } from '../model/paper';
import type { ProjectMode } from '../model/schema';
import { templateFor } from './factory';

export interface NewProjectForm {
  title: string;
  mode: ProjectMode;
  paper: IsoSize | 'custom';
  orientation: Orientation;
  /** Set once the user picks an orientation; from then on a mode change no longer overrides it. */
  orientationChosen: boolean;
  widthMm: string;
  heightMm: string;
  /** A stored project template (stage 7.5). It sets the type and the paper; the fields above wait. */
  templateId?: string;
}

/** The orientation the template suggests; the blank canvas has no suggestion. */
export function suggestedOrientation(mode: ProjectMode): Orientation | undefined {
  return templateFor(mode).suggestedOrientation;
}

export function initialForm(): NewProjectForm {
  return {
    title: '',
    mode: 'planningSheet',
    paper: 'A4',
    // Landscape is preselected for the planning sheet: the template suggests it (plan stage 2.3).
    orientation: suggestedOrientation('planningSheet') ?? 'portrait',
    orientationChosen: false,
    widthMm: '',
    heightMm: '',
  };
}

export function withMode(form: NewProjectForm, mode: ProjectMode): NewProjectForm {
  const suggested = suggestedOrientation(mode);
  const { templateId: _template, ...rest } = form;
  return {
    ...rest,
    mode,
    orientation: !form.orientationChosen && suggested ? suggested : form.orientation,
  };
}

/** Picks a stored template. The paper fields keep their values, for when a type is picked again. */
export function withTemplate(form: NewProjectForm, templateId: string, mode: ProjectMode): NewProjectForm {
  return { ...form, mode, templateId };
}

export function withOrientation(form: NewProjectForm, orientation: Orientation): NewProjectForm {
  return { ...form, orientation, orientationChosen: true };
}

/** Switching to Custom starts from the size shown so far, so the user edits rather than types it all. */
export function withPaper(form: NewProjectForm, paper: IsoSize | 'custom'): NewProjectForm {
  if (paper !== 'custom' || form.paper === 'custom') return { ...form, paper };
  const page = pageSizeMm({ kind: 'iso', size: form.paper, orientation: form.orientation });
  return { ...form, paper, widthMm: String(page.w), heightMm: String(page.h) };
}

export type FormResult =
  { ok: true; paper: Paper } | { ok: false; errors: { width?: StringKey; height?: StringKey } };

/** The Paper value the form describes, or the message for each side that is not acceptable. */
export function paperFromForm(form: NewProjectForm): FormResult {
  if (form.paper !== 'custom')
    return { ok: true, paper: { kind: 'iso', size: form.paper, orientation: form.orientation } };
  const w = checkCustomSide(form.widthMm);
  const h = checkCustomSide(form.heightMm);
  if (w.ok && h.ok) return { ok: true, paper: { kind: 'custom', widthMm: w.value, heightMm: h.value } };
  return {
    ok: false,
    errors: { ...(w.ok ? {} : { width: w.error }), ...(h.ok ? {} : { height: h.error }) },
  };
}
