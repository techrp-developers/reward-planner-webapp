import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MAX_VOICE_BYTES,
  createVoiceFile,
  getRemoteVoiceUrl,
  isVoiceMessage,
  selectRecordingMimeType,
} from '../src/modules/chat/voiceRecording.ts';

test('requests a supported recorder format in priority order', () => {
  assert.equal(selectRecordingMimeType((mime) => mime.includes('opus')), 'audio/webm;codecs=opus');
  assert.equal(selectRecordingMimeType((mime) => mime === 'audio/mp4'), 'audio/mp4');
  assert.equal(selectRecordingMimeType(() => false), undefined);
});

test('voice file preserves the recorder MIME type and every chunk byte', async () => {
  const mime = 'audio/webm;codecs=opus';
  const file = createVoiceFile([
    new Blob([Uint8Array.of(0, 255, 128)], { type: mime }),
    new Blob([Uint8Array.of(4, 8)], { type: mime }),
  ], mime);
  assert.equal(file.type, mime);
  assert.match(file.name, /^Voice-\d+\.webm$/);
  assert.deepEqual(new Uint8Array(await file.arrayBuffer()), Uint8Array.of(0, 255, 128, 4, 8));
  assert.match(createVoiceFile([new Blob(['data'], { type: 'audio/mp4' })], '').name, /\.m4a$/);
});

test('empty, oversized, or unsupported recordings are rejected', () => {
  assert.throws(() => createVoiceFile([], 'audio/webm'), /No audio/);
  assert.throws(() => createVoiceFile([new Blob([new Uint8Array(MAX_VOICE_BYTES + 1)])], 'audio/webm'), /25 MB/);
  assert.throws(() => createVoiceFile([new Blob(['text'])], 'text/plain'), /unsupported/);
});

test('file attachments and legacy voice labels are recognized without playing local or data URLs', () => {
  assert(isVoiceMessage({ messageType: 'file', attachmentMimeType: 'audio/mp4' }));
  assert(isVoiceMessage({ attachmentUrl: 'https://example.invalid/clip.ogg?download=1' }));
  assert(isVoiceMessage({ text: '🎤 Voice message (0:05)' }));
  assert(!isVoiceMessage({ messageType: 'file', attachmentUrl: 'https://example.invalid/report.pdf' }));
  assert.equal(getRemoteVoiceUrl('https://example.invalid/audio'), 'https://example.invalid/audio');
  const protectedUrl = '/v1/chat/conversations/42/audio/7/a5972ff3-e556-4b7e-8092-2280c3e5c983.webm';
  assert.equal(getRemoteVoiceUrl(protectedUrl), protectedUrl);
  assert.equal(getRemoteVoiceUrl(protectedUrl + '?redirect=evil'), undefined);
  assert.equal(getRemoteVoiceUrl('/v1/chat/conversations/42/audio/7/../voice.webm'), undefined);
  for (const url of ['blob:http://localhost/abc', 'data:audio/webm;base64,abc', 'https://user@example.invalid/audio', 'unknown']) {
    assert.equal(getRemoteVoiceUrl(url), undefined);
  }
});
