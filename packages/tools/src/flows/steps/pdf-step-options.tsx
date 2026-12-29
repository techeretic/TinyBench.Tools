// The settings of each PDF Flows step. Shared by PDF Flows and Make your own flow (#53).
import { tu } from '../../components/ui';
import { Checkbox, ColorInput, Field, Note, NumberInput, Row, Slider, Stack } from '../../components/ds';
import { MAX_START, ROTATE_ANGLES, TO_IMAGE_DPIS, TO_IMAGE_FORMATS, angleName, type Step } from '../../lib/pdf-flow';
import { COMPRESS_LEVELS, PAGE_NUMBER_FORMATS, pageNumberFormat, type CompressLevel } from '../../lib/pdf-steps';
import { tf } from '../../lib/flow-words';
import { messages } from '../../i18n';
import en from '../../i18n/en/pdf-flows';

const t = messages('pdf-flows', en);

/** `mixed`: in Make your own flow, where image steps can follow PDF to images, so its note about being last is left out. */
export default function StepOptions({ step, onChange, mixed }: { step: Step; onChange: (s: Step) => void; mixed?: boolean }) {
  const id = (k: string) => `${step.id}-${k}`;
  const set = (patch: Record<string, unknown>) => onChange({ ...step, options: { ...step.options, ...patch } } as Step);
  switch (step.kind) {
    case 'rotate': return (
      <Field label={t('turn')} htmlFor={id('angle')}>
        <select id={id('angle')} value={step.options.angle} onChange={(e) => set({ angle: Number(e.target.value) })}>
          {ROTATE_ANGLES.map((a) => <option key={a} value={a}>{angleName(a)}</option>)}
        </select>
      </Field>
    );
    case 'watermark': return (
      <Stack>
        <Field label={t('text')} htmlFor={id('t')}><input id={id('t')} value={step.options.text} maxLength={80} onChange={(e) => set({ text: e.target.value })} /></Field>
        {!step.options.text.trim() && <Note>{tf('noText')}</Note>}
        <Row>
          <Field label={t('layout')} htmlFor={id('layout')}>
            <select id={id('layout')} value={step.options.layout} onChange={(e) => set({ layout: e.target.value })}>
              <option value="center">{t('centered')}</option>
              <option value="tile">{t('tiled')}</option>
            </select>
          </Field>
          <Field label={t('angle')} htmlFor={id('angle')}>
            <select id={id('angle')} value={step.options.angle} onChange={(e) => set({ angle: Number(e.target.value) })}>
              <option value={0}>0°</option>
              <option value={45}>45°</option>
              <option value={-45}>−45°</option>
              <option value={90}>90°</option>
            </select>
          </Field>
          <ColorInput label={tu('color')} value={step.options.color} onValue={(v) => set({ color: v })} />
        </Row>
        <Row>
          <Slider id={id('s')} label={t('size')} shown={t('points', { n: step.options.size })} min={12} max={140} step={1} value={step.options.size} onValue={(v) => set({ size: v })} />
          <Slider id={id('o')} label={t('opacity')} unit="%" min={5} max={100} step={5} value={Math.round(step.options.opacity * 100)} onValue={(v) => set({ opacity: v / 100 })} />
        </Row>
        <Checkbox label={tu('bold')} checked={step.options.bold} onChange={(e) => set({ bold: e.target.checked })} />
      </Stack>
    );
    case 'page-numbers': return (
      <Stack>
        <Row>
          <Field label={t('position')} htmlFor={id('v')}>
            <select id={id('v')} value={step.options.v} onChange={(e) => set({ v: e.target.value })}>
              <option value="bottom">{t('bottom')}</option>
              <option value="top">{t('top')}</option>
            </select>
          </Field>
          <Field label={t('alignment')} htmlFor={id('h')}>
            <select id={id('h')} value={step.options.h} onChange={(e) => set({ h: e.target.value })}>
              <option value="left">{t('left')}</option>
              <option value="center">{t('center')}</option>
              <option value="right">{t('right')}</option>
            </select>
          </Field>
          <Field label={tu('format')} htmlFor={id('f')}>
            <select id={id('f')} value={step.options.format} onChange={(e) => set({ format: e.target.value })}>
              {/* A recipe from a file or a link can have a format of its own. */}
              {[...new Set([...PAGE_NUMBER_FORMATS, step.options.format])].map((f) => <option key={f} value={f}>{pageNumberFormat(f).replace('{n}', '3').replace('{total}', '12')}</option>)}
            </select>
          </Field>
        </Row>
        <Row>
          <Field label={t('start')} htmlFor={id('start')}><NumberInput id={id('start')} min={0} max={MAX_START} whole value={step.options.start} onValue={(start) => set({ start })} /></Field>
          <Slider id={id('s')} label={t('size')} shown={t('points', { n: step.options.size })} min={6} max={24} step={1} value={step.options.size} onValue={(v) => set({ size: v })} />
          <Slider id={id('m')} label={t('margin')} shown={t('points', { n: step.options.margin })} min={8} max={72} step={1} value={step.options.margin} onValue={(v) => set({ margin: v })} />
        </Row>
        <Row align="center">
          <Checkbox label={t('skipFirst')} checked={step.options.skipFirst} onChange={(e) => set({ skipFirst: e.target.checked })} />
          <Checkbox label={tu('bold')} checked={step.options.bold} onChange={(e) => set({ bold: e.target.checked })} />
          <ColorInput label={tu('color')} value={step.options.color} onValue={(v) => set({ color: v })} />
        </Row>
      </Stack>
    );
    case 'compress': return (
      <Stack>
        <Field label={t('level')} htmlFor={id('level')}>
          <select id={id('level')} value={step.options.level} onChange={(e) => set({ level: e.target.value as CompressLevel })}>
            {COMPRESS_LEVELS.map((l) => <option key={l.id} value={l.id}>{t(l.id)}</option>)}
          </select>
        </Field>
        {step.options.level !== 'lossless' && (
          <>
            <Checkbox label={t('grayscale')} checked={step.options.gray} onChange={(e) => set({ gray: e.target.checked })} />
            <Note>{t('lossyNote')}</Note>
          </>
        )}
      </Stack>
    );
    case 'merge': return <Note>{t('mergeNote')}</Note>;
    case 'to-images': return (
      <Stack>
        <Row>
          <Field label={tu('format')} htmlFor={id('f')}>
            <select id={id('f')} value={step.options.format} onChange={(e) => set({ format: e.target.value })}>
              {TO_IMAGE_FORMATS.map((f) => <option key={f.value} value={f.value}>{f.name}</option>)}
            </select>
          </Field>
          <Field label={tu('resolution')} htmlFor={id('dpi')}>
            <select id={id('dpi')} value={step.options.dpi} onChange={(e) => set({ dpi: Number(e.target.value) })}>
              {TO_IMAGE_DPIS.map((d) => <option key={d} value={d}>{tu('dpi', { dpi: d })}</option>)}
            </select>
          </Field>
        </Row>
        {!mixed && <Note>{t('imagesNote')}</Note>}
      </Stack>
    );
    case 'protect': return (
      <Stack>
        <Row align="center">
          <Checkbox label={t('print')} checked={step.options.print} onChange={(e) => set({ print: e.target.checked })} />
          <Checkbox label={t('copy')} checked={step.options.copy} onChange={(e) => set({ copy: e.target.checked })} />
          <Checkbox label={t('edit')} checked={step.options.edit} onChange={(e) => set({ edit: e.target.checked })} />
        </Row>
        <Note>{t('protectNote')}</Note>
      </Stack>
    );
  }
}
