#!/usr/bin/env python3
"""site/shared/scan-weights.bin from fenshot's model (run once per model; needs `pip install onnx numpy`).

  python3 tools/scan/weights.py <path to chess-tiles-v2.onnx>

The model is in the npm package @scoriiu/fenshot (0.1.6: model/chess-tiles-v2.onnx, sha256 883f6a8e639e6d6b6399b3fda0508ad7
72e3c6f9cefa2e678a13f27b9fa6248d). Writes its ten weight arrays as little-endian float32, in the order entry.mjs reads
them (conv1-3 weight and bias, fc1, fc2), 321,485 numbers. tests/scan.js then checks the JavaScript network against
onnxruntime's outputs (tests/fixtures/scan.json)."""
import hashlib, os, sys
import numpy as np, onnx
from onnx import numpy_helper

ORDER = ['net.conv1.weight', 'net.conv1.bias', 'net.conv2.weight', 'net.conv2.bias', 'net.conv3.weight', 'net.conv3.bias',
         'net.fc1.weight', 'net.fc1.bias', 'net.fc2.weight', 'net.fc2.bias']
SHAPES = {'net.conv1.weight': (32, 1, 3, 3), 'net.conv2.weight': (64, 32, 3, 3), 'net.conv3.weight': (64, 64, 3, 3),
          'net.fc1.weight': (256, 1024), 'net.fc2.weight': (13, 256)}
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'site', 'shared', 'scan-weights.bin')

m = onnx.load(sys.argv[1])
W = {t.name: numpy_helper.to_array(t) for t in m.graph.initializer}
ops = [n.op_type for n in m.graph.node]
assert ops == ['Shape', 'Reshape', 'Conv', 'Relu', 'MaxPool', 'Conv', 'Relu', 'MaxPool', 'Conv', 'Relu', 'MaxPool', 'Concat',
               'Reshape', 'Gemm', 'Relu', 'Gemm', 'Softmax'], 'not the network entry.mjs runs: ' + ' '.join(ops)
for k, s in SHAPES.items():
    assert W[k].shape == s, (k, W[k].shape)
arr = np.concatenate([W[k].astype('<f4').ravel() for k in ORDER])
arr.tofile(OUT)
print(f'{OUT}: {arr.size} numbers, sha256 {hashlib.sha256(open(OUT, "rb").read()).hexdigest()}')
