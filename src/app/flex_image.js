// Local Reven recovery media. Offsets are byte numbers, including above 4 GiB.
import { gpt_partitions } from "../android/gpt.js";
import { zip_entries } from "../android/zip.js";
import { u16, u32, latin1 } from "../android/bytes.js";

export const file_reader = file => async (at, n) => new Uint8Array(await file.slice(at, at + n).arrayBuffer());

export async function flex_entries(file)
{
    if(/\.bin$/i.test(file.name))
    {
        await check_flex(file);
        return [{ name: file.name, size: file.size, raw: true }];
    }
    if(!/\.zip$/i.test(file.name)) throw new Error("Choose a .bin or .zip recovery image");
    const entries = (await zip_entries(file_reader(file), file.size, { max_entries: 4096, max_directory_bytes: 4 << 20 }))
        .filter(e => /\.bin$/i.test(e.name) && !e.name.startsWith("__MACOSX/"));
    if(!entries.length) throw new Error("No .bin recovery image in this archive");
    return entries;
}

export async function check_flex(file)
{
    const read = file_reader(file);
    if(!Number.isSafeInteger(file.size) || file.size % 512) throw new Error("Incomplete recovery disk");
    const head = await read(0, 2 << 20);
    const parts = gpt_partitions((at, n) => {
        if(at < 0 || at + n > head.length) throw new Error("Invalid GPT offset");
        return head.subarray(at, at + n);
    }).sort((a, b) => a.start - b.start);
    let end = 1024;
    for(const p of parts)
    {
        if(p.start < end || p.size <= 0 || p.start + p.size > file.size) throw new Error("Invalid partition: " + p.name);
        end = p.start + p.size;
    }
    for(const name of ["STATE", "KERN-A", "ROOT-A", "EFI-SYSTEM"])
    {
        if(!parts.some(p => p.name === name)) throw new Error("Missing ChromeOS partition: " + name);
    }
    // Reven's FAT16/32 ESP. Follow the short names EFI/BOOT/BOOTX64.EFI.
    const esp = parts.find(p => p.name === "EFI-SYSTEM");
    const sector = async (at, n) => {
        if(at < 0 || at + n > esp.size) throw new Error("Invalid EFI partition");
        return read(esp.start + at, n);
    };
    const b = await sector(0, 512);
    const block = u16(b, 11), cluster = block * b[13], roots = u16(b, 17) * 32;
    if(block !== 512 || !cluster || cluster > 65536) throw new Error("Invalid EFI filesystem");
    const fat = u16(b, 14) * block;
    const root = fat + b[16] * (u16(b, 22) || u32(b, 36)) * block;
    const data = root + Math.ceil(roots / block) * block;
    let id = roots ? 0 : u32(b, 44);
    for(const name of ["EFI        ", "BOOT       ", "BOOTX64 EFI"])
    {
        let found = false;
        for(let count = 0; count < 64 && !found; count++)
        {
            const dir = id ? await sector(data + (id - 2) * cluster, cluster) : await sector(root, roots);
            for(let i = 0; i < dir.length && dir[i]; i += 32)
            {
                if(dir[i + 11] & 8 || latin1(dir, i, i + 11) !== name) continue;
                id = u16(dir, i + 26) + (roots ? 0 : u16(dir, i + 20) * 65536);
                found = id >= 2 && !!(dir[i + 11] & 16) === (name !== "BOOTX64 EFI");
                break;
            }
            if(found || !id) break;
            id = roots ? u16(await sector(fat + id * 2, 2), 0) : u32(await sector(fat + id * 4, 4), 0) & 0xFFFFFFF;
            if(id < 2 || id >= (roots ? 0xFFF8 : 0xFFFFFF8)) break;
        }
        if(!found) throw new Error("Missing EFI/BOOT/BOOTX64.EFI");
    }
    const exe = await sector(data + (id - 2) * cluster, 512);
    const pe = await sector(data + (id - 2) * cluster + u32(exe, 60), 6);
    if(u32(pe, 0) !== 0x4550 || u16(pe, 4) !== 0x8664) throw new Error("Expected an x86-64 EFI application");
}
