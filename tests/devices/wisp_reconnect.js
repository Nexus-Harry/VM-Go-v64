// Exercise Wisp flow control without a network service.
import assert from "node:assert/strict";
import { WispNetworkAdapter } from "../../src/browser/wisp_network.js";

const sockets = [];
globalThis.WebSocket = class {
    static OPEN = 1;
    readyState = 0;
    sent = [];
    constructor() { sockets.push(this); }
    send(bytes) {
        assert.equal(this.readyState, 1);
        this.sent.push([bytes[0], bytes[1], bytes[5]]);
    }
    close() { this.readyState = 3; this.onclose?.(); }
    credit(id, n) { this.onmessage({ data: Uint8Array.of(3, id, 0, 0, 0, n, 0, 0, 0).buffer }); }
};
let retry;
globalThis.setTimeout = callback => (retry = callback);
globalThis.clearTimeout = timer => { if(timer === retry) retry = null; };

const adapter = new WispNetworkAdapter("wisp://test.invalid/", { register() {} });
const closed = [];
const connect = id => adapter.send_wisp_frame({
    type: "CONNECT", stream_id: id, hostname: "test.invalid", port: 443,
    close_callback: () => closed.push(id),
});
const send = (id, value) => adapter.send_wisp_frame({ type: "DATA", stream_id: id, data: Uint8Array.of(value) });
const first = sockets[0];
connect(1);
send(1, 7);
first.readyState = 1;
assert.equal(first.sent.length, 0);
first.credit(0, 1);
assert.deepEqual(first.sent, [[1, 1, 1], [2, 1, 7]]);
send(1, 8);
connect(2);
send(2, 9);
send(2, 10);
first.credit(2, 1);
assert.deepEqual(first.sent.slice(2), [[1, 2, 1], [2, 2, 9], [2, 2, 10]]);
first.close();
assert.deepEqual(closed, [1, 2]);
connect(3);
retry();
const second = sockets[1];
send(3, 11);
second.readyState = 1;
second.credit(0, 2);
second.credit(1, 1);
assert.deepEqual(second.sent, [[1, 3, 1], [2, 3, 11]]);
adapter.send_wisp_frame({ type: "CLOSE", stream_id: 3, reason: 2 });
assert.equal(adapter.connections[3], undefined);
second.onmessage({ data: Uint8Array.of(2, 3, 0, 0, 0, 5).buffer });
second.close();
adapter.destroy();
assert.equal(retry, null);
console.log("PASS: Wisp startup, separate credit queues, reconnect and teardown");
