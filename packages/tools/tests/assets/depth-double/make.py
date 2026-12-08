# A stand-in for the depth model, for tests: the same input and output as the real export
# (pixel_values [1, 3, H, W] normalized → predicted_depth [1, H, W], bigger = nearer), and its
# "depth" is simply the red channel: red things are near, everything else far.
import torch
from torch import nn
class Depth(nn.Module):
    def forward(s, pixel_values):
        return pixel_values[:, 0] * 0.229 + 0.485
torch.onnx.export(Depth(), (torch.zeros(1, 3, 518, 518),), 'model.onnx', input_names=['pixel_values'], output_names=['predicted_depth'],
                  dynamic_axes={'pixel_values': {2: 'h', 3: 'w'}, 'predicted_depth': {1: 'h', 2: 'w'}}, opset_version=17, dynamo=False)
print('ok')
