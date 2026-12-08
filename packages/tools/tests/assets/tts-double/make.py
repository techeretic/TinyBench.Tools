# A scripted stand-in for the speech model, for tests: the same inputs and output as the real
# export (input_ids, style, speed → waveform at 24 kHz), and its "speech" is a 0.025 s tone per
# phoneme token, so the length of the audio follows the text.
import json, torch
from torch import nn
class Tts(nn.Module):
    def forward(s, input_ids, style, speed):
        x = input_ids[0].float().unsqueeze(-1).expand(-1, 600)              # [n, 600]
        t = torch.arange(600).float().unsqueeze(0) / 24000.0
        wave = torch.sin(2 * 3.14159 * (200.0 + x * 5.0) * t) * 0.3
        tie = style.sum() * 0.0 + speed.sum() * 0.0
        return (wave + tie).reshape(-1)
torch.onnx.export(Tts(), (torch.tensor([[0, 5, 6, 0]], dtype=torch.int64), torch.zeros(1, 256), torch.ones(1)), 'model.onnx',
    input_names=['input_ids', 'style', 'speed'], output_names=['waveform'],
    dynamic_axes={'input_ids': {1: 'n'}, 'waveform': {0: 'samples'}}, opset_version=17, dynamo=False)
json.dump({'Hello': 'həlˈO', 'hello': 'həlˈO', 'world': 'wˈɜɹld', 'test': 'tˈɛst', 'this': 'ðˈɪs', 'is': 'ˈɪz', 'to': 'tˈu', 'A': 'ˈA', 'B': 'bˈi', 'C': 'sˈi'}, open('gold.json', 'w'), ensure_ascii=False)
json.dump({}, open('silver.json', 'w'))
print('ok')
