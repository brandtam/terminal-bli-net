import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { isPublicBoard } from '$lib/server/dialer/boards';
import { bearerToken, dialerEnv, withBoardNode } from '$lib/server/dialer/guard';
import { mintSocketTicket, consumeSocketTicket } from '$lib/server/dialer/session';

export const POST: RequestHandler = async ({ params, request, platform }) => {
	const env = dialerEnv(platform);
	if (!isPublicBoard(params.board)) throw error(404, 'NO SUCH BOARD');
	const ticket = await mintSocketTicket(
		env.DIALER_DB,
		params.board,
		bearerToken(request),
		new Date()
	);
	if (!ticket) throw error(401, 'NO CARRIER');
	return json({ ticket }, { headers: { 'Cache-Control': 'no-store' } });
};

/** Only the ticket travels in the URL. The node trusts the handle set here. */
export const GET: RequestHandler = async ({ params, request, url, platform }) => {
	const env = dialerEnv(platform);

	if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
		throw error(426, 'EXPECTED WEBSOCKET');
	}
	if (!isPublicBoard(params.board)) throw error(404, 'NO SUCH BOARD');

	const origin = request.headers.get('Origin');
	if (origin && origin !== url.origin) throw error(403, 'NO CARRIER');
	const handle = await consumeSocketTicket(
		env.DIALER_DB,
		params.board,
		url.searchParams.get('ticket') ?? '',
		new Date()
	);
	if (!handle) throw error(401, 'NO CARRIER');

	const headers = new Headers(request.headers);
	headers.set('X-Dialer-Handle', handle);
	const node = env.DIALER_BOARD_NODE.get(env.DIALER_BOARD_NODE.idFromName(params.board));
	return withBoardNode(() => node.fetch(new Request(request, { headers })));
};
