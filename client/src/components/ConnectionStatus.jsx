import React from 'react';

export default function ConnectionStatus({ reconnecting, roomCode, toast }) {
  return (
    <>
      {reconnecting && (
        <div className="recovery-banner" role="status">
          🔄 Connection lost — rejoining Room {roomCode || '...'}...
        </div>
      )}
      {toast && <div className="recovery-toast" role="status">{toast}</div>}
    </>
  );
}
