# A stand-in for the studio noise model, for tests: the same inputs and outputs as the real export
# (feat_erb [1,1,T,32], feat_spec [1,2,T,96] → erb_mask [1,1,T,32], df_coefs [1,5,T,96,2]), but it
# passes the sound through unchanged: every band gain is 1 and the deep filter keeps only the
# current frame. So the cleaned audio must equal the input, which checks all the processing around it.
import torch
from torch import nn
class PassThrough(nn.Module):
    def forward(s, feat_erb, feat_spec):
        mask = torch.ones_like(feat_erb) + 0 * feat_spec.sum()
        z = torch.zeros_like(feat_spec[:, :1])  # [1, 1, T, 96]
        one = z + 1
        taps = [z, z, one, z, z]  # frames t-2 … t+2: only t
        real = torch.cat(taps, 1)
        coefs = torch.stack([real, torch.zeros_like(real)], -1) + 0 * feat_erb.sum()
        return mask, coefs
torch.onnx.export(PassThrough(), (torch.zeros(1, 1, 50, 32), torch.zeros(1, 2, 50, 96)), 'model.onnx', input_names=['feat_erb', 'feat_spec'], output_names=['erb_mask', 'df_coefs'],
                  dynamic_axes={'feat_erb': {2: 't'}, 'feat_spec': {2: 't'}, 'erb_mask': {2: 't'}, 'df_coefs': {2: 't'}}, opset_version=17, dynamo=False)
print('ok')
