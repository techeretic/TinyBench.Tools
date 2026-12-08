# A scripted stand-in for a translation model pair (encoder + merged decoder), for tests: the
# same inputs and outputs as the real exports, a character-level vocabulary, and its
# "translation" is the input with ASCII letters upper-cased, token for token.
import json, string, torch
from torch import nn
chars = string.ascii_letters + string.digits + ".,!?;:'\"()-–—…&%$/@#*+=<>[]{}|_~`^¡¿áéíóúñü"
pieces = ['</s>', '<unk>']
for c in chars: pieces += ['▁' + c, c]
pieces.append('<pad>')
ids = {p: i for i, p in enumerate(pieces)}
V, PAD = len(pieces), len(pieces) - 1
table = torch.arange(V)
for p, i in ids.items():
    if p not in ('</s>', '<unk>', '<pad>') and p.lower() == p and p.upper() in ids: table[i] = ids[p.upper()]
L, H, HD = 1, 1, 2
class Enc(nn.Module):
    def forward(s, input_ids, attention_mask):
        x = input_ids.float().unsqueeze(-1)                       # [1, n, 1]: the token id
        return torch.cat([x, attention_mask.float().unsqueeze(-1) * 0.0], dim=-1)
class Dec(nn.Module):
    def __init__(s): super().__init__(); s.register_buffer('t', table.to(torch.int64))
    def forward(s, encoder_attention_mask, input_ids, encoder_hidden_states, pdk, pdv, pek, pev, use_cache_branch):
        n = encoder_hidden_states.shape[1]
        step = pdk.sum() / HD                                      # cache entries are ones
        sel = (torch.arange(n).float() == step).float()
        src = (encoder_hidden_states[0, :, 0] * sel).sum().long()
        nxt = s.t[src]
        tie = (encoder_attention_mask.sum() + input_ids.sum()).float() * 0.0 + use_cache_branch.float().sum() * 0.0 + (pek.sum() + pev.sum()) * 0.0
        logits = (torch.arange(V) == nxt).float().view(1, 1, V) * 10.0 + tie
        one = torch.ones(1, H, 1, HD)
        enc_kv = encoder_hidden_states[:, :, :1].unsqueeze(1).expand(1, H, n, HD) * 0.0
        return logits, torch.cat([pdk, one], 2), torch.cat([pdv, one], 2), enc_kv, enc_kv
n = 4
torch.onnx.export(Enc(), (torch.tensor([[5, 6, 7, 0]]), torch.ones(1, n, dtype=torch.int64)), 'encoder.onnx',
    input_names=['input_ids', 'attention_mask'], output_names=['last_hidden_state'],
    dynamic_axes={'input_ids': {1: 'n'}, 'attention_mask': {1: 'n'}, 'last_hidden_state': {1: 'n'}}, opset_version=17, dynamo=False)
pin = ['past_key_values.0.decoder.key', 'past_key_values.0.decoder.value', 'past_key_values.0.encoder.key', 'past_key_values.0.encoder.value']
pout = ['present.0.decoder.key', 'present.0.decoder.value', 'present.0.encoder.key', 'present.0.encoder.value']
z = torch.zeros(1, H, 0, HD)
dyn = {'encoder_attention_mask': {1: 'n'}, 'encoder_hidden_states': {1: 'n'}, pin[0]: {2: 'p'}, pin[1]: {2: 'p'}, pin[2]: {2: 'pe'}, pin[3]: {2: 'pe'},
       pout[0]: {2: 't'}, pout[1]: {2: 't'}, pout[2]: {2: 'n'}, pout[3]: {2: 'n'}}
torch.onnx.export(Dec(), (torch.ones(1, n, dtype=torch.int64), torch.tensor([[PAD]]), torch.zeros(1, n, 2), z, z, z, z, torch.tensor([False])), 'decoder.onnx',
    input_names=['encoder_attention_mask', 'input_ids', 'encoder_hidden_states'] + pin + ['use_cache_branch'], output_names=['logits'] + pout,
    dynamic_axes=dyn, opset_version=17, dynamo=False)
json.dump({'decoder_layers': L, 'decoder_attention_heads': H, 'd_model': HD * H, 'decoder_start_token_id': PAD, 'eos_token_id': 0, 'pad_token_id': PAD, 'vocab_size': V}, open('config.json', 'w'))
tok = {'added_tokens': [{'id': 0, 'content': '</s>', 'special': True}, {'id': 1, 'content': '<unk>', 'special': True}, {'id': PAD, 'content': '<pad>', 'special': True}],
       'model': {'type': 'Unigram', 'unk_id': 1, 'vocab': [[p, 0.0 if p in ('</s>', '<unk>', '<pad>') else -1.0] for p in pieces]}}
json.dump(tok, open('tokenizer.json', 'w'), ensure_ascii=False)
print('ok', V)
