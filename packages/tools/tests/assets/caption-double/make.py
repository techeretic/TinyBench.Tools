# A scripted stand-in for the image description model (vision encoder, token embeddings, text
# encoder, merged decoder), for tests: the same inputs and outputs as the real exports, a
# byte-level vocabulary, and scripted answers. A mostly red image is "a red square", a mostly blue
# one "a blue circle"; the question (caption, description or objects) is read from the prompt.
import json, torch
from torch import nn

def b2u():
    bs = list(range(ord('!'), ord('~') + 1)) + list(range(ord('¡'), ord('¬') + 1)) + list(range(ord('®'), ord('ÿ') + 1))
    cs = bs[:]; n = 0
    for b in range(256):
        if b not in bs: bs.append(b); cs.append(256 + n); n += 1
    return {b: chr(c) for b, c in zip(bs, cs)}
B = b2u()
special = ['<s>', '<pad>', '</s>', '<unk>']
vocab = {t: i for i, t in enumerate(special)}
for b in range(256): vocab[B[b]] = len(vocab)
locs = [f'<loc_{i}>' for i in range(5)]
for l in locs: vocab[l] = len(vocab)
V = len(vocab)
def enc(text):
    out = []
    for part in __import__('re').split(r'(<loc_\d+>)', text):
        if part in vocab: out.append(vocab[part]); continue
        out += [vocab[B[b]] for b in part.encode()]
    return out
def ok(ids):
    seen = set()
    for i in range(len(ids) - 2):
        t = tuple(ids[i:i + 3])
        if t in seen: return False
        seen.add(t)
    return True
ANS = {  # [task][colour]
    0: ['A red square on white.', 'A blue circle on white.'],
    1: ['Bright red square. Plain white backdrop.', 'Big blue circle. Plain white backdrop.'],
    2: ['square<loc_1><loc_1><loc_3><loc_3>', 'circle<loc_1><loc_1><loc_3><loc_3>'],
}
L = 64
T = torch.full((3, 2, L), 2, dtype=torch.int64)
for t in ANS:
    for c in range(2):
        ids = enc(ANS[t][c]); assert ok(ids), ANS[t][c]; assert len(ids) < L
        T[t, c, :len(ids)] = torch.tensor(ids)
task_of = torch.zeros(V, dtype=torch.int64)
task_of[vocab[B[ord('D')]]] = 1
task_of[vocab[B[ord('L')]]] = 2
D, H, HD, NI = 8, 2, 4, 4

class Vision(nn.Module):
    def forward(s, pixel_values):
        red = pixel_values[:, 0].mean(); blue = pixel_values[:, 2].mean()
        f = torch.zeros(1, NI, D) + (blue - red).view(1, 1, 1) * torch.tensor([0, 1, 0, 0, 0, 0, 0, 0.]).view(1, 1, D)
        return f
class Embed(nn.Module):
    def forward(s, input_ids):
        return input_ids.float().unsqueeze(-1) * torch.tensor([1., 0, 0, 0, 0, 0, 0, 0]).view(1, 1, D)
class Enc(nn.Module):
    def forward(s, attention_mask, inputs_embeds):
        return inputs_embeds + attention_mask.float().unsqueeze(-1) * 0.0
class Dec(nn.Module):
    def __init__(s): super().__init__(); s.register_buffer('T', T); s.register_buffer('task_of', task_of)
    def forward(s, encoder_attention_mask, encoder_hidden_states, inputs_embeds, pdk, pdv, pek, pev, use_cache_branch):
        step = (pdk.sum() / (H * HD)).long()                                   # cache entries are ones
        colour = (encoder_hidden_states[0, 0, 1] > 0).long()
        task = s.task_of[encoder_hidden_states[0, NI + 1, 0].long()]
        idx = torch.clamp(step - 1, min=0, max=L - 1)
        nxt = s.T[task, colour, idx]
        tie = (encoder_attention_mask.sum() + inputs_embeds.sum() + pdv.sum() + pek.sum() + pev.sum()) * 0.0 + use_cache_branch.float().sum() * 0.0
        logits = (torch.arange(V) == nxt).float().view(1, 1, V) * 10.0 + tie
        one = torch.ones(1, H, 1, HD)
        n = encoder_hidden_states.shape[1]
        ekv = encoder_hidden_states[:, :, :1].unsqueeze(1).expand(1, H, n, HD) * 0.0
        return logits, torch.cat([pdk, one], 2), torch.cat([pdv, one], 2), ekv, ekv
kw = dict(opset_version=17, dynamo=False)
torch.onnx.export(Vision(), (torch.zeros(1, 3, 768, 768),), 'vision.onnx', input_names=['pixel_values'], output_names=['image_features'], **kw)
torch.onnx.export(Embed(), (torch.tensor([[0, 5, 2]]),), 'embed.onnx', input_names=['input_ids'], output_names=['inputs_embeds'], dynamic_axes={'input_ids': {1: 'n'}, 'inputs_embeds': {1: 'n'}}, **kw)
torch.onnx.export(Enc(), (torch.ones(1, 6, dtype=torch.int64), torch.zeros(1, 6, D)), 'encoder.onnx', input_names=['attention_mask', 'inputs_embeds'], output_names=['last_hidden_state'],
    dynamic_axes={'attention_mask': {1: 'n'}, 'inputs_embeds': {1: 'n'}, 'last_hidden_state': {1: 'n'}}, **kw)
pin = ['past_key_values.0.decoder.key', 'past_key_values.0.decoder.value', 'past_key_values.0.encoder.key', 'past_key_values.0.encoder.value']
pout = ['present.0.decoder.key', 'present.0.decoder.value', 'present.0.encoder.key', 'present.0.encoder.value']
z = torch.zeros(1, H, 0, HD); n = 8
torch.onnx.export(Dec(), (torch.ones(1, n, dtype=torch.int64), torch.zeros(1, n, D), torch.zeros(1, 1, D), z, z, z, z, torch.tensor([False])), 'decoder.onnx',
    input_names=['encoder_attention_mask', 'encoder_hidden_states', 'inputs_embeds'] + pin + ['use_cache_branch'], output_names=['logits'] + pout,
    dynamic_axes={'encoder_attention_mask': {1: 'n'}, 'encoder_hidden_states': {1: 'n'}, pin[0]: {2: 'p'}, pin[1]: {2: 'p'}, pin[2]: {2: 'pe'}, pin[3]: {2: 'pe'},
                  pout[0]: {2: 't'}, pout[1]: {2: 't'}, pout[2]: {2: 'n'}, pout[3]: {2: 'n'}}, **kw)
json.dump({'text_config': {'decoder_layers': 1, 'decoder_attention_heads': H, 'd_model': D, 'vocab_size': V}}, open('config.json', 'w'))
added = [{'id': vocab[t], 'content': t, 'special': True} for t in special + locs]
json.dump({'added_tokens': added, 'pre_tokenizer': {'type': 'ByteLevel'}, 'model': {'type': 'BPE', 'vocab': vocab, 'merges': []}}, open('tokenizer.json', 'w'), ensure_ascii=False)
print('ok', V)
