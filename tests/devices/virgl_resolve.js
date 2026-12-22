// ChromeOS Flex Canvas: only the first 228 rows of the transient 4x
// attachment were drawn. Resolving the whole surface erased rows 228..299.
import assert from "node:assert/strict";
import { GX } from "../../src/graphics_adapters/renderer_protocol.js";
import { Resource3D } from "../../src/graphics_adapters/virtio_gpu/virgl.js";
import { TARGET } from "../../src/graphics_adapters/virtio_gpu/virgl_caps.js";
import { VirglContext } from "../../src/graphics_adapters/virtio_gpu/virgl_context.js";

const surfaces = [1, 4].map((samples, id) =>
    new Resource3D(id, TARGET.TEXTURE_2D, 1, 0, 600, 300, 1, 1, 0, samples, 0));
const writes = [], commands = [];
const context = { resource: id => surfaces[id], virgl: { wrote: r => writes.push(r.id) } };
const sub = { gx: (op, args) => commands.push([op, ...args]) };
const blit = new Uint32Array([15, 0, 0, 0, 0, 1, 0, 0, 0, 600, 228, 1, 1, 0, 1, 0, 0, 0, 600, 228, 1]);
const run = () => VirglContext.prototype.blit.call(context, sub, blit);
run();
assert.deepEqual(commands.pop(), [GX.RESOLVE_RECT, 0, 0, 1, 0, 0, 0, 600, 228]);
blit[0] |= 1 << 10;
blit[1] = 10 | 30 << 16;
blit[2] = 450 | 260 << 16;
run();
assert.deepEqual(commands.pop(), [GX.RESOLVE_RECT, 0, 0, 1, 0, 10, 30, 450, 228]);
blit[1] = 240 << 16;
run();
assert.equal(commands.length, 0);
assert.deepEqual(writes, [0, 0]);
console.log("PASS: partial VirGL MSAA resolve, scissor intersection and empty clip");
