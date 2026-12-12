/* tslint:disable */
/* eslint-disable */

export type Outcome = "ok" | "local" | "no-carrier" | "refused" | "aborted";

export type Pending = "topics" | "posts" | "submit" | "files" | "download" | "upload" | "scores";

export enum Delivery {
    Ignore = 0,
    Local = 1,
    Dropped = 2,
    Sections = 3,
    Topics = 4,
    Gone = 5,
    Read = 6,
    RestoreDraft = 7,
    RefreshPosts = 8,
    RefreshTopics = 9,
    Files = 10,
    Refused = 11,
    Transfer = 12,
    Aborted = 13,
    RefreshFiles = 14,
    Scores = 15,
}

export enum Draft {
    Topic = 0,
    Reply = 1,
    File = 2,
}

export enum Edit {
    Append = 0,
    Abort = 1,
    Empty = 2,
    SubmitTopic = 3,
    SubmitReply = 4,
    Upload = 5,
}

export enum Listing {
    Ignore = 0,
    Back = 1,
    Offline = 2,
    Create = 3,
    Invalid = 4,
    Open = 5,
    Fetch = 6,
}

export enum Menu {
    Ignore = 0,
    Gate = 1,
    Sections = 2,
    FetchTopics = 3,
    Files = 4,
    FetchFiles = 5,
    Door = 6,
    Who = 7,
    Chat = 8,
    OfflineChat = 9,
    Yell = 10,
    Hangup = 11,
}

export enum Read {
    Ignore = 0,
    Topics = 1,
    Next = 2,
    Previous = 3,
    End = 4,
    Reply = 5,
}

/**
 * Expected indicates a matching wait screen (topics-refresh for Topics).
 * Detail means nonempty posts, a reply draft or a received file.
 */
export function deliver(kind: Pending, result: Outcome, expected: boolean, detail: boolean): Delivery;

export function edit(draft: Draft, slash_key: number, has_body: boolean): Edit;

/**
 * A one-based decimal number, -1 for an empty line, NaN for other input.
 * Check bounds before narrowing so oversized selections cannot wrap.
 */
export function listing(key: number, number: number, count: number, files: boolean, online: boolean): Listing;

export function menu(key: number, online: boolean, gate: boolean, door: boolean, live: boolean): Menu;

export function read_key(key: number, post: number, count: number, online: boolean): Read;

export function shortcut(key: number, files: boolean): boolean;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly deliver: (a: number, b: number, c: number, d: number) => number;
    readonly edit: (a: number, b: number, c: number) => number;
    readonly listing: (a: number, b: number, c: number, d: number, e: number) => number;
    readonly menu: (a: number, b: number, c: number, d: number, e: number) => number;
    readonly read_key: (a: number, b: number, c: number, d: number) => number;
    readonly shortcut: (a: number, b: number) => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
