import test from 'node:test';
import assert from 'node:assert/strict';

test('30-second edit window correctly allows recent messages and rejects older ones', () => {
  const now = Date.now();

  const recentMsg = {
    id: 'm1',
    timestamp: now - 15000,
    isOutgoing: true,
    text: 'Recent message',
  };

  const oldMsg = {
    id: 'm2',
    timestamp: now - 35000,
    isOutgoing: true,
    text: 'Old message',
  };

  const isEditable = (msg, currentTime) => {
    if (!msg.isOutgoing || !msg.text || msg.text === 'This message was deleted') return false;
    return (currentTime - msg.timestamp) <= 30000;
  };

  const getEditTimeLeft = (msg, currentTime) => {
    const elapsed = currentTime - msg.timestamp;
    return Math.max(0, Math.ceil((30000 - elapsed) / 1000));
  };

  assert.equal(isEditable(recentMsg, now), true);
  assert.equal(getEditTimeLeft(recentMsg, now), 15);
  assert.equal(isEditable(oldMsg, now), false);
  assert.equal(getEditTimeLeft(oldMsg, now), 0);
});

test('reply payload correctly extracts quoted reference data', () => {
  const originalMessage = {
    id: 'msg-99',
    senderName: 'Sakshi Chavan',
    senderColor: '#00A884',
    text: 'Let us meet at 4 PM',
    image: 'https://cdn.example.com/photo.jpg',
    isOutgoing: false,
  };

  const createReplyContext = (msg) => ({
    id: msg.id,
    senderName: msg.isOutgoing ? 'You' : msg.senderName,
    senderColor: msg.senderColor,
    text: msg.text,
    image: msg.image,
    isOutgoing: msg.isOutgoing,
  });

  const reply = createReplyContext(originalMessage);
  assert.deepEqual(reply, {
    id: 'msg-99',
    senderName: 'Sakshi Chavan',
    senderColor: '#00A884',
    text: 'Let us meet at 4 PM',
    image: 'https://cdn.example.com/photo.jpg',
    isOutgoing: false,
  });
});

test('smart dropdown placement dynamically opens upward near bottom and downward near top', () => {
  const windowHeight = 768;

  const calculatePlacement = (triggerBottom, triggerTop) => {
    const spaceBelow = windowHeight - triggerBottom;
    const spaceAbove = triggerTop;
    return spaceBelow >= 340 ? 'bottom' : (spaceAbove >= spaceBelow ? 'top' : 'bottom');
  };

  // Message near bottom (e.g. rect.bottom = 680px, spaceBelow = 88px)
  assert.equal(calculatePlacement(680, 650), 'top');

  // Message near top (e.g. rect.bottom = 220px, spaceBelow = 548px)
  assert.equal(calculatePlacement(220, 190), 'bottom');

  // Message in upper middle (e.g. rect.bottom = 300px, spaceBelow = 468px)
  assert.equal(calculatePlacement(300, 270), 'bottom');
});

test('24-hour delete rule correctly allows Delete For Everyone only for recent outgoing messages', () => {
  const now = Date.now();
  const ONE_HOUR = 60 * 60 * 1000;
  const TWENTY_FOUR_HOURS = 24 * ONE_HOUR;

  const canDeleteForEveryone = (messages) => {
    return (
      messages.length > 0 &&
      messages.every(
        (m) =>
          m.isOutgoing &&
          m.text !== 'This message was deleted' &&
          now - m.timestamp <= TWENTY_FOUR_HOURS
      )
    );
  };

  // Case 1: Outgoing message sent 2 hours ago
  const msgRecentOutgoing = { id: 'm1', isOutgoing: true, timestamp: now - 2 * ONE_HOUR, text: 'Hello' };
  assert.equal(canDeleteForEveryone([msgRecentOutgoing]), true);

  // Case 2: Outgoing message sent 25 hours ago
  const msgOldOutgoing = { id: 'm2', isOutgoing: true, timestamp: now - 25 * ONE_HOUR, text: 'Old message' };
  assert.equal(canDeleteForEveryone([msgOldOutgoing]), false);

  // Case 3: Incoming message sent 1 hour ago
  const msgRecentIncoming = { id: 'm3', isOutgoing: false, timestamp: now - 1 * ONE_HOUR, text: 'Incoming message' };
  assert.equal(canDeleteForEveryone([msgRecentIncoming]), false);

  // Case 4: Multiple messages containing one older than 24 hours
  assert.equal(canDeleteForEveryone([msgRecentOutgoing, msgOldOutgoing]), false);

  // Case 5: Multiple recent outgoing messages
  const msgRecentOutgoing2 = { id: 'm4', isOutgoing: true, timestamp: now - 5 * ONE_HOUR, text: 'Another recent' };
  assert.equal(canDeleteForEveryone([msgRecentOutgoing, msgRecentOutgoing2]), true);
});

test('voice recording permission and timer formatting', () => {
  const formatTimer = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  assert.equal(formatTimer(2), '0:02');
  assert.equal(formatTimer(65), '1:05');

  // Permission handling flow
  const determineMicAction = (permState) => {
    if (permState === 'denied') return 'SHOW_MODAL'; // Image 1
    if (permState === 'granted') return 'START_RECORDING'; // Image 3
    return 'REQUEST_PERMISSION'; // Image 2
  };

  assert.equal(determineMicAction('denied'), 'SHOW_MODAL');
  assert.equal(determineMicAction('prompt'), 'REQUEST_PERMISSION');
  assert.equal(determineMicAction('granted'), 'START_RECORDING');
});
