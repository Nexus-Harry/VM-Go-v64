import { reserve_disk, finish_disk, delete_disk } from "./browser_disks.js";
import { query_append } from "./emulator_bridge.js";

// Only the new installer copy belongs to this import. Never write to the supplied file.
export async function import_flex(file, entry, store, signal, progress)
{
    const { id } = await reserve_disk(entry.size, store);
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
    catch(e)
    {
        await delete_disk(id);
        throw e;
    }
    finally
    {
        signal.removeEventListener("abort", cancel);
        worker.terminate();
    }
}
