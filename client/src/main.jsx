import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

function createSocket() {
	const serverUrl = import.meta.env.VITE_SERVER_URL || 'http://localhost:3001';
	const websocketUrl = serverUrl.replace(/^http/, 'ws') + '/ws';
	const eventListeners = new Map();
	const responseCallbacks = new Map();
	const connectionListeners = new Set();
	const pending = [];
	let nextId = 1;
	let websocket;
	let reconnectTimer;
	let reconnectDelay = 1000;
	let reconnectEnabled = false;
	let connectionStatus = 'closed';

	const notifyConnection = (status) => {
		connectionStatus = status;
		connectionListeners.forEach((listener) => listener(status));
	};

	const flush = () => {
		while (websocket?.readyState === WebSocket.OPEN && pending.length) {
			websocket.send(JSON.stringify(pending.shift()));
		}
	};

	return {
		connect() {
			reconnectEnabled = true;
			window.clearTimeout(reconnectTimer);
			if (websocket && websocket.readyState !== WebSocket.CLOSED) return;
			notifyConnection('connecting');
			const currentSocket = new WebSocket(websocketUrl);
			websocket = currentSocket;
			currentSocket.onopen = () => {
				reconnectDelay = 1000;
				notifyConnection('open');
				flush();
			};
			currentSocket.onerror = () => {
				responseCallbacks.forEach((callback) => callback({ error: 'Connection failed. Please try again.' }));
				responseCallbacks.clear();
			};
			currentSocket.onclose = () => {
				if (websocket !== currentSocket) return;
				websocket = undefined;
				responseCallbacks.forEach((callback) => callback({ error: 'Connection closed. Please reconnect.' }));
				responseCallbacks.clear();
				notifyConnection('closed');
				if (reconnectEnabled) {
					reconnectTimer = window.setTimeout(() => {
						if (reconnectEnabled) this.connect();
					}, reconnectDelay);
					reconnectDelay = Math.min(reconnectDelay * 2, 10000);
				}
			};
			currentSocket.onmessage = ({ data }) => {
				let message;
				try {
					message = JSON.parse(data);
				} catch {
					return;
				}
				if (message.event) {
					eventListeners.get(message.event)?.forEach((listener) => listener(message.data));
				}
				if (message.response) {
					const callback = responseCallbacks.get(message.response.id);
					callback?.(message.response);
					responseCallbacks.delete(message.response.id);
				}
			};
		},
		emit(event, payload, callback) {
			const id = String(nextId++);
			responseCallbacks.set(id, callback || (() => {}));
			const message = { id, event, payload };
			if (websocket?.readyState === WebSocket.OPEN) websocket.send(JSON.stringify(message));
			else pending.push(message);
		},
		on(event, listener) {
			eventListeners.set(event, [...(eventListeners.get(event) || []), listener]);
		},
		off(event, listener) {
			const listeners = eventListeners.get(event) || [];
			eventListeners.set(event, listeners.filter((item) => item !== listener));
		},
		onConnection(listener) {
			connectionListeners.add(listener);
			listener(connectionStatus);
		},
		offConnection(listener) {
			connectionListeners.delete(listener);
		},
		disconnect() {
			reconnectEnabled = false;
			window.clearTimeout(reconnectTimer);
			pending.length = 0;
			const currentSocket = websocket;
			websocket = undefined;
			notifyConnection('disconnected');
			currentSocket?.close();
		},
		removeAllListeners() {
			eventListeners.clear();
		},
	};
}

const socket = createSocket();
createRoot(document.getElementById('root')).render(<StrictMode><App socket={socket} /></StrictMode>);
