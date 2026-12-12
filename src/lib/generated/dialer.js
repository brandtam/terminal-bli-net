/* @ts-self-types="./dialer.d.ts" */

/**
 * @enum {0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15}
 */
export const Delivery = Object.freeze({
    Ignore: 0, "0": "Ignore",
    Local: 1, "1": "Local",
    Dropped: 2, "2": "Dropped",
    Sections: 3, "3": "Sections",
    Topics: 4, "4": "Topics",
    Gone: 5, "5": "Gone",
    Read: 6, "6": "Read",
    RestoreDraft: 7, "7": "RestoreDraft",
    RefreshPosts: 8, "8": "RefreshPosts",
    RefreshTopics: 9, "9": "RefreshTopics",
    Files: 10, "10": "Files",
    Refused: 11, "11": "Refused",
    Transfer: 12, "12": "Transfer",
    Aborted: 13, "13": "Aborted",
    RefreshFiles: 14, "14": "RefreshFiles",
    Scores: 15, "15": "Scores",
});

/**
 * @enum {0 | 1 | 2}
 */
export const Draft = Object.freeze({
    Topic: 0, "0": "Topic",
    Reply: 1, "1": "Reply",
    File: 2, "2": "File",
});

/**
 * @enum {0 | 1 | 2 | 3 | 4 | 5}
 */
export const Edit = Object.freeze({
    Append: 0, "0": "Append",
    Abort: 1, "1": "Abort",
    Empty: 2, "2": "Empty",
    SubmitTopic: 3, "3": "SubmitTopic",
    SubmitReply: 4, "4": "SubmitReply",
    Upload: 5, "5": "Upload",
});

/**
 * @enum {0 | 1 | 2 | 3 | 4 | 5 | 6}
 */
export const Listing = Object.freeze({
    Ignore: 0, "0": "Ignore",
    Back: 1, "1": "Back",
    Offline: 2, "2": "Offline",
    Create: 3, "3": "Create",
    Invalid: 4, "4": "Invalid",
    Open: 5, "5": "Open",
    Fetch: 6, "6": "Fetch",
});

/**
 * @enum {0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11}
 */
export const Menu = Object.freeze({
    Ignore: 0, "0": "Ignore",
    Gate: 1, "1": "Gate",
    Sections: 2, "2": "Sections",
    FetchTopics: 3, "3": "FetchTopics",
    Files: 4, "4": "Files",
    FetchFiles: 5, "5": "FetchFiles",
    Door: 6, "6": "Door",
    Who: 7, "7": "Who",
    Chat: 8, "8": "Chat",
    OfflineChat: 9, "9": "OfflineChat",
    Yell: 10, "10": "Yell",
    Hangup: 11, "11": "Hangup",
});

/**
 * @enum {0 | 1 | 2 | 3 | 4 | 5}
 */
export const Read = Object.freeze({
    Ignore: 0, "0": "Ignore",
    Topics: 1, "1": "Topics",
    Next: 2, "2": "Next",
    Previous: 3, "3": "Previous",
    End: 4, "4": "End",
    Reply: 5, "5": "Reply",
});

/**
 * Expected indicates a matching wait screen (topics-refresh for Topics).
 * Detail means nonempty posts, a reply draft or a received file.
 * @param {Pending} kind
 * @param {Outcome} result
 * @param {boolean} expected
 * @param {boolean} detail
 * @returns {Delivery}
 */
export function deliver(kind, result, expected, detail) {
    const ret = wasm.deliver((__wbindgen_enum_Pending.indexOf(kind) + 1 || 8) - 1, (__wbindgen_enum_Outcome.indexOf(result) + 1 || 6) - 1, expected, detail);
    return ret;
}

/**
 * @param {Draft} draft
 * @param {number} slash_key
 * @param {boolean} has_body
 * @returns {Edit}
 */
export function edit(draft, slash_key, has_body) {
    const ret = wasm.edit(draft, slash_key, has_body);
    return ret;
}

/**
 * A one-based decimal number, -1 for an empty line, NaN for other input.
 * Check bounds before narrowing so oversized selections cannot wrap.
 * @param {number} key
 * @param {number} number
 * @param {number} count
 * @param {boolean} files
 * @param {boolean} online
 * @returns {Listing}
 */
export function listing(key, number, count, files, online) {
    const ret = wasm.listing(key, number, count, files, online);
    return ret;
}

/**
 * @param {number} key
 * @param {boolean} online
 * @param {boolean} gate
 * @param {boolean} door
 * @param {boolean} live
 * @returns {Menu}
 */
export function menu(key, online, gate, door, live) {
    const ret = wasm.menu(key, online, gate, door, live);
    return ret;
}

/**
 * @param {number} key
 * @param {number} post
 * @param {number} count
 * @param {boolean} online
 * @returns {Read}
 */
export function read_key(key, post, count, online) {
    const ret = wasm.read_key(key, post, count, online);
    return ret;
}

/**
 * @param {number} key
 * @param {boolean} files
 * @returns {boolean}
 */
export function shortcut(key, files) {
    const ret = wasm.shortcut(key, files);
    return ret !== 0;
}
function __wbg_get_imports() {
    const import0 = {
        __proto__: null,
        __wbg___wbindgen_throw_4c88d8bf264fd984: function(arg0, arg1) {
            throw new Error(getStringFromWasm0(arg0, arg1));
        },
        __wbindgen_init_externref_table: function() {
            const table = wasm.__wbindgen_externrefs;
            table.set(0, undefined);
            table.set(1024, undefined);
            table.set(1025, null);
            table.set(1026, true);
            table.set(1027, false);
        },
    };
    return {
        __proto__: null,
        "./dialer_bg.js": import0,
    };
}

const __wbindgen_enum_Outcome = ["ok", "local", "no-carrier", "refused", "aborted"];


const __wbindgen_enum_Pending = ["topics", "posts", "submit", "files", "download", "upload", "scores"];

function getStringFromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return decodeText(getUint8ArrayMemory0().subarray(ptr, ptr + len));
}

let cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
    if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
        cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
    }
    return cachedUint8ArrayMemory0;
}

let cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
cachedTextDecoder.decode();
const MAX_SAFARI_DECODE_BYTES = 2146435072;
let numBytesDecoded = 0;
function decodeText(bytes) {
    numBytesDecoded += bytes.length;
    if (numBytesDecoded >= MAX_SAFARI_DECODE_BYTES) {
        cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
        cachedTextDecoder.decode();
        numBytesDecoded = bytes.length;
    }
    return cachedTextDecoder.decode(bytes);
}

let wasmModule, wasmInstance, wasm;
function __wbg_finalize_init(instance, module) {
    wasmInstance = instance;
    wasm = instance.exports;
    wasmModule = module;
    cachedUint8ArrayMemory0 = null;
    wasm.__wbindgen_start();
    return wasm;
}

async function __wbg_load(module, imports) {
    if (typeof Response === 'function' && module instanceof Response) {
        if (!module.ok) {
            throw new Error(`failed to fetch Wasm: ${module.status} ${module.statusText} fetching '${module.url}'`);
        }

        if (typeof WebAssembly.instantiateStreaming === 'function') {
            try {
                return await WebAssembly.instantiateStreaming(module, imports);
            } catch (e) {
                const validResponse = expectedResponseType(module.type);

                if (validResponse && module.headers.get('Content-Type') !== 'application/wasm') {
                    console.warn("`WebAssembly.instantiateStreaming` failed because your server does not serve Wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate` which is slower. Original error:\n", e);

                } else { throw e; }
            }
        }

        const bytes = await module.arrayBuffer();
        return await WebAssembly.instantiate(bytes, imports);
    } else {
        const instance = await WebAssembly.instantiate(module, imports);

        if (instance instanceof WebAssembly.Instance) {
            return { instance, module };
        } else {
            return instance;
        }
    }

    function expectedResponseType(type) {
        switch (type) {
            case 'basic': case 'cors': case 'default': return true;
        }
        return false;
    }
}

function initSync(module) {
    if (wasm !== undefined) return wasm;


    if (module !== undefined) {
        if (Object.getPrototypeOf(module) === Object.prototype) {
            ({module} = module)
        } else {
            console.warn('using deprecated parameters for `initSync()`; pass a single object instead')
        }
    }

    const imports = __wbg_get_imports();
    if (!(module instanceof WebAssembly.Module)) {
        module = new WebAssembly.Module(module);
    }
    const instance = new WebAssembly.Instance(module, imports);
    return __wbg_finalize_init(instance, module);
}

let __wbg_init_promise;
async function __wbg_init(module_or_path) {
    if (wasm !== undefined) return wasm;
    if (__wbg_init_promise === undefined) {
        __wbg_init_promise = __wbg_init_once(module_or_path);
        __wbg_init_promise.catch(() => { __wbg_init_promise = undefined; });
    }
    return __wbg_init_promise;
}

async function __wbg_init_once(module_or_path) {

    if (module_or_path !== undefined) {
        if (Object.getPrototypeOf(module_or_path) === Object.prototype) {
            ({module_or_path} = module_or_path)
        } else {
            console.warn('using deprecated parameters for the initialization function; pass a single object instead')
        }
    }

    if (module_or_path === undefined) {
        module_or_path = new URL('dialer_bg.wasm', import.meta.url);
    }
    const imports = __wbg_get_imports();

    if (typeof module_or_path === 'string' || (typeof Request === 'function' && module_or_path instanceof Request) || (typeof URL === 'function' && module_or_path instanceof URL)) {
        module_or_path = fetch(module_or_path);
    }

    const { instance, module } = await __wbg_load(await module_or_path, imports);

    return __wbg_finalize_init(instance, module);
}

export { initSync, __wbg_init as default };
