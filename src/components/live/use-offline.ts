import { useConvex } from "convex/react";
import { useEffect, useState } from "react";

/**
 * Whether the live connection dropped after it once worked. Read only after
 * mount: asking the Convex client during server rendering would open a
 * WebSocket there.
 */
export function useOffline(): boolean {
	const client = useConvex();
	const [offline, setOffline] = useState(false);
	useEffect(() => {
		const read = () => {
			const state = client.connectionState();
			setOffline(state.hasEverConnected && !state.isWebSocketConnected);
		};
		read();
		return client.subscribeToConnectionState(read);
	}, [client]);
	return offline;
}
