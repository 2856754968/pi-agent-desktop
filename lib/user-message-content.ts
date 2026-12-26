import { inlineImageData } from "./image-content";
import type { ChatDraftImage } from "./draft-store";
import { isBase64ImageWithinLimits } from "./image-attachments";
import type { TextContent, UserMessage } from "./types";

export function getUserMessageText(message: UserMessage): string {
  if (typeof message.content === "string") return message.content;
  return message.content
    .filter((block): block is TextContent => block.type === "text")
    .map((block) => block.text)
    .join("\n");
}

export function getUserMessageDraftImages(message: UserMessage): ChatDraftImage[] {
  if (typeof message.content === "string") return [];
  return message.content.flatMap((block) => {
    if (block.type !== "image") return [];

    // Support both the current nested image format and older flat pi-ai entries.
    const image = inlineImageData(block);
    if (!image) return [];
    return isBase64ImageWithinLimits(image) ? [image] : [];
  });
}
