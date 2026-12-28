# 简体中文 (Chinese (Simplified))

Code `zh-Hans`. Read [the guide](../translating.md) first: it has the rules for every language.

## Tone

Address people as **你**. Leave it out where the sentence works without it.

## Words

Use the same word everywhere. Disagree with one? Open an issue first, because changing it means changing
every page.

| English | 简体中文 |
| --- | --- |
| tool | 工具 |
| flow | 流程 |
| on your device | 在你的设备上 |
| upload | 上传 |
| download | 下载 |
| browser | 浏览器 |
| file | 文件 |
| drop (a file) | 拖放 |
| browse (for a file) | 选择文件 |
| text | 文本 (文字 in tool names and for letters in a picture) |
| image / photo | 图片 / 照片 |
| page | 页, 页面 (of a website) |
| save | 保存 |
| offline | 离线 |
| settings | 设置 |
| favorites | 收藏 |
| password | 密码 |
| free | 免费 |
| AI model | AI 模型 |
| Nothing is uploaded. | 不会上传任何内容。 |

The name **TinyBench.Tools** and the names of formats (PDF, JSON, WebP) stay as they are.
Tool names are what people would search for in this language. A tool without a translated page yet keeps
its English name.

## Good to know

- Wording used in mainland China: "文件" (not "檔案"), "视频" (not "影片").
- Full-width punctuation: ，。？！（）. Quotes are “ ”.
- A space between Chinese and Latin letters or numbers: "合并 PDF 文件". Not next to full-width punctuation, and not before %.
- Lists use 、 and sentences end with 。 also in hints; buttons and labels have no full stop.
- An invoice is 账单. 发票 is an official tax document in China, which the tool can't make.
- Counting words needs help from the browser, because there are no spaces between them (`packages/tools/src/lib/words.ts`).
- Translate has no Chinese model. Text recognition and Transcribe do know Chinese.
