// No socket or server required. Use a real TCPConnection with a recording relay.
import assert from "node:assert/strict";
import { TCPConnection, create_eth_encoder_buf } from "../../src/browser/fake_network.js";
import { WispNetworkAdapter } from "../../src/browser/wisp_network.js";

function setup(port, defer_https = true)
{
    const frames = [], packets = [];
    const adapter = Object.assign(Object.create(WispNetworkAdapter.prototype), {
        defer_https, last_stream: 1, tcp_conn: {}, eth_encoder_buf: create_eth_encoder_buf(),
        send_wisp_frame(frame) { frames.push(frame); },
        receive(data) { packets.push(data.slice()); },
    });
    const conn = Object.assign(new TCPConnection(adapter), {
        tuple: "test", sport: port, dport: 45001,
        hsrc: new Uint8Array(6), hdest: new Uint8Array(6),
        psrc: Uint8Array.of(192, 0, 2, 1), pdest: Uint8Array.of(192, 0, 2, 2),
        last: { tcp: { seq: 80, winsize: 65535 } },
    });
    adapter.on_tcp_connection(conn);
    packets.length = 0;
    function ack(bytes, winsize = 65535, tcp_data = new Uint8Array())
    {
        conn.process({ tcp: { seq: conn.ack, ack: true, ackn: 1338 + bytes, winsize }, tcp_data });
    }
    return { conn, frames, packets, ack };
}

for(const test of [setup(22), setup(443, false)]) assert.equal(test.frames[0].type, "CONNECT");
const unused = setup(443);
unused.conn.on_close();
assert.equal(unused.frames.length, 0);

const { frames, packets, ack, conn: connection } = setup(443);
ack(0);
assert.equal(frames.length, 0);
ack(0, 3200, Uint8Array.of(1));
ack(0, 3200, Uint8Array.of(2));
assert.deepEqual(frames.map(f => f.type), ["CONNECT", "DATA", "DATA"]);
assert.equal(frames[0].hostname, "192.0.2.1");
packets.length = 0;
const payload = Uint8Array.from({ length: 12000 }, (_, i) => i % 251);
frames[0].data_callback(payload.subarray(0, 6000));
assert.equal(packets.length, 3);
ack(1400, 0);
ack(1400, 3200);
ack(4600);
frames[0].data_callback(payload.subarray(6000));
frames[0].close_callback();
let sent = 0;
for(const packet of packets)
{
    assert.equal(new DataView(packet.buffer).getUint32(38), 1338 + sent);
    assert.equal(packet[47] & 1, 0);
    const data = packet.subarray(54, 14 + new DataView(packet.buffer).getUint16(16));
    assert.deepEqual(data, payload.subarray(sent, sent + data.length));
    sent += data.length;
}
assert.equal(sent, payload.length);
ack(sent);
assert.equal(packets.at(-1)[47] & 1, 1);
ack(sent + 1);
connection.release();

console.log("PASS: Wisp deferred open, cumulative ACK, window, ring wrap and delayed FIN");

// The guest closes while a response is queued. Even without a Wisp
// acknowledgement, drain it, deliver FIN and retire the TCP tuple.
const closing = setup(443);
closing.ack(0, 65535, Uint8Array.of(1));
closing.frames[0].data_callback(new Uint8Array(100000));
const c = closing.conn;
c.process({ tcp: { ack: true, ackn: 1338, seq: c.ack, fin: true, winsize: 65535 }, tcp_data: new Uint8Array() });
assert.equal(closing.frames.at(-1).type, "CLOSE");
assert.ok(c.in_active_close);
for(let i = 0; i < 20 && c.pending; i++) closing.ack(c.seq - 1338 + c.pending);
assert.equal(c.send_buffer.length, 0);
assert.ok(c.send_buffer.buffer.length <= 65536);
closing.ack(100001);
assert.equal(c.net.tcp_conn.test, undefined);

// If the relay closes first, a guest that stops acknowledging the response
// must not pin the remaining download. Progress buys another drain interval.
const remote = setup(80);
remote.ack(0);
remote.frames[0].data_callback(new Uint8Array(100000));
const original_timeout = globalThis.setTimeout;
const timers = [];
try
{
    globalThis.setTimeout = (fn, ms) => { assert.equal(ms, 60000); timers.push(fn); return timers.length; };
    remote.frames[0].close_callback();
    assert.equal(timers.length, 1);
    remote.ack(remote.conn.pending);
    timers.shift()();
    assert.equal(remote.conn.net.tcp_conn.test, remote.conn);
    timers.shift()();
    assert.equal(remote.conn.net.tcp_conn.test, undefined);
}
finally
{
    globalThis.setTimeout = original_timeout;
}
console.log("PASS: Wisp releases stalled downloads after either endpoint closes");
