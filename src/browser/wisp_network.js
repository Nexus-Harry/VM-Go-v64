import { LOG_NET } from "../const.js";
import { dbg_log } from "../log.js";

import {
    create_eth_encoder_buf,
    handle_fake_networking,
    TCPConnection,
    TCP_STATE_SYN_RECEIVED,
} from "./fake_network.js";

// For Types Only
import { BusConnector } from "../bus.js";

/**
 * @constructor
 *
 * @param {String} wisp_url
 * @param {BusConnector} bus
 * @param {*=} config
 */
export function WispNetworkAdapter(wisp_url, bus, config)
{
    this.last_stream = 1;
    this.connections = {0: {congestion: 0}};
    this.reconnect_timer = null;
    this.register_ws(wisp_url);

    config = config || {};
    this.bus = bus;
    this.defer_https = !!config["defer_https"];
    this.id = config.id || 0;
    this.router_mac = new Uint8Array((config.router_mac || "52:54:0:1:2:3").split(":").map(function(x) { return parseInt(x, 16); }));
    this.router_ip = new Uint8Array((config.router_ip || "192.168.86.1").split(".").map(function(x) { return parseInt(x, 10); }));
    this.vm_ip = new Uint8Array((config.vm_ip || "192.168.86.100").split(".").map(function(x) { return parseInt(x, 10); }));
    this.masquerade = config.masquerade === undefined || !!config.masquerade;
    this.vm_mac = new Uint8Array(6);
    this.dns_method = config.dns_method || "doh";
    this.doh_server = config.doh_server;
    this.tcp_conn = {};
    this.mtu = config.mtu;
    this.eth_encoder_buf = create_eth_encoder_buf(this.mtu);

    this.bus.register("net" + this.id + "-mac", function(mac) {
        this.vm_mac = new Uint8Array(mac.split(":").map(function(x) { return parseInt(x, 16); }));
    }, this);
    this.bus.register("net" + this.id + "-send", function(data) {
        this.send(data);
    }, this);
}

WispNetworkAdapter.prototype.register_ws = function(wisp_url) {
    this.wispws = new WebSocket(wisp_url.replace("wisp://", "ws://").replace("wisps://", "wss://"));
    this.wispws.binaryType = "arraybuffer";
    this.wispws.onmessage = (event) => {
        this.process_incoming_wisp_frame(new Uint8Array(event.data));
    };
    this.wispws.onclose = () => {
        // Stream IDs and flow-control credits belong to one WebSocket.
        // Never replay an old stream on the new connection.
        const previous = this.connections;
        this.connections = {0: {congestion: 0}};
        this.reconnect_timer = setTimeout(() => {
            this.reconnect_timer = null;
            this.register_ws(wisp_url);
        }, 10000);
        for(const stream of Object.values(previous)) stream.close_callback?.(0x03);
    };
};

WispNetworkAdapter.prototype.send_packet = function(data, type, stream_id) {
    const stream = this.connections[stream_id];
    if(!stream || !this.wispws) return;
    if(this.wispws.readyState !== WebSocket.OPEN || !this.connections[0].congestion ||
        stream.queue.length || type === "DATA" && !stream.congestion)
    {
        stream.queue.push({data, type});
        return;
    }
    if(type === "DATA") stream.congestion--;
    this.wispws.send(data);
    // CLOSE has no mandatory acknowledgement. Drop the closures retaining
    // the TCP peer as soon as our final frame has been sent.
    if(type === "CLOSE") delete this.connections[stream_id];
};

WispNetworkAdapter.prototype.process_incoming_wisp_frame = function(frame) {
    const view = new DataView(frame.buffer);
    const stream_id = view.getUint32(1, true);
    switch(frame[0]) {
        case 1: // CONNECT
            // The server should never send this actually
            dbg_log("Server sent client-only packet CONNECT", LOG_NET);
            break;
        case 2: // DATA
            if(this.connections[stream_id])
                this.connections[stream_id].data_callback(frame.slice(5));
            // Late in-flight DATA can cross our CLOSE.
            break;
        case 3: // CONTINUE
        {
            const credit = view.getUint32(5, true);
            if(!this.connections[stream_id]) break;
            if(stream_id === 0) this.connections[0].congestion = credit;
            // The initial CONTINUE also unblocks streams created while
            // connecting. Later credits only release their own stream.
            const ids = stream_id ? [stream_id] : Object.keys(this.connections).map(Number);
            for(const id of ids)
            {
                if(!id) continue;
                const stream = this.connections[id];
                stream.congestion = credit;
                const queue = stream.queue;
                stream.queue = [];
                for(const packet of queue) this.send_packet(packet.data, packet.type, id);
            }
            break;
        }
        case 4: // CLOSE
            if(this.connections[stream_id])
                this.connections[stream_id].close_callback(view.getUint8(5));
            delete this.connections[stream_id];
            break;
        case 5: // PROTOEXT
            dbg_log("got a wisp V2 upgrade request, ignoring", LOG_NET);
            // Not responding, this is wisp v1 client not wisp v2;
            break;
        default:
            dbg_log("Wisp server returned unknown packet: " + frame[0], LOG_NET);
    }
};


// FrameObj will be the following
// FrameObj.stream_id (number)
//
// FrameObj.type -- CONNECT
//      FrameObj.hostname (string)
//      FrameObj.port (number)
//      FrameObj.data_callback (function (Uint8Array))
//      FrameObj.close_callback (function (number)) OPTIONAL
//
//
// FrameObj.type -- DATA
//      FrameObj.data (Uint8Array)
//
// FrameObj.type -- CLOSE
//      FrameObj.reason (number)
//
//

WispNetworkAdapter.prototype.send_wisp_frame = function(frame_obj) {
    let full_packet;
    let view;
    switch(frame_obj.type) {
        case "CONNECT":
            const hostname_buffer = new TextEncoder().encode(frame_obj.hostname);
            full_packet = new Uint8Array(5 + 1 + 2 + hostname_buffer.length);
            view = new DataView(full_packet.buffer);
            view.setUint8(0, 0x01);                       // TYPE
            view.setUint32(1, frame_obj.stream_id, true); // Stream ID
            view.setUint8(5, 0x01);                       // TCP
            view.setUint16(6, frame_obj.port, true);      // PORT
            full_packet.set(hostname_buffer, 8);          // hostname

            // Setting callbacks
            this.connections[frame_obj.stream_id] = {
                data_callback: frame_obj.data_callback,
                close_callback: frame_obj.close_callback,
                queue: [],
                congestion: this.connections[0].congestion
            };
            break;
        case "DATA":
            full_packet = new Uint8Array(5 + frame_obj.data.length);
            view = new DataView(full_packet.buffer);
            view.setUint8(0, 0x02);                       // TYPE
            view.setUint32(1, frame_obj.stream_id, true); // Stream ID
            full_packet.set(frame_obj.data, 5);           // Actual data
            break;
        case "CLOSE":
            full_packet = new Uint8Array(5 + 1);
            view = new DataView(full_packet.buffer);
            view.setUint8(0, 0x04);                       // TYPE
            view.setUint32(1, frame_obj.stream_id, true); // Stream ID
            view.setUint8(5, frame_obj.reason);           // Packet size
            break;
        default:
            dbg_log("Client tried to send unknown packet: " + frame_obj.type, LOG_NET);

    }
    this.send_packet(full_packet, frame_obj.type, frame_obj.stream_id);
};

WispNetworkAdapter.prototype.destroy = function()
{
    clearTimeout(this.reconnect_timer);
    if(this.wispws) {
        this.wispws.onmessage = null;
        this.wispws.onclose = null;
        this.wispws.close();
        this.wispws = null;
    }
};

/**
 * @param {TCPConnection} conn
 */
WispNetworkAdapter.prototype.on_tcp_connection = function(conn)
{
    // A slow guest can spend most of the server's idle timeout between
    // the virtual SYN and its first TLS bytes. Only defer client-first
    // connections. Other protocols may require a greeting from the server.
    const deferred = this.defer_https && conn.sport === 443;
    // Either endpoint can close first. Keep delivering queued data while
    // the guest acknowledges it, but bound the lifetime of stalled queues.
    const finish = () => {
        if(conn.in_active_close) return;
        conn.expire_if_stalled();
        conn.close();
    };
    const connect = () => {
        conn.stream_id = this.last_stream++;
        this.send_wisp_frame({
            type: "CONNECT",
            stream_id: conn.stream_id,
            hostname: conn.psrc.join("."),
            port: conn.sport,
            data_callback: (data) => {
                conn.write(data);
            },
            close_callback: finish
        });
    };
    if(deferred) conn.max_segments = 6;
    else connect();

    conn.on("data", data => {
        if(data.length !== 0) {
            if(conn.stream_id === undefined) connect();
            this.send_wisp_frame({
                type: "DATA",
                stream_id: conn.stream_id,
                data: data
            });
        }
    });

    conn.on_close = () => {
        if(conn.stream_id === undefined) return;
        this.send_wisp_frame({
            type: "CLOSE",
            stream_id: conn.stream_id,
            reason: 0x02    // 0x02: Voluntary stream closure
        });
    };

    // WISP doesn't implement shutdown, use close as workaround
    conn.on_shutdown = () => {
        conn.on_close();
        finish();
    };

    conn.accept();
    return true;
};

/**
 * @param {Uint8Array} data
 */
WispNetworkAdapter.prototype.send = function(data)
{
    // TODO: forward UDP traffic to WISP server once this WISP client supports UDP
    handle_fake_networking(data, this);
};

/**
 * @param {Uint8Array} data
 */
WispNetworkAdapter.prototype.receive = function(data)
{
    this.bus.send("net" + this.id + "-receive", new Uint8Array(data));
};
