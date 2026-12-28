# मराठी (Marathi)

Code `mr`. Read [the guide](../translating.md) first: it has the rules for every language.

## Tone

Address people as **तुम्ही**, with polite instructions: "निवडा", "सोडा" (not "निवड").

## Words

Use the same word everywhere. Disagree with one? Open an issue first, because changing it means changing
every page.

| English | मराठी |
| --- | --- |
| tool | टूल |
| flow | फ्लो |
| on your device | तुमच्या डिव्हाइसवर |
| upload | अपलोड करणे |
| download | डाउनलोड करणे |
| browser | ब्राउझर |
| file | फाइल |
| drop (a file) | सोडा |
| browse (for a file) | निवडा |
| text | मजकूर |
| image / photo | इमेज / फोटो |
| page | पान |
| save | सेव्ह करणे |
| offline | ऑफलाइन |
| settings | सेटिंग्ज |
| favorites | आवडते |
| password | पासवर्ड |
| free | मोफत |
| AI model | AI मॉडेल |
| Nothing is uploaded. | काहीही अपलोड होत नाही. |

The name **TinyBench.Tools** and the names of formats (PDF, JSON, WebP) stay as they are.
Tool names are what people would search for in this language. A tool without a translated page yet keeps
its English name.

## Good to know

- Everyday Marathi, with the English computer words people really use in Devanagari (फाइल, ब्राउझर). It is not Hindi
  with other endings: "मजकूर" and "पान", not "टेक्स्ट" and "पेज"; "आणि", not "और".
- No dot under letters (फाइल, not फ़ाइल). The full stop is ".", not ।
- The vowel in "app" is ॲ (one character, U+0972): ॲप, ॲड्रेस.
- Digits are 0–9. Browsers write Marathi numbers as १२३, so `locale()` in `packages/tools/src/i18n/index.ts` asks for 0–9:
  people type and copy those.
- Endings join the word: "मराठीमध्ये", "फाइलमधून". After Latin letters or a value, leave a space: "PDF मध्ये", "{name} साठी".
- Text recognition reads Marathi with the Hindi data, which has the same letters. Translate has no Marathi model.
