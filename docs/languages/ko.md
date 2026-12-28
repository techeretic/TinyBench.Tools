# 한국어 (Korean)

Code `ko`. Read [the guide](../translating.md) first: it has the rules for every language.

## Tone

Use the polite **해요** style in sentences ("선택하세요") and nouns on buttons ("병합"). Don't write "당신".

## Words

Use the same word everywhere. Disagree with one? Open an issue first, because changing it means changing
every page.

| English | 한국어 |
| --- | --- |
| tool | 도구 |
| flow | 플로 |
| on your device | 기기에서 |
| upload | 업로드 |
| download | 다운로드 |
| browser | 브라우저 |
| file | 파일 |
| drop (a file) | 놓기 |
| browse (for a file) | 찾아보기 |
| text | 텍스트 |
| image / photo | 이미지 / 사진 |
| page | 페이지 |
| save | 저장 |
| offline | 오프라인 |
| settings | 설정 |
| favorites | 즐겨찾기 |
| password | 비밀번호 |
| free | 무료 |
| AI model | AI 모델 |
| Nothing is uploaded. | 아무것도 업로드되지 않아요. |

The name **TinyBench.Tools** and the names of formats (PDF, JSON, WebP) stay as they are.
Tool names are what people would search for in this language. A tool without a translated page yet keeps
its English name.

## Good to know

- Endings depend on the sound before them, so don't attach 을/를 or 이/가 to a value: write "파일 이름: {name}", or use a noun in between, "{name} 파일을".
- Spaces as in standard Korean: "PDF 병합".
- Counting words stay with the number: "{n}개", "{n}페이지", "사진 {n}장".
- No space before a bracket: "다시 다운로드({size})".
- Lines break between words only. `design-system/scripts.css` takes care of that.
- Translate has no Korean model. Text recognition and Transcribe do know Korean.
