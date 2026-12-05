import { describe, expect, it } from "vitest";
import { extractChatAttachment } from "./chat-attachments";

describe("chat attachment extraction", () => {
  it("extracts text from supported plain-text files", async () => {
    const file = new File(["Resume summary"], "resume.txt", { type: "text/plain" });

    await expect(extractChatAttachment(file)).resolves.toMatchObject({
      name: "resume.txt",
      text: "Resume summary",
      truncated: false,
    });
  });

  it("rejects formats that cannot be read instead of sending only their filename", async () => {
    const file = new File(["binary"], "resume.doc", { type: "application/msword" });

    await expect(extractChatAttachment(file)).rejects.toThrow("not a supported format");
  });

  it("reports documents with no extractable text", async () => {
    const file = new File([""], "scan.txt", { type: "text/plain" });

    await expect(extractChatAttachment(file)).rejects.toThrow("contains no extractable text");
  });
});
