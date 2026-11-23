"""Build an ONNX graph referencing the unmodified concatenated Magenta float32 shards."""

import argparse
import json
from pathlib import Path

import numpy as np
import onnx
from onnx import TensorProto, helper as h, numpy_helper


def convert(manifest):
    offsets = {}
    offset = 0
    for group in manifest:
        for entry in group["weights"]:
            assert entry["dtype"] == "float32" and "quantization" not in entry
            size = 4 * int(np.prod(entry["shape"]))
            offsets[entry["name"]] = (entry["shape"], offset, size)
            offset += size
    nodes, params, used = [], [], set()

    def weight(name):
        if name not in used:
            dims, start, size = offsets[name]
            tensor = TensorProto(name=name, data_type=TensorProto.FLOAT, dims=dims,
                                 data_location=TensorProto.EXTERNAL)
            for key, value in [("location", "weights.bin"), ("offset", str(start)), ("length", str(size))]:
                item = tensor.external_data.add()
                item.key, item.value = key, value
            params.append(tensor)
            used.add(name)
        return name

    def const(value, dtype=np.int64):
        name = f"constant_{len(params)}"
        params.append(numpy_helper.from_array(np.asarray(value, dtype=dtype), name=name))
        return name

    def op(kind, *args, **attrs):
        name = f"{kind}_{len(nodes)}"
        nodes.append(h.make_node(kind, list(args), [name], **attrs))
        return name

    def dense(x, prefix, activation):
        linear = op("Add", op("MatMul", x, weight(prefix+"/weights")), weight(prefix+"/biases"))
        return op(activation, linear)

    def cnn(scope):
        x = op("Unsqueeze", "mel", const([1]))
        for i, channels in enumerate([48, 48, 96]):
            layer = f"{scope}/conv{i}"
            kernel = op("Transpose", weight(layer+"/weights"), perm=[3, 2, 0, 1])
            x = op("Conv", x, kernel, pads=[1, 1, 1, 1])
            bn = layer+"/BatchNorm/"
            x = op("BatchNormalization", x, const(np.ones(channels), np.float32), weight(bn+"beta"),
                   weight(bn+"moving_mean"), weight(bn+"moving_variance"), epsilon=0.001)
            x = op("Relu", x)
            if i:
                x = op("MaxPool", x, kernel_shape=[1, 2], strides=[1, 2])
        x = op("Reshape", op("Transpose", x, perm=[0, 2, 3, 1]), const([-1, 1, 5472]))
        x = op("Slice", x, "first", "last", const([0]))
        return dense(x, scope+"/fc_end", "Relu")

    def lstm(x, scope, width, head):
        prefix = scope+"/cudnn_lstm/rnn/multi_rnn_cell/cell_0/cudnn_compatible_lstm_cell/"
        # TF uses input/cell/forget/output. ONNX uses input/output/forget/cell.
        gates = const(np.concatenate([np.arange(i*384,(i+1)*384) for i in [0,3,2,1]]))
        kernel = op("Gather", op("Transpose", weight(prefix+"kernel"),perm=[1,0]), gates, axis=0)
        w = op("Unsqueeze", op("Slice", kernel, const([0]), const([width]), const([1])), const([0]))
        r = op("Unsqueeze", op("Slice", kernel, const([width]), const([width+384]), const([1])), const([0]))
        bias = op("Gather", weight(prefix+"bias"), gates, axis=0)
        forget = np.zeros(4*384,dtype=np.float32)
        forget[2*384:3*384] = 1
        b = op("Unsqueeze", op("Concat", op("Add",bias,const(forget,np.float32)),
                              const(np.zeros(4*384),np.float32),axis=0),const([0]))
        nodes.append(h.make_node("LSTM",[x,w,r,b,"",scope+"_h",scope+"_c"],
                                 [scope+"_sequence",scope+"_next_h",scope+"_next_c"],hidden_size=384))
        return dense(op("Squeeze",scope+"_sequence",const([1])),scope+"/"+head,"Sigmoid")

    onsets = lstm(cnn("onsets"),"onsets",768,"onset_probs")
    activations = dense(cnn("frame"),"frame/activation_probs","Sigmoid")
    frames = lstm(op("Concat",onsets,activations,axis=2),"frame",176,"frame_probs")
    for value,name in [(onsets,"onset_probs"),(frames,"frame_probs")]:
        nodes.append(h.make_node("Squeeze",[value,const([1])],[name]))
    def tensor(name,dims,dtype=TensorProto.FLOAT):
        return h.make_tensor_value_info(name,dtype,dims)
    states = [scope+"_"+s for scope in ["onsets","frame"] for s in ["h","c"]]
    inputs=[tensor("mel",[1,"context",229]),tensor("first",[1],TensorProto.INT64),tensor("last",[1],TensorProto.INT64)]
    inputs += [tensor(name,[1,1,384]) for name in states]
    outputs=[tensor(name,["frames",88]) for name in ["onset_probs","frame_probs"]]
    outputs += [tensor(name.replace("_","_next_"),[1,1,384]) for name in states]
    model=h.make_model(h.make_graph(nodes,"onsets-and-frames-piano",inputs,outputs,params),
                       opset_imports=[h.make_opsetid("",14)],producer_name="AudioNotSurfYet")
    model.ir_version=8
    return model


if __name__ == "__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("checkpoint",type=Path)
    parser.add_argument("output",type=Path)
    args=parser.parse_args()
    manifest=json.loads((args.checkpoint/"weights_manifest.json").read_text(encoding="utf-8"))
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_bytes(convert(manifest).SerializeToString())
