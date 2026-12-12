import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import {
	LLM_PROVIDERS,
	type ChatMessage,
	type LlmProvider,
	type LlmTokenUsage,
	type TextChunk
} from '$lib/types';
import { getModelPricing } from './spend';

const CLAUDE_FALLBACK_MODEL = 'claude-haiku-4-5-20251001';
const OPENAI_FALLBACK_MODEL = 'gpt-4o-mini';
const DEFAULT_MODELS: Record<LlmProvider, string> = {
	claude: CLAUDE_FALLBACK_MODEL,
	openai: OPENAI_FALLBACK_MODEL
};
const MID_STREAM_RETRY_NOTICE =
	'\n\n[signal drops for a beat]\n\nOops, brain fart... let me try that again.\n\n';

export interface LlmProviderConfig {
	provider: LlmProvider;
	apiKey: string;
	model?: string;
}

export interface StreamCompletionParams {
	/** Called before dispatch, including attempts that never report usage. */
	onAttempt?: (provider: LlmProvider) => void;
	systemPrompt: string;
	messages: ChatMessage[];
	provider?: LlmProvider;
	providers?: LlmProviderConfig[];
	options?: {
		maxTokens?: number;
		temperature?: number;
		model?: string;
	};
	apiKey?: string;
}

interface ProviderAttempt {
	provider: LlmProvider;
	model: string;
	apiKey: string;
}

interface ProviderStreamParams {
	systemPrompt: string;
	messages: ChatMessage[];
	provider: LlmProvider;
	model: string;
	apiKey: string;
	options?: {
		maxTokens?: number;
		temperature?: number;
	};
}

export function defaultModelFor(provider: LlmProvider): string {
	return DEFAULT_MODELS[provider];
}

export function isLlmProvider(value: string): value is LlmProvider {
	return (LLM_PROVIDERS as readonly string[]).includes(value);
}

function isRetryableProviderError(err: unknown): boolean {
	const status =
		typeof err === 'object' && err !== null && 'status' in err
			? Number((err as { status?: unknown }).status)
			: NaN;
	if (status === 429 || (status >= 500 && status <= 599)) return true;

	const message = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
	return (
		message.includes('429') ||
		message.includes('rate limit') ||
		message.includes('overload') ||
		message.includes('temporarily unavailable')
	);
}

function toErrorChunk(err: unknown): TextChunk {
	return {
		type: 'error',
		error: 'internal error',
		retryable: isRetryableProviderError(err)
	};
}

function tokenCountForUsage(usage: LlmTokenUsage): number {
	return (
		usage.inputTokens +
		usage.outputTokens +
		(usage.cacheCreationInputTokens ?? 0) +
		(usage.cacheReadInputTokens ?? 0)
	);
}

function validTokenCount(count: number): boolean {
	return Number.isSafeInteger(count) && count >= 0;
}

function completionChunk(usage: LlmTokenUsage | undefined): TextChunk {
	// An incomplete usage report must leave the full hold in place.
	if (
		!usage ||
		!validTokenCount(usage.inputTokens) ||
		!validTokenCount(usage.outputTokens) ||
		!validTokenCount(usage.cacheCreationInputTokens ?? 0) ||
		!validTokenCount(usage.cacheReadInputTokens ?? 0)
	) {
		return { type: 'done', tokenCount: 0 };
	}
	return { type: 'done', tokenCount: tokenCountForUsage(usage), usage };
}

function usageOnlyChunk(usage: LlmTokenUsage): TextChunk {
	return {
		type: 'usage',
		tokenCount: tokenCountForUsage(usage),
		usage
	};
}

function estimateTokens(text: string, maxTokens?: number): number {
	const normalized = text.trim();
	if (!normalized) return 0;
	const byteUpperBound = new TextEncoder().encode(normalized).length;
	const capped = maxTokens === undefined ? byteUpperBound : Math.min(byteUpperBound, maxTokens);
	return Math.max(1, capped);
}

function estimateFailedStreamUsage(
	params: StreamCompletionParams,
	attempt: ProviderAttempt,
	outputText: string
): LlmTokenUsage | null {
	const outputTokens = estimateTokens(outputText, params.options?.maxTokens);
	if (outputTokens === 0) return null;

	const inputText = [
		params.systemPrompt,
		...params.messages.map((message) => `${message.role}: ${message.content}`)
	].join('\n');
	const inputTokens = estimateTokens(inputText);

	if (attempt.provider === 'claude') {
		return {
			provider: attempt.provider,
			model: attempt.model,
			inputTokens: 0,
			cacheCreationInputTokens: inputTokens,
			outputTokens,
			estimated: true
		};
	}

	return {
		provider: attempt.provider,
		model: attempt.model,
		inputTokens,
		outputTokens,
		estimated: true
	};
}

function resolveProviderAttempts(params: StreamCompletionParams): ProviderAttempt[] {
	if (params.providers?.length) {
		return params.providers.map((providerConfig) => {
			const model = providerConfig.model ?? defaultModelFor(providerConfig.provider);
			getModelPricing(model);
			return { ...providerConfig, model };
		});
	}

	const provider = params.provider ?? 'claude';
	if (!params.apiKey) {
		throw new Error(`API key not configured for provider "${provider}"`);
	}
	const model = params.options?.model ?? defaultModelFor(provider);
	getModelPricing(model);
	return [{ provider, apiKey: params.apiKey, model }];
}

async function streamAnthropicCompletion(
	params: ProviderStreamParams
): Promise<ReadableStream<TextChunk>> {
	const { systemPrompt, messages, options, apiKey, model, provider } = params;
	const maxTokens = options?.maxTokens ?? 1024;
	const temperature = options?.temperature ?? 1.0;

	const client = new Anthropic({ apiKey, maxRetries: 0 });

	return new ReadableStream<TextChunk>({
		start(controller) {
			let finished = false;
			function finish(chunk: TextChunk) {
				if (finished) return;
				finished = true;
				controller.enqueue(chunk);
				controller.close();
			}
			try {
				const stream = client.messages.stream({
					model,
					max_tokens: maxTokens,
					temperature,
					system: [
						{
							type: 'text' as const,
							text: systemPrompt,
							cache_control: { type: 'ephemeral' as const }
						}
					],
					messages: messages.map((m) => ({
						role: m.role,
						content: m.content
					}))
				});

				let usage: LlmTokenUsage | undefined;

				stream.on('text', (textDelta) => {
					if (!finished) controller.enqueue({ type: 'text', text: textDelta });
				});

				stream.on('finalMessage', (message) => {
					if (finished || !message.usage) return;
					const usageDetails = message.usage;
					usage = {
						provider,
						model,
						inputTokens: usageDetails.input_tokens,
						outputTokens: usageDetails.output_tokens,
						cacheCreationInputTokens: usageDetails.cache_creation_input_tokens ?? undefined,
						cacheReadInputTokens: usageDetails.cache_read_input_tokens ?? undefined
					};
				});

				stream.on('error', (error) => {
					if (finished) return;
					console.error('[llm] Anthropic stream error:', error);
					finish(toErrorChunk(error));
				});

				stream.on('end', () => {
					finish(completionChunk(usage));
				});
			} catch (err) {
				console.error('[llm] Anthropic completion error:', err);
				finish(toErrorChunk(err));
			}
		}
	});
}

async function streamOpenAICompletion(
	params: ProviderStreamParams
): Promise<ReadableStream<TextChunk>> {
	const { systemPrompt, messages, options, apiKey, model, provider } = params;
	const maxTokens = options?.maxTokens ?? 1024;
	const temperature = options?.temperature ?? 1.0;

	const client = new OpenAI({ apiKey, maxRetries: 0 });

	return new ReadableStream<TextChunk>({
		async start(controller) {
			try {
				const stream = await client.chat.completions.create({
					model,
					max_tokens: maxTokens,
					temperature,
					stream: true,
					stream_options: { include_usage: true },
					messages: [
						{ role: 'system' as const, content: systemPrompt },
						...messages.map((m) => ({
							role: m.role as 'user' | 'assistant',
							content: m.content
						}))
					]
				});

				let usage: LlmTokenUsage | undefined;

				for await (const chunk of stream) {
					const delta = chunk.choices[0]?.delta;
					if (delta?.content) {
						controller.enqueue({ type: 'text', text: delta.content });
					}

					if (chunk.usage) {
						const cachedTokens = chunk.usage.prompt_tokens_details?.cached_tokens ?? 0;
						if (!validTokenCount(chunk.usage.prompt_tokens) || !validTokenCount(cachedTokens)) {
							usage = undefined;
							continue;
						}
						usage = {
							provider,
							model,
							inputTokens: chunk.usage.prompt_tokens - cachedTokens,
							cacheReadInputTokens: cachedTokens || undefined,
							outputTokens: chunk.usage.completion_tokens
						};
					}
				}

				controller.enqueue(completionChunk(usage));
				controller.close();
			} catch (err) {
				console.error('[llm] OpenAI completion error:', err);
				controller.enqueue(toErrorChunk(err));
				controller.close();
			}
		}
	});
}

function streamProviderCompletion(
	params: ProviderStreamParams
): Promise<ReadableStream<TextChunk>> {
	if (params.provider === 'openai') {
		return streamOpenAICompletion(params);
	}

	return streamAnthropicCompletion(params);
}

type PipeResult = 'success' | 'retry-pre-token' | 'fatal-pre-token' | 'retry-mid-stream' | 'stop';

async function pipeProviderAttempt(
	controller: ReadableStreamDefaultController<TextChunk>,
	params: StreamCompletionParams,
	attempt: ProviderAttempt,
	stopOnProviderError: boolean
): Promise<PipeResult> {
	params.onAttempt?.(attempt.provider);
	const stream = await streamProviderCompletion({
		systemPrompt: params.systemPrompt,
		messages: params.messages,
		provider: attempt.provider,
		model: attempt.model,
		apiKey: attempt.apiKey,
		options: params.options
	});
	const reader = stream.getReader();
	let emittedText = false;
	let emittedTextBuffer = '';

	while (true) {
		const { done, value } = await reader.read();
		if (done) return 'stop';

		if (value.type === 'error') {
			if (emittedText) {
				const usage = value.usage ?? estimateFailedStreamUsage(params, attempt, emittedTextBuffer);
				if (usage) {
					controller.enqueue(usageOnlyChunk(usage));
				}
			}
			if (value.retryable && !emittedText && !stopOnProviderError) {
				return 'retry-pre-token';
			}
			if (value.retryable && emittedText && !stopOnProviderError) {
				return 'retry-mid-stream';
			}
			if (stopOnProviderError && !emittedText) {
				return 'stop';
			}
			if (!emittedText) {
				controller.enqueue({ type: 'error', error: 'LLM provider unavailable' });
				return 'fatal-pre-token';
			}
			return 'stop';
		}

		if (value.type === 'text') {
			emittedText = true;
			emittedTextBuffer += value.text ?? '';
		}

		controller.enqueue(value);
		if (value.type === 'done') {
			return 'success';
		}
	}
}

export async function streamCompletion(
	params: StreamCompletionParams
): Promise<ReadableStream<TextChunk>> {
	const attempts = resolveProviderAttempts(params);

	return new ReadableStream<TextChunk>({
		async start(controller) {
			// The chat route only passes attempts that already have Spend Ledger holds,
			// so this loop may fail over without opening an unreserved spend path.
			for (let index = 0; index < attempts.length; index += 1) {
				const result = await pipeProviderAttempt(controller, params, attempts[index], false);
				if (result === 'success' || result === 'fatal-pre-token' || result === 'stop') {
					controller.close();
					return;
				}

				if (result === 'retry-mid-stream') {
					controller.enqueue({ type: 'text', text: MID_STREAM_RETRY_NOTICE });
					const retry = attempts[index + 1];
					if (retry) {
						await pipeProviderAttempt(controller, params, retry, true);
					}
					controller.close();
					return;
				}
				// result === 'retry-pre-token' → fall through to the next attempt.
			}

			controller.enqueue({ type: 'error', error: 'All LLM providers are unavailable' });
			controller.close();
		}
	});
}
