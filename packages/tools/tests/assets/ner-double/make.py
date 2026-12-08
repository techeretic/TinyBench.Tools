# A stand-in for the name recognition model, for tests: the same inputs and output as the real
# export (input_ids, attention_mask [1, n] → logits [1, n, 9]) with a tiny cased WordPiece
# vocabulary. It labels a few made-up words: "Zara" B-PER, "Quill" I-PER, "Vexford" B-LOC,
# "Omnicorp" B-ORG; everything else is O. Run: python3 make.py (writes model.onnx, tokenizer.json).
import json, string, torch
from torch import nn
special = ['[PAD]', '[UNK]', '[CLS]', '[SEP]', '[MASK]']
chars = list(string.ascii_letters + string.digits + string.punctuation) + ['é', 'á', 'ñ', 'ü', 'ö', '█']
words = ['Zara', 'Quill', 'Vexford', 'Omnicorp']
vocab = special + chars + ['##' + c for c in string.ascii_letters + string.digits + 'éáñüö'] + words
ids = {t: i for i, t in enumerate(vocab)}
labels = {'Zara': 1, 'Quill': 2, 'Vexford': 5, 'Omnicorp': 3}
class Ner(nn.Module):
    def __init__(s):
        super().__init__()
        w = torch.zeros(len(vocab), 9); w[:, 0] = 1.0
        for t, l in labels.items(): w[ids[t]] = 0; w[ids[t], l] = 1.0
        s.table = nn.Parameter(w)
    def forward(s, input_ids, attention_mask):
        return s.table[input_ids] + 0 * attention_mask.unsqueeze(-1)
torch.onnx.export(Ner(), (torch.zeros(1, 8, dtype=torch.long), torch.ones(1, 8, dtype=torch.long)), 'model.onnx', input_names=['input_ids', 'attention_mask'], output_names=['logits'],
                  dynamic_axes={'input_ids': {1: 'n'}, 'attention_mask': {1: 'n'}, 'logits': {1: 'n'}}, opset_version=17, dynamo=False)
json.dump({'normalizer': {'type': 'BertNormalizer', 'lowercase': False}, 'pre_tokenizer': {'type': 'BertPreTokenizer'},
           'model': {'type': 'WordPiece', 'unk_token': '[UNK]', 'continuing_subword_prefix': '##', 'max_input_chars_per_word': 100, 'vocab': ids}}, open('tokenizer.json', 'w'), ensure_ascii=False)
print('ok', len(vocab))
