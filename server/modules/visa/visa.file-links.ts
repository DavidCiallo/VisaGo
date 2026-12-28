import fs from "node:fs";
import path from "node:path";
import { nanoid } from "nanoid";
import { VISA_FILE_CODE_LENGTH } from "../../../shared/modules/visa/visa.file";

export interface VisaFileLink {
    code: string;
    file_id: string;
}

/** 新号 6 位；4-32 位放宽是为了兼容已经落盘的 16 位旧码。 */
const codePattern = /^[A-Za-z0-9_-]{4,32}$/;
const validFileId = (id: string) => typeof id === "string" && /^[\w.-]+\.(pdf|jpg|webp|png)$/.test(id) && !id.includes("..");

/** 单进程 JSONL 存储。编号只追加、不回收，避免旧链接下载到另一个人的文件。 */
export class VisaFileLinks {
    private readonly byCode = new Map<string, string>();
    private readonly byFile = new Map<string, string>();

    constructor(private readonly filePath: string) {
        if (!fs.existsSync(filePath)) return;
        const rows = fs.readFileSync(filePath, "utf8").split("\n").filter((line) => line.trim());
        this.record(this.pending(rows.map((line) => JSON.parse(line))));
    }

    private pending(rows: readonly VisaFileLink[]) {
        const additions = new Map<string, string>();
        for (const row of rows) {
            if (typeof row?.code !== "string" || !codePattern.test(row.code) ||
                !validFileId(row.file_id)) {
                throw new Error("文件短链记录无效");
            }
            const existing = additions.get(row.code) ?? this.byCode.get(row.code);
            if (existing && existing !== row.file_id) throw new Error("文件短链冲突，不能改指向其他文件");
            if (!existing) additions.set(row.code, row.file_id);
        }
        return additions;
    }

    private record(additions: Map<string, string>) {
        for (const [code, fileId] of additions) {
            this.byCode.set(code, fileId);
            if (!this.byFile.has(fileId)) this.byFile.set(fileId, code);
        }
    }

    restore(rows: readonly VisaFileLink[]) {
        const additions = this.pending(rows);
        if (!additions.size) return;
        fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
        const lines = [...additions].map(([code, file_id]) => JSON.stringify({ code, file_id }));
        fs.appendFileSync(this.filePath, `${lines.join("\n")}\n`, "utf8");
        this.record(additions);
    }

    ensure(fileIds: Iterable<string>) {
        const additions = new Map<string, string>();
        const seen = new Set<string>();
        for (const fileId of fileIds) {
            if (!validFileId(fileId) || this.byFile.has(fileId) || seen.has(fileId)) continue;
            let code: string;
            do code = nanoid(VISA_FILE_CODE_LENGTH);
            while (this.byCode.has(code) || additions.has(code));
            additions.set(code, fileId);
            seen.add(fileId);
        }
        this.restore([...additions].map(([code, file_id]) => ({ code, file_id })));
    }

    codeFor(fileId: string) {
        return this.byFile.get(fileId);
    }

    fileFor(code: string) {
        return this.byCode.get(code);
    }

    export() {
        return [...this.byCode].map(([code, file_id]) => ({ code, file_id }));
    }
}
