export const MAX_CHAT_ATTACHMENTS = 5;
export const MAX_TOTAL_ATTACHMENT_CHARS = 14_000;
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_TEXT_CHARS = 12_000;
const MAX_PDF_PAGES = 20;

export type ChatAttachment = {
  name: string;
  size: number;
  text: string;
  truncated: boolean;
};

export async function extractChatAttachment(file: File): Promise<ChatAttachment> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error(`${file.name} is larger than the 8 MB limit.`);
  }

  const extension = file.name.split(".").pop()?.toLowerCase();
  let text: string;
  let truncated = false;

  if (extension === "txt" || extension === "md") {
    text = await file.text();
  } else if (extension === "docx") {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    text = result.value;
  } else if (extension === "pdf") {
    const [pdfjs, worker] = await Promise.all([
      import("pdfjs-dist"),
      import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
    ]);
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    const loadingTask = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
    const document = await loadingTask.promise;
    const totalPages = document.numPages;
    const pagesToRead = Math.min(totalPages, MAX_PDF_PAGES);
    const pageText: string[] = [];

    try {
      for (let pageNumber = 1; pageNumber <= pagesToRead; pageNumber++) {
        const page = await document.getPage(pageNumber);
        const content = await page.getTextContent();
        pageText.push(content.items.map((item) => ("str" in item ? item.str : "")).join(" "));
        if (pageText.join("\n").length > MAX_TEXT_CHARS) break;
      }
    } finally {
      await loadingTask.destroy();
    }

    text = pageText.join("\n");
    truncated = totalPages > pagesToRead;
  } else {
    throw new Error(`${file.name} is not a supported format. Choose a PDF, DOCX, TXT, or MD file.`);
  }

  text = text.trim();
  if (!text) {
    throw new Error(`${file.name} contains no extractable text. Scanned PDFs and images need OCR.`);
  }
  if (text.length > MAX_TEXT_CHARS) {
    text = text.slice(0, MAX_TEXT_CHARS);
    truncated = true;
  }

  return { name: file.name, size: file.size, text, truncated };
}
