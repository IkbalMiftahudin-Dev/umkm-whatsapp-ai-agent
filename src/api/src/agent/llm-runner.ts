import { createGoogleGenerativeAI } from '@ai-sdk/google';
import {
  generateText,
  type CoreMessage,
  type CoreTool,
  type FilePart,
  type ImagePart,
  type LanguageModelV1,
  type TextPart,
} from 'ai';
import type { ChatMessage } from '@umkm/shared';
import { env } from '../config/env.js';
import type { DownloadedMedia } from '../whatsapp/types.js';

export const DEFAULT_GEMINI_MODEL_ID = 'gemini-3.5-flash-lite';

export interface RunAgentLlmParams {
  system: string;
  historyMessages: ChatMessage[];
  currentUserText: string;
  downloadedMedia?: DownloadedMedia[];
  tools?: Record<string, CoreTool>;
  maxSteps?: number;
  model?: LanguageModelV1;
}

export interface RunAgentLlmResult {
  replyText: string;
  stepsCount: number;
}

export type RunAgentLlmFn = (params: RunAgentLlmParams) => Promise<RunAgentLlmResult>;

export function createGeminiModel(
  apiKey: string | undefined = env.GEMINI_API_KEY,
  modelId: string = env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL_ID,
): LanguageModelV1 {
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY wajib dikonfigurasi di environment variables.');
  }
  const google = createGoogleGenerativeAI({ apiKey });
  return google(modelId);
}

/**
 * Converts persisted `chat_messages` into Vercel AI SDK `CoreMessage[]`.
 * Only user and assistant messages are replayed into conversational memory.
 */
export function mapHistoryToCoreMessages(history: ChatMessage[]): CoreMessage[] {
  const result: CoreMessage[] = [];
  for (const msg of history) {
    if (msg.sender_type === 'user') {
      result.push({ role: 'user', content: msg.content });
    } else if (msg.sender_type === 'assistant') {
      result.push({ role: 'assistant', content: msg.content });
    }
  }
  return result;
}

/**
 * Builds multimodal user content parts (text + images + audio voice notes)
 * compatible with Gemini 2.5 Flash via Vercel AI SDK.
 */
export function buildMultimodalUserParts(
  text: string,
  downloadedMedia: DownloadedMedia[] = [],
): Array<TextPart | ImagePart | FilePart> {
  const parts: Array<TextPart | ImagePart | FilePart> = [];

  if (text.trim().length > 0) {
    parts.push({ type: 'text', text: text.trim() });
  } else if (downloadedMedia.length > 0) {
    parts.push({
      type: 'text',
      text: 'Tolong analisis media terlampir (foto struk/bukti transfer/voice note) dan respon sesuai peranmu.',
    });
  }

  for (const media of downloadedMedia) {
    if (media.mimeType.startsWith('image/')) {
      parts.push({
        type: 'image',
        image: media.buffer,
        mimeType: media.mimeType,
      });
    } else if (media.mimeType.startsWith('audio/')) {
      parts.push({
        type: 'file',
        data: media.buffer,
        mimeType: media.mimeType,
      });
    }
  }

  return parts;
}

export async function runAgentLlm(params: RunAgentLlmParams): Promise<RunAgentLlmResult> {
  const model = params.model ?? createGeminiModel();
  const history = mapHistoryToCoreMessages(params.historyMessages);
  const media = params.downloadedMedia ?? [];

  const currentUserMessage: CoreMessage =
    media.length > 0
      ? {
          role: 'user',
          content: buildMultimodalUserParts(params.currentUserText, media),
        }
      : {
          role: 'user',
          content: params.currentUserText,
        };

  const messages: CoreMessage[] = [...history, currentUserMessage];

  const hasTools = params.tools && Object.keys(params.tools).length > 0;
  const response = await generateText({
    model,
    system: params.system,
    messages,
    ...(hasTools ? { tools: params.tools, maxSteps: params.maxSteps ?? 5 } : {}),
  });

  const replyText =
    response.text.trim() ||
    'Maaf, saya belum bisa memproses pesan tersebut saat ini. Bisa diulangi lagi?';

  return {
    replyText,
    stepsCount: response.steps.length,
  };
}
