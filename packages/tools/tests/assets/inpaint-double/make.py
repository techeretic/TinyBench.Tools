# A stand-in for the inpainting model, for tests: the same inputs and output as the real export
# (image 0..1 and mask 0/1 at 512 × 512 → output 0..255), and it "fills" masked pixels with green.
import torch
from torch import nn
class Fill(nn.Module):
    def forward(s, image, mask):
        green = torch.tensor([0.0, 200.0, 0.0]).view(1, 3, 1, 1)
        return image * 255.0 * (1 - mask) + green * mask
torch.onnx.export(Fill(), (torch.zeros(1, 3, 512, 512), torch.zeros(1, 1, 512, 512)), 'model.onnx', input_names=['image', 'mask'], output_names=['output'], opset_version=17, dynamo=False)
print('ok')
