# A stand-in tokenizer for Token Counter tests: byte-level BPE with the 256 byte tokens, a few
# merges ("the", " the", "ll", "hello"), the 100k-style split pattern, two chat special tokens,
# and a ChatML chat template. Run: python3 make.py (writes tokenizer.json, tokenizer_config.json).
import json
bs = list(range(33, 127)) + list(range(161, 173)) + list(range(174, 256))
cs = bs[:]; n = 0
for b in range(256):
    if b not in bs: bs.append(b); cs.append(256 + n); n += 1
byte = {b: chr(c) for b, c in zip(bs, cs)}
vocab = {byte[b]: b for b in range(256)}
merges = [('t', 'h'), ('th', 'e'), (byte[32], 'the'), ('l', 'l'), ('h', 'e'), ('he', 'll'), ('hell', 'o')]
for a, b in merges: vocab[a + b] = len(vocab)
added = [{'id': len(vocab), 'content': '<|im_start|>', 'special': True}, {'id': len(vocab) + 1, 'content': '<|im_end|>', 'special': True}]
pattern = "(?i:'s|'t|'re|'ve|'m|'ll|'d)|[^\\r\\n\\p{L}\\p{N}]?\\p{L}+|\\p{N}{1,3}| ?[^\\s\\p{L}\\p{N}]+[\\r\\n]*|\\s*[\\r\\n]+|\\s+(?!\\S)|\\s+"
json.dump({'added_tokens': added, 'normalizer': None,
           'pre_tokenizer': {'type': 'Sequence', 'pretokenizers': [{'type': 'Split', 'pattern': {'Regex': pattern}, 'behavior': 'Removed', 'invert': True}, {'type': 'ByteLevel', 'add_prefix_space': False, 'use_regex': False}]},
           'model': {'type': 'BPE', 'vocab': vocab, 'merges': [f'{a} {b}' for a, b in merges]}}, open('tokenizer.json', 'w'), ensure_ascii=False)
json.dump({'chat_template': "{% for m in messages %}{{ '<|im_start|>' + m['role'] + '\\n' + m['content'] + '<|im_end|>\\n' }}{% endfor %}{% if add_generation_prompt %}{{ '<|im_start|>assistant\\n' }}{% endif %}"}, open('tokenizer_config.json', 'w'))
print(len(vocab))
