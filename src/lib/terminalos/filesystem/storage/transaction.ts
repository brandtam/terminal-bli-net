// Serialize the entire operation (including IndexedDB staging and rollback).
// Tests and runtimes without Web Locks still serialize within this realm.
let tail = Promise.resolve();
export function exclusive<T>(work: () => Promise<T>): Promise<T> {
	if (typeof navigator !== 'undefined' && navigator.locks)
		return navigator.locks.request('terminalos.manifest', work);
	const result = tail.then(work);
	tail = result.then(
		() => {},
		() => {}
	);
	return result;
}
