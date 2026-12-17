export const MAX_VOICE_BYTES = 25 * 1024 * 1024;

export type VoiceUpload = {
  file: File;
  duration: string;
  clientMessageId: string;
  uploaded?: { attachment_url: string; attachment_name: string; attachment_mime_type: string; size: number };
};

export type VoiceDraft = VoiceUpload & { previewUrl: string };

const recordingTypes = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'];
const audioExtensions: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
};

export function selectRecordingMimeType(isSupported: (type: string) => boolean): string | undefined {
  return recordingTypes.find(isSupported);
}

export function voiceMimeType(type: string): string {
  return type.split(';')[0].trim().toLowerCase();
}

export function createVoiceFile(chunks: Blob[], mimeType: string): File {
  const type = mimeType || chunks.find((chunk) => chunk.type)?.type || '';
  const extension = audioExtensions[voiceMimeType(type)];
  if (!extension) throw new Error('The browser recorded an unsupported audio format.');
  const bytes = chunks.reduce((total, chunk) => total + chunk.size, 0);
  if (!bytes) throw new Error('No audio was captured. Try recording again.');
  if (bytes > MAX_VOICE_BYTES) throw new Error('The recording exceeds the 25 MB upload limit.');
  return new File(chunks, `Voice-${Date.now()}.${extension}`, { type });
}

export function isProtectedVoiceUrl(value: string): boolean {
  return /^\/v1\/chat\/conversations\/[1-9]\d*\/audio\/[1-9]\d*\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(?:webm|ogg|opus|m4a|mp4)$/.test(value);
}

export function getRemoteVoiceUrl(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  if (isProtectedVoiceUrl(value)) return value;
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password
      ? value : undefined;
  } catch {
    return undefined;
  }
}

export function isVoiceMessage(message: { messageType?: string; attachmentMimeType?: string; attachmentUrl?: string; text?: string }): boolean {
  return message.messageType === 'audio' ||
    Boolean(message.attachmentMimeType?.toLowerCase().startsWith('audio/')) ||
    Boolean(message.text?.startsWith('🎤 Voice message')) ||
    /\.(webm|ogg|mp3|wav|m4a)(?:[?#]|$)/i.test(message.attachmentUrl ?? '');
}
