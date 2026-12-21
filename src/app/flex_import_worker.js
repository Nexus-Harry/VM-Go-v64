import { zip_stream } from "../android/zip.js";
import { check_flex, file_reader } from "./flex_image.js";

let cancelled = false;
self.onmessage = async ({ data }) => {
    if(data.cancel) { cancelled = true; return; }
    const { file, entry, id } = data;
    let handle;
    try
    {
        const root = await navigator.storage.getDirectory();
        const dir = await (await root.getDirectoryHandle("v86")).getDirectoryHandle("disks");
        handle = await dir.getFileHandle(id + ".img", { create: true });
        let at = 0, next = 0;
        const stream = await handle.createSyncAccessHandle();
        try
        {
            await zip_stream(file_reader(file), entry, async bytes => {
                if(cancelled) throw new Error("Cancelled");
                if(at + bytes.length > entry.size) throw new Error("ZIP output exceeds declared size");
                if(stream.write(bytes, { at }) !== bytes.length) throw new Error("Incomplete recovery disk write");
                at += bytes.length;
                if(at >= next)
                {
                    self.postMessage({ progress: at });
                    next = at + (32 << 20);
                }
            });
        }
        finally { stream.close(); }
        await check_flex(await handle.getFile());
        self.postMessage({ done: true });
    }
    catch(e) { self.postMessage({ error: e.message }); }
};
