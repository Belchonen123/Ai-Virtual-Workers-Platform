"use node";

import Anthropic from "@anthropic-ai/sdk";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { pickModel } from "../lib/ai-models";
import { isTextLikeFile, MAX_KNOWLEDGE_FILE_CHARS, tidyExtractedText } from "../lib/worker-knowledge";

/** Reads an uploaded file into plain text the worker can use. PDFs are read by Claude. */
export const extractText = internalAction({
  args: { fileId: v.id("workerFiles") },
  handler: async (ctx, { fileId }) => {
    const file = await ctx.runQuery(internal.workerKnowledge.getFile, { fileId });
    if (!file) return;
    try {
      const blob = await ctx.storage.get(file.storageId);
      if (!blob) throw new Error("The uploaded file could not be found.");
      const isPdf = file.contentType === "application/pdf" || /\.pdf$/i.test(file.name);

      let text = "";
      if (isTextLikeFile(file.name, file.contentType)) {
        text = await blob.text();
      } else if (isPdf) {
        const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
        if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set, so PDFs cannot be read.");
        const anthropic = new Anthropic({ apiKey });
        const data = Buffer.from(await blob.arrayBuffer()).toString("base64");
        const msg = await anthropic.messages.create({
          model: pickModel("standard", process.env.ANTHROPIC_MODEL),
          max_tokens: 16_000,
          messages: [
            {
              role: "user",
              content: [
                { type: "document", source: { type: "base64", media_type: "application/pdf", data } },
                {
                  type: "text",
                  text: "Transcribe this document as plain text for use as reference material. Keep every fact, number, price, name, date and table row; write tables as one row per line. Do not summarize, comment or add anything.",
                },
              ],
            },
          ],
        });
        const block = msg.content.find((b) => b.type === "text");
        text = block?.type === "text" ? block.text : "";
      } else {
        throw new Error("This file type is not supported yet. Upload a PDF, or a text, Markdown, CSV or JSON file.");
      }

      const tidy = tidyExtractedText(text).slice(0, MAX_KNOWLEDGE_FILE_CHARS);
      await ctx.runMutation(internal.workerKnowledge.setFileResult, {
        fileId,
        text: tidy || undefined,
        error: tidy ? undefined : "The file had no readable text.",
      });
    } catch (e) {
      await ctx.runMutation(internal.workerKnowledge.setFileResult, {
        fileId,
        error: (e instanceof Error ? e.message : String(e)).slice(0, 300),
      });
    }
  },
});
