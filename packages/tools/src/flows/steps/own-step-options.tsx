// The settings of each step in Make your own flow (#53). Image and PDF steps show the forms they
// have in Image Flows and PDF Flows; the steps between kinds of files and the text steps are here.
// Their labels are the tools' own (Images to PDF, Find & Replace, Text Cleaner, Case Converter),
// so a step reads like the tool that does the same.
import ImageStepOptions from './image-step-options';
import PdfStepOptions from './pdf-step-options';
import { Checkbox, Field, Note, Row, Stack } from '../../components/ds';
import { MARGINS, MAX_FIND, asImageStep, asPdfStep, isImageStep, isPdfStep, type Step } from '../../lib/own-flow';
import { stepName as imageStepName } from '../../lib/flow';
import { compile } from '../../lib/find-replace';
import { CASES, CLEAN_OPS, type CleanOp } from '../../lib/text-steps';
import { messages } from '../../i18n';
import en from '../../i18n/en/make-your-own';
import toPdfEn from '../../i18n/en/images-to-pdf';
import replaceEn from '../../i18n/en/find-replace';
import cleanEn from '../../i18n/en/text-cleaner';
import caseEn from '../../i18n/en/case-converter';

const t = messages('make-your-own', en);
const tp = messages('images-to-pdf', toPdfEn);
const tr = messages('find-replace', replaceEn);
const tc = messages('text-cleaner', cleanEn);
const tk = messages('case-converter', caseEn);

const MARGIN_NAMES = { 0: 'marginNone', 24: 'marginSmall', 56: 'marginLarge' } as const;

/** Why a Find and replace step's regular expression can't be used, or ''. */
function patternError(o: { find: string; replace: string; regex: boolean; matchCase: boolean; wholeWord: boolean }): string {
  if (!o.regex || !o.find) return '';
  try { compile(o, false); return ''; } catch (e) { return (e as Error).message; }
}

export default function OwnStepOptions({ step, onChange }: { step: Step; onChange: (s: Step) => void }) {
  if (isImageStep(step)) return <ImageStepOptions step={asImageStep(step)} onChange={(s) => onChange({ ...step, options: s.options } as Step)} />;
  if (isPdfStep(step)) {
    return (
      <Stack>
        <PdfStepOptions mixed step={asPdfStep(step)} onChange={(s) => onChange({ ...step, options: s.options } as Step)} />
        {step.kind === 'pdf.to-images' && <Note>{t('toImagesNote')}</Note>}
      </Stack>
    );
  }
  const id = (k: string) => `${step.id}-${k}`;
  const set = (patch: Record<string, unknown>) => onChange({ ...step, options: { ...step.options, ...patch } } as Step);
  switch (step.kind) {
    case 'image.to-pdf': return (
      <Stack>
        <Row>
          <Field label={tp('pageSize')} htmlFor={id('size')}>
            <select id={id('size')} value={step.options.size} onChange={(e) => set({ size: e.target.value })}>
              <option value="a4">A4</option>
              <option value="letter">{tp('letter')}</option>
              <option value="fit">{tp('fit')}</option>
            </select>
          </Field>
          {step.options.size !== 'fit' && (
            <Field label={tp('orientation')} htmlFor={id('orient')}>
              <select id={id('orient')} value={step.options.orient} onChange={(e) => set({ orient: e.target.value })}>
                <option value="auto">{tp('auto')}</option>
                <option value="portrait">{tp('portrait')}</option>
                <option value="landscape">{tp('landscape')}</option>
              </select>
            </Field>
          )}
          <Field label={tp('margin')} htmlFor={id('margin')}>
            <select id={id('margin')} value={step.options.margin} onChange={(e) => set({ margin: Number(e.target.value) })}>
              {MARGINS.map((m) => <option key={m} value={m}>{tp(MARGIN_NAMES[m])}</option>)}
            </select>
          </Field>
        </Row>
        <Note>{t('toPdfNote', { strip: imageStepName('strip') })}</Note>
      </Stack>
    );
    case 'pdf.to-text': return <Checkbox label={t('markers')} checked={step.options.markers} onChange={(e) => set({ markers: e.target.checked })} />;
    case 'text.replace': {
      const bad = patternError(step.options);
      return (
        <Stack>
          <Row>
            <Field label={tr('find')} htmlFor={id('find')}><input id={id('find')} value={step.options.find} maxLength={MAX_FIND} spellCheck={false} onChange={(e) => set({ find: e.target.value })} /></Field>
            <Field label={tr('replaceWith')} htmlFor={id('repl')}><input id={id('repl')} value={step.options.replace} maxLength={MAX_FIND} spellCheck={false} placeholder={step.options.regex ? tr('groups') : undefined} onChange={(e) => set({ replace: e.target.value })} /></Field>
          </Row>
          <Row align="center">
            <Checkbox label={tr('regex')} checked={step.options.regex} onChange={(e) => set({ regex: e.target.checked })} />
            <Checkbox label={tr('matchCase')} checked={step.options.matchCase} onChange={(e) => set({ matchCase: e.target.checked })} />
            <Checkbox label={tr('wholeWord')} checked={step.options.wholeWord} onChange={(e) => set({ wholeWord: e.target.checked })} />
          </Row>
          {!step.options.find && <Note>{t('noFind')}</Note>}
          {bad && <Note>{t('badPattern', { reason: bad })}</Note>}
        </Stack>
      );
    }
    case 'text.case': return (
      <Field label={t('caseTo')} htmlFor={id('to')}>
        <select id={id('to')} value={step.options.to} onChange={(e) => set({ to: e.target.value })}>
          {CASES.map((c) => <option key={c} value={c}>{tk(c)}</option>)}
        </select>
      </Field>
    );
    case 'text.clean': {
      const on = new Set<CleanOp>(step.options.on);
      // As in Text Cleaner: one direction of sorting, and "ignoring case" only with "remove duplicates".
      const toggle = (op: CleanOp) => {
        if (on.has(op)) on.delete(op); else on.add(op);
        if (op === 'sort' && on.has('sort')) on.delete('sortDesc');
        if (op === 'sortDesc' && on.has('sortDesc')) on.delete('sort');
        if (op === 'dedupeCase' && on.has('dedupeCase')) on.add('dedupe');
        if (op === 'dedupe' && !on.has('dedupe')) on.delete('dedupeCase');
        set({ on: CLEAN_OPS.filter((x) => on.has(x)) });
      };
      return (
        <Row align="center">
          {CLEAN_OPS.map((op) => <Checkbox key={op} label={tc(op)} checked={on.has(op)} onChange={() => toggle(op)} />)}
        </Row>
      );
    }
  }
}
