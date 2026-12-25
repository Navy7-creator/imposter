import React, { useEffect, useRef, useState } from 'react';

export default function RoomShare({ code }) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState('');
  const copyTimer = useRef(null);
  const link = `${window.location.origin}/?room=${encodeURIComponent(code)}`;

  useEffect(() => () => window.clearTimeout(copyTimer.current), []);

  const copyInvite = async () => {
    let copiedToClipboard = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link);
        copiedToClipboard = true;
      }
    } catch {
      copiedToClipboard = false;
    }

    if (!copiedToClipboard) {
      const input = document.createElement('textarea');
      input.value = link;
      input.setAttribute('readonly', '');
      input.style.position = 'fixed';
      input.style.opacity = '0';
      try {
        document.body.appendChild(input);
        input.focus();
        input.select();
        input.setSelectionRange(0, input.value.length);
        copiedToClipboard = document.execCommand('copy');
      } catch {
        copiedToClipboard = false;
      } finally {
        input.remove();
      }
      if (!copiedToClipboard) {
        setCopyError('Could not copy link. Please copy it from the address bar.');
        return;
      }
    }

    setCopyError('');
    setCopied(true);
    window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopied(false), 2000);
  };

  const shareInvite = async () => {
    try {
      await navigator.share({
        title: 'Join my Imposter & Friends room',
        text: 'Join my Imposter game room!',
        url: link,
      });
    } catch {
      // Sharing was cancelled.
    }
  };

  return (
    <div className="invite-actions">
      <button type="button" className="share-room" onClick={copyInvite} title="Copy room invite link">
        {copied ? '✅ Link Copied!' : '🔗 Copy Invite Link'}
      </button>
      {typeof navigator !== 'undefined' && navigator.share && (
        <button type="button" className="share-room native-share" onClick={shareInvite} title="Share room invite">
          Share
        </button>
      )}
      {copyError && <span className="invite-error" role="status">{copyError}</span>}
    </div>
  );
}
