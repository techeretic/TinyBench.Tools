// The settings of each Image Flows step. Shared by Image Flows and Make your own flow (#53).
import { tu } from '../../components/ui';
import { ColorInput, Field, Note, NumberInput, Row, Slider, Stack } from '../../components/ds';
import { FORMATS, MAX_SIDE, PLACES, type Step } from '../../lib/flow';
import { tf } from '../../lib/flow-words';
import { messages } from '../../i18n';
import en from '../../i18n/en/image-flows';

const t = messages('image-flows', en);

export default function StepOptions({ step, onChange }: { step: Step; onChange: (s: Step) => void }) {
  const id = (k: string) => `${step.id}-${k}`;
  const set = (patch: Record<string, unknown>) => onChange({ ...step, options: { ...step.options, ...patch } } as Step);
  switch (step.kind) {
    case 'resize': return (
      <Row>
        <Field label={t('maxWidth')} htmlFor={id('w')}><NumberInput id={id('w')} min={0} max={MAX_SIDE} whole value={step.options.w} onValue={(w) => set({ w })} /></Field>
        <Field label={t('maxHeight')} htmlFor={id('h')}><NumberInput id={id('h')} min={0} max={MAX_SIDE} whole value={step.options.h} onValue={(h) => set({ h })} /></Field>
      </Row>
    );
    case 'convert': return (
      <Field label={tu('format')} htmlFor={id('f')}>
        <select id={id('f')} value={step.options.format} onChange={(e) => set({ format: e.target.value })}>
          {FORMATS.map((f) => <option key={f.value} value={f.value}>{f.name}</option>)}
        </select>
      </Field>
    );
    case 'compress': return <Slider id={id('q')} label={t('quality')} unit="%" min={10} max={100} step={5} value={step.options.quality} onValue={(v) => set({ quality: v })} />;
    case 'watermark': return (
      <Stack>
        <Field label={t('text')} htmlFor={id('t')}><input id={id('t')} value={step.options.text} maxLength={200} onChange={(e) => set({ text: e.target.value })} /></Field>
        {!step.options.text.trim() && <Note>{tf('noText')}</Note>}
        <Row>
          <Field label={t('position')} htmlFor={id('p')}>
            <select id={id('p')} value={step.options.place} onChange={(e) => set({ place: e.target.value })}>
              {PLACES.map((p) => <option key={p} value={p}>{t(p)}</option>)}
            </select>
          </Field>
          <ColorInput label={t('color')} value={step.options.color} onValue={(v) => set({ color: v })} />
        </Row>
        <Row>
          <Slider id={id('s')} label={t('size')} unit="%" min={1} max={20} step={1} value={step.options.size} onValue={(v) => set({ size: v })} />
          <Slider id={id('o')} label={t('opacity')} unit="%" min={5} max={100} step={5} value={step.options.opacity} onValue={(v) => set({ opacity: v })} />
        </Row>
      </Stack>
    );
    case 'strip': return (
      <Field label={t('remove')} htmlFor={id('w')}>
        <select id={id('w')} value={step.options.what} onChange={(e) => set({ what: e.target.value })}>
          <option value="all">{t('removeAll')}</option>
          <option value="location">{t('removeLocation')}</option>
        </select>
      </Field>
    );
  }
}
