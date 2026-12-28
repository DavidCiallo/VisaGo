import { afterAll, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { visaOrderFileUrl } from "../shared/modules/visa/visa.file";

const dataDir = await mkdtemp(join(tmpdir(), "visa-file-test-"));
const previousDataDir = process.env.DATA_DIR;
process.env.DATA_DIR = dataDir;
const { mounthttp } = await import("../server/lib/mount");
const { visaMount } = await import("../server/modules/visa/visa.controller");

const letter = { id: "random-letter.pdf", name: "ISL78667774645.pdf" };
const fallback = { id: "random-fallback.pdf", name: "预约信 (补件)&确认.pdf" };
const imageId = "random-image.png";
const uploads = join(dataDir, "uploads");
await mkdir(uploads, { recursive: true });
await writeFile(join(dataDir, "visaorder.jsonl"), JSON.stringify({ files: [letter, fallback] }) + "\n");
await Promise.all([
    writeFile(join(uploads, letter.id), "%PDF-1.4\n"),
    writeFile(join(uploads, fallback.id), "%PDF-1.4\n"),
    writeFile(join(uploads, imageId), "image bytes"),
]);

afterAll(async () => {
    if (previousDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previousDataDir;
    await rm(dataDir, { recursive: true, force: true });
});

async function get(url: string) {
    const response = await mounthttp(new Request(`http://localhost${url}`), [visaMount]);
    if (!response) throw new Error("找不到文件接口");
    return response;
}

test("预约编号出现在下载链接和响应文件名中", async () => {
    const url = visaOrderFileUrl(letter);
    expect(url).toContain("name=ISL78667774645.pdf");
    const response = await get(url);
    expect(response.headers.get("content-disposition")).toBe(
        `attachment; filename="${letter.name}"; filename*=UTF-8''${letter.name}`,
    );
    expect(await response.text()).toBe("%PDF-1.4\n");
});

test("后台预览与旧链接仍可内嵌打开 PDF", async () => {
    for (const url of [visaOrderFileUrl(letter, false), `/api/visa/file?id=${letter.id}`]) {
        const response = await get(url);
        expect(response.headers.get("content-type")).toBe("application/pdf");
        expect(response.headers.get("content-disposition")).toStartWith(`inline; filename="${letter.name}"`);
    }
});

test("保留中文名称和特殊字符，不使用 URL 传入的假名称", async () => {
    const url = new URL(visaOrderFileUrl(fallback), "http://localhost");
    expect(url.searchParams.get("name")).toBe(fallback.name);
    url.searchParams.set("name", "wrong.pdf");
    const response = await get(url.pathname + url.search);
    const header = response.headers.get("content-disposition");
    expect(decodeURIComponent(header?.split("UTF-8''")[1] ?? "")).toBe(fallback.name);
});

test("收款码和护照照片的原有图片链接不受影响", async () => {
    const response = await get(`/api/visa/file?id=${imageId}`);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("content-disposition")).toBeNull();
    expect(await response.text()).toBe("image bytes");
});
