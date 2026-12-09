# A stand-in for the photo noise model, for tests: the same input and output as the real export
# (serving_default_args_0 [1,3,256,256] → serving_default_output_0_output [1,3,256,256], float32,
# 0–1), but it only blurs each channel with a 5 × 5 box and zero padding, so its outermost two
# pixels come out dark. The tiling must hide those edges completely (no seams), and a blurred
# photo is "less noisy", so the rest of the tool works as with the real model.
import torch
from torch import nn
class Blur(nn.Module):
    def __init__(s):
        super().__init__()
        s.c = nn.Conv2d(3, 3, 5, padding=2, groups=3, bias=False)
        with torch.no_grad(): s.c.weight.fill_(1 / 25)
    def forward(s, x): return s.c(x)
torch.onnx.export(Blur(), (torch.zeros(1, 3, 256, 256),), 'model.onnx', input_names=['serving_default_args_0'], output_names=['serving_default_output_0_output'], opset_version=17, dynamo=False)
print('ok')
