import { reserve_disk, finish_disk, delete_disk, create_reserved_disk, disk_path } from "./browser_disks.js";
import { config_images } from "./vm_store.js";
import { query_append } from "./emulator_bridge.js";

// Only the new installer copy belongs to this import. Never write to the supplied file.
async function import_flex(file, entry, id, signal, progress)
{
    const worker = new Worker("build/flex-import-worker.js" + query_append(), { type: "module" });
    const cancel = () => worker.postMessage({ cancel: true });
    try
    {
        signal.throwIfAborted();
        signal.addEventListener("abort", cancel);
        await new Promise((resolve, reject) => {
            worker.onerror = e => reject(new Error(e.message));
            worker.onmessage = ({ data }) => {
                if(data.error) reject(new Error(data.error));
                else if(data.done) resolve(undefined);
                else progress(data.progress);
            };
            worker.postMessage({ file, entry, id });
        });
        signal.throwIfAborted();
        return await finish_disk(id, "ChromeOS Flex USB · " + entry.name);
    }
    finally
    {
        signal.removeEventListener("abort", cancel);
        worker.terminate();
    }
}

// Mark only newly allocated disk ids. A crash after store.put must never reclaim
// a disk referenced by the saved VM (or another VM using the same image).
const lock = "v86-flex-import";
async function journal()
{
    return (await navigator.storage.getDirectory()).getDirectoryHandle("v86-flex-pending", { create: true });
}

async function recover(dir, store)
{
    const pending = [];
    for await (const name of dir.keys()) if(/^[a-f0-9-]{36}$/.test(name)) pending.push(name);
    if(!pending.length) return;
    const images = (await store.list()).flatMap(config_images);
    for(const id of pending)
    {
        if(!images.some(i => i.kind === "browser" && i.path === disk_path(id))) await delete_disk(id);
        await dir.removeEntry(id);
    }
}

export async function recover_flex(store)
{
    if(navigator.locks && navigator.storage?.getDirectory)
        await navigator.locks.request(lock, { ifAvailable: true }, async held => {
            if(held) await recover(await journal(), store);
        });
}

export async function create_flex(config, file, entry, handle, store, signal, progress)
{
    return navigator.locks.request(lock, { signal }, async () => {
        const dir = await journal();
        const disk = config.disks[0], usb = config.usb.disks[0];
        // Chrome can report usage + 10 GiB even when a 32 GiB sparse truncate succeeds.
        // Check the extraction budget and let OPFS decide the actual target allocation.
        const target = await reserve_disk(0, store);
        const source = entry.raw ? null : await reserve_disk(entry.size);
        const ids = source ? [target.id, source.id] : [target.id];
        try
        {
            for(const id of ids) await dir.getFileHandle(id, { create: true });
            signal.throwIfAborted();
            await create_reserved_disk(target.id, disk.image.size, config.name);
            if(source)
            {
                const image = await import_flex(file, entry, source.id, signal, progress);
                usb.image = { kind: "browser", path: image.path, size: image.size };
            }
            else if(handle) usb.image.handle = await store.put_handle(handle);
            disk.image.path = target.path;
            signal.throwIfAborted();
            const saved = await store.put(config);
            for(const id of ids) await dir.removeEntry(id).catch(() => {});
            return saved;
        }
        catch(e)
        {
            await recover(dir, store).catch(error => console.warn("Flex cleanup pending", error));
            throw e;
        }
    });
}
