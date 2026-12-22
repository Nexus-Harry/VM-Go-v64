// Partial texture updates use guest mip pitches, but GX transfers packed rows.
import assert from "node:assert/strict";
import { Resource3D, Virgl } from "../../src/graphics_adapters/virtio_gpu/virgl.js";
import { TARGET } from "../../src/graphics_adapters/virtio_gpu/virgl_caps.js";

function round_trip(format, box, level, stride, layer_stride, row_bytes, offsets)
{
    const r = new Resource3D(1, TARGET.TEXTURE_3D, format, 0, 32, 16, 4, 1, 1, 1, 0);
    const source = Uint8Array.from({ length: 8192 }, (_, i) => (i * 13 + (i >> 8)) & 255);
    const dest = new Uint8Array(source.length).fill(0xcc);
    const expected = dest.slice();
    const rows = offsets.map(at => {
        const data = source.slice(at, at + row_bytes);
        expected.set(data, at);
        return data;
    });
    const uploads = [];
    let reply;
    const virgl = Object.assign(Object.create(Virgl.prototype), {
        flush_big() {},
        request(callback) { reply = callback; return 1; },
        after_work(done) { done(); },
        gxw: { command(op, args, data) {
            if(data) uploads.push(data);
            else reply(uploads.shift());
        } },
    });
    const args = [r, box, level, offsets[0], stride, layer_stride];
    assert.equal(virgl.transfer_to_host(...args, (at, data, to, size) => {
        data.set(source.subarray(at, at + size), to);
        return true;
    }), true);
    assert.deepEqual(uploads.flatMap(data => [...data]), rows.flatMap(row => [...row]));
    let complete = false;
    virgl.transfer_from_host(...args, (at, data) => dest.set(data, at), () => complete = true);
    assert.ok(complete);
    assert.deepEqual(dest, expected);
}

round_trip(1, [3, 2, 0, 5, 3, 1], 0, 0, 0, 20, [268, 396, 524]);
round_trip(1, [0, 0, 0, 2, 2, 2], 1, 0, 0, 8, [0, 64, 512, 576]);
round_trip(1, [0, 0, 0, 2, 2, 2], 1, 24, 96, 8, [4, 28, 100, 124]);
round_trip(105, [4, 0, 0, 4, 8, 2], 1, 0, 0, 8, [8, 40, 72, 104]);
console.log("PASS: partial VirGL uploads and readbacks, mip, layer and compressed pitches");
