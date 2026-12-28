import { afterAll, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { VISA_FILE_CODE_LENGTH, visaOrderFileUrl } from "../shared/modules/visa/visa.file";
import { VisaFileLinks } from "../server/modules/visa/visa.file-links";

const dataDir = await mkdtemp(join(tmpdir(), "visa-file-test-"));
const previousDataDir = process.env.DATA_DIR;
process.env.DATA_DIR = dataDir;
const { mounthttp } = await import("../server/lib/mount");
const { serveVisaShortFile, visaMount } = await import("../server/modules/visa/visa.controller");
const { VisaService } = await import("../server/modules/visa/visa.service");

const letter = { id: "random-letter.pdf", name: "ISL78667774645.pdf" };
const fallback = { id: "random-fallback.pdf", name: "预约信 (补件)&确认.pdf" };
const legacyOrder = { id: "LEGACY", invite_token: "legacy", files: [letter, fallback] };
const imageId = "random-image.png";
const uploads = join(dataDir, "uploads");
await mkdir(uploads, { recursive: true });
await writeFile(join(dataDir, "visaorder.jsonl"), JSON.stringify(legacyOrder) + "\n");
await Promise.all([
    writeFile(join(uploads, letter.id), "%PDF-1.4\n"),
    writeFile(join(uploads, fallback.id), "%PDF-1.4\n"),
    writeFile(join(uploads, imageId), "image bytes"),
]);
await VisaService.initializeFileLinks();
const letterWithCode = VisaService.withFileCode({ ...letter, size: 9, time: 0 });

afterAll(async () => {
    if (previousDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previousDataDir;
    await rm(dataDir, { recursive: true, force: true });
});

async function get(url: string, method = "GET") {
    const request = new Request(`http://localhost${url}`, { method });
    const response = await serveVisaShortFile(request, new URL(request.url)) ?? await mounthttp(request, [visaMount]);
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

test("已上传的预约信自动获得短链，保存时仍使用预约编号", async () => {
    expect(letterWithCode.short_code).toHaveLength(VISA_FILE_CODE_LENGTH);
    const url = visaOrderFileUrl(letterWithCode);
    expect(url).toBe(`/f/${letterWithCode.short_code}`);
    const response = await get(url);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("content-disposition")).toStartWith(`attachment; filename="${letter.name}"`);
    expect(await response.text()).toBe("%PDF-1.4\n");
    const named = visaOrderFileUrl(letterWithCode, false, true);
    expect(named).toBe(`${url}/${letter.name}?preview=1`);
    const preview = await get(named, "HEAD");
    expect(preview.headers.get("content-disposition")).toStartWith(`inline; filename="${letter.name}"`);
    expect(await preview.text()).toBe("");
    expect((await get(`${url}/wrong.pdf`)).headers.get("content-disposition")).toContain(letter.name);
    expect((await get("/f/unknown")).status).toBe(404);
    expect((await get(url, "POST")).status).toBe(405);
});

test("重启和备份恢复保留映射，拒绝短码指向其他文件", async () => {
    await VisaService.initializeFileLinks();
    const onDisk = new VisaFileLinks(join(dataDir, "visafilelinks.jsonl"));
    expect(onDisk.export()).toHaveLength(2);
    const code = letterWithCode.short_code!;
    expect(onDisk.fileFor(code)).toBe(letter.id);
    const backup = await VisaService.exportAll();
    const restored = new VisaFileLinks(join(dataDir, "restored", "visafilelinks.jsonl"));
    restored.restore(backup.file_links);
    expect(restored.fileFor(code)).toBe(letter.id);
    expect(() => restored.restore([{ code, file_id: fallback.id }])).toThrow("文件短链冲突");
    expect(restored.fileFor(code)).toBe(letter.id);
});

test("新附件立即分配短链，删除后失效且不回收短码", async () => {
    const upload = "data:application/pdf;base64," + Buffer.from("%PDF-1.4\n").toString("base64");
    const order = await VisaService.attachFile(legacyOrder.id, "测试附件.pdf", upload);
    const attachment = VisaService.withFileCode(order.files!.at(-1)!);
    expect(attachment.short_code).toHaveLength(VISA_FILE_CODE_LENGTH);
    const url = visaOrderFileUrl(attachment);
    expect((await get(url)).status).toBe(200);
    await VisaService.removeFile(order.id, attachment.id);
    expect((await get(url)).status).toBe(404);
    expect(VisaService.fileIdForCode(attachment.short_code!)).toBe(attachment.id);
});

test("兼容已落盘的 16 位旧码，新分配的是 6 位", async () => {
    const dir = join(dataDir, "legacy");
    await mkdir(dir, { recursive: true });
    await writeFile(
        join(dir, "links.jsonl"),
        JSON.stringify({ code: "AbCdEfGhIjKlMnOp", file_id: imageId }) + "\n",
    );
    const links = new VisaFileLinks(join(dir, "links.jsonl"));
    expect(links.fileFor("AbCdEfGhIjKlMnOp")).toBe(imageId);
    links.ensure(["legacy-new.pdf"]);
    const added = links.export().find((row) => row.file_id === "legacy-new.pdf");
    expect(added?.code).toHaveLength(VISA_FILE_CODE_LENGTH);
    expect(added?.code).toMatch(/^[A-Z0-9]+$/);
    expect(links.export()).toHaveLength(2);
});
