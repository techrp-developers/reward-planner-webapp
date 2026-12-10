// src/modules/chat/services/chatApi.ts
import { CanceledError, isCancel } from 'axios';
import { api, getApiSession, type AuthenticatedRequestConfig } from '../../../api/client';
import { ENDPOINTS } from '../../../api/endpoints';
import { isProtectedVoiceUrl, voiceMimeType, type VoiceUpload } from '../voiceRecording';

export interface BackendChatUser {
  user_id: number;
  name: string;
  user_image: string | null;
  department: string | null;
  role: string | null;
}

export interface BackendPresence {
  user_id: number;
  online: boolean;
  last_seen_at: string | null;
}

export interface BackendConversationMember {
  user_id: number;
  name: string;
  user_image: string | null;
  role: 'admin' | 'member';
}

export interface BackendConversation {
  conversation_id: number;
  type: 'direct' | 'group';
  name: string | null;
  description: string | null;
  image_url: string | null;
  theme_key?: string;
  updated_at: string;
  role: 'admin' | 'member';
  last_message_id: number | null;
  last_message: string | null;
  last_message_type: 'text' | 'image' | 'document' | 'poll' | 'file' | 'audio' | null;
  last_message_at: string | null;
  last_sender_id: number | null;
  unread_count: number;
  members: BackendConversationMember[];
}

export interface BackendMessage {
  message_id: number;
  conversation_id: number;
  sender_id: number;
  sender_name: string;
  sender_image: string | null;
  client_message_id: string | null;
  message_type: 'text' | 'image' | 'document' | 'poll' | 'file' | 'audio';
  body: string | null;
  attachment_url: string | null;
  attachment_name: string | null;
  attachment_mime_type: string | null;
  reply_to_message_id: number | null;
  edited_at: string | null;
  deleted_at: string | null;
  created_at: string;
  read_by?: Array<{ user_id: number; name: string }>;
  is_read?: boolean;
  poll?: any;
}

function getChatAccessToken(): string | null {
  try {
    return sessionStorage.getItem('rp_access_token');
  } catch {
    return null;
  }
}

export const hasChatSession = (): boolean => Boolean(getChatAccessToken());

function employeeId(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export const getCurrentUserId = (): number | null => {
  const token = getChatAccessToken();
  if (!token) return null;
  try {
    const payload = token.split('.')[1];
    const claims = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
    return employeeId(claims.user_id ?? claims.userId);
  } catch {
    return null;
  }
};

export interface UserProfileData {
  userId: number | null;
  name: string;
  email?: string;
  phone?: string;
  userImage?: string | null;
  role?: string;
  department?: string;
  companyName?: string;
  thought?: string;
  rewardPoints?: number;
}

type EmployeeProfile = {
  user_id?: unknown;
  userId?: unknown;
  id?: unknown;
  name?: string;
  email?: string;
  phone?: string;
  userImage?: string | null;
  user_image?: string | null;
  employeeInfo?: { role?: string; department?: string };
  role?: string;
  department?: string;
  company?: { name?: string };
  company_name?: string;
  thought?: string;
  rewardPoints?: number;
  reward_points?: number;
};

function mapUserProfile(profile: EmployeeProfile, userId: number): UserProfileData | undefined {
  if (employeeId(profile.user_id ?? profile.userId ?? profile.id) !== userId) return undefined;
  return {
    userId,
    name: profile.name || '',
    email: profile.email,
    phone: profile.phone,
    userImage: profile.userImage || profile.user_image,
    role: profile.employeeInfo?.role || profile.role,
    department: profile.employeeInfo?.department || profile.department,
    companyName: profile.company?.name || profile.company_name,
    thought: profile.thought,
    rewardPoints: profile.rewardPoints ?? profile.reward_points,
  };
}

export const getCurrentUserProfile = (): UserProfileData => {
  const userId = getCurrentUserId();
  if (userId !== null) {
    try {
      const cached = sessionStorage.getItem('rp_user_profile');
      const profile = cached && mapUserProfile(JSON.parse(cached), userId);
      if (profile) return profile;
    } catch {}
  }
  return { userId, name: '' };
};

export const fetchCurrentUserProfile = async (): Promise<UserProfileData> => {
  const session = getApiSession();
  const userId = getCurrentUserId();
  const res = await api.get(ENDPOINTS.auth.userInfo, getRequestConfig(session));
  if (session !== getApiSession()) throw new CanceledError('The signed-in session changed.');
  if (userId !== null && res.data?.data) {
    const profile = mapUserProfile(res.data.data, userId);
    if (profile) return profile;
  }
  return getCurrentUserProfile();
};

export const getChatWsUrl = (): string | null => {
  const token = getChatAccessToken();
  return token ? `wss://rewardplanners.com/ws/chat?token=${encodeURIComponent(token)}` : null;
};

const getRequestConfig = (session = getApiSession()): AuthenticatedRequestConfig => ({
  authSession: session,
  requiresSession: true,
});

export const fetchChatUsers = async (search = ''): Promise<BackendChatUser[]> => {
  const res = await api.get(ENDPOINTS.chat.users(search), getRequestConfig());
  return res.data?.data || [];
};

export const fetchPresence = async (userIds: number[]): Promise<BackendPresence[]> => {
  if (!userIds.length) return [];
  const res = await api.get(ENDPOINTS.chat.presence(userIds), getRequestConfig());
  return res.data?.data || [];
};

export const fetchConversations = async (): Promise<BackendConversation[]> => {
  const res = await api.get(ENDPOINTS.chat.conversations, getRequestConfig());
  return res.data?.data || [];
};

export const createConversationApi = async (data: {
  type: 'direct' | 'group';
  member_ids: number[];
  name?: string;
  description?: string;
}): Promise<{ conversation_id: number }> => {
  const res = await api.post(ENDPOINTS.chat.conversations, data, getRequestConfig());
  return res.data?.data;
};

export const fetchMessages = async (
  conversationId: string | number,
  beforeId?: number,
  limit = 50
): Promise<BackendMessage[]> => {
  const res = await api.get(
    ENDPOINTS.chat.messages(conversationId, beforeId, limit),
    getRequestConfig()
  );
  return res.data?.data || [];
};

export const sendMessageApi = async (
  conversationId: string | number,
  payload: {
    body?: string;
    message_type?: string;
    attachment_url?: string;
    attachment_name?: string;
    attachment_mime_type?: string;
    client_message_id?: string;
    reply_to_message_id?: number;
  },
  session = getApiSession()
): Promise<BackendMessage> => {
  const res = await api.post(
    ENDPOINTS.chat.sendMessage(conversationId),
    {
      message_type: payload.message_type || 'text',
      body: payload.body || '',
      attachment_url: payload.attachment_url,
      attachment_name: payload.attachment_name,
      attachment_mime_type: payload.attachment_mime_type,
      client_message_id: payload.client_message_id,
      reply_to_message_id: payload.reply_to_message_id,
    },
    getRequestConfig(session)
  );
  return res.data?.data;
};

export const markConversationRead = async (
  conversationId: string | number,
  messageId: number
): Promise<void> => {
  await api.post(
    ENDPOINTS.chat.markRead(conversationId),
    { message_id: messageId },
    getRequestConfig()
  );
};

export const deleteMessageApi = async (
  conversationId: string | number,
  messageId: number
): Promise<{ message_id: number; conversation_id: number; deleted_at: string }> => {
  const res = await api.delete(
    ENDPOINTS.chat.deleteMessage(conversationId, messageId),
    getRequestConfig()
  );
  return res.data?.data;
};

export const editMessageApi = async (
  conversationId: string | number,
  messageId: number,
  newText: string
): Promise<{ message_id: number; body?: string; edited_at?: string }> => {
  const config = getRequestConfig();
  try {
    const res = await api.patch(
      `/v1/chat/conversations/${conversationId}/messages/${messageId}`,
      { body: newText },
      config
    );
    return res.data?.data || { message_id: messageId, body: newText };
  } catch (err) {
    if (isCancel(err) || config.authSession !== getApiSession()) throw err;
    try {
      const res = await api.put(
        `/v1/chat/conversations/${conversationId}/messages/${messageId}`,
        { body: newText },
        config
      );
      return res.data?.data || { message_id: messageId, body: newText };
    } catch (retryError) {
      if (isCancel(retryError) || config.authSession !== getApiSession()) throw retryError;
      return { message_id: messageId, body: newText };
    }
  }
};

export const uploadChatImage = async (
  file: File
): Promise<{
  attachment_url: string;
  attachment_name: string;
  attachment_mime_type: string;
  size: number;
}> => {
  const formData = new FormData();
  formData.append('image', file);
  const config = getRequestConfig();
  const res = await api.post(ENDPOINTS.chat.uploadImage, formData, {
    ...config,
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });
  return res.data?.data;
};

export const uploadChatDocument = async (
  file: File,
  conversationId?: number
): Promise<{
  attachment_url: string;
  attachment_name: string;
  attachment_mime_type: string;
  size: number;
}> => {
  const formData = new FormData();
  formData.append('document', file);
  const res = await api.post(ENDPOINTS.chat.uploadDocument, formData, {
    ...getRequestConfig(),
    params: conversationId === undefined ? undefined : { conversation_id: conversationId },
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });
  return res.data?.data;
};

export async function fetchChatVoice(url: string, signal?: AbortSignal): Promise<Blob> {
  if (!isProtectedVoiceUrl(url)) throw new Error('Invalid voice attachment URL.');
  const response = await api.get<Blob>(url, { ...getRequestConfig(), responseType: 'blob', signal });
  if (!response.data.size || !response.data.type.startsWith('audio/')) {
    throw new Error('The voice attachment is unavailable.');
  }
  return response.data;
}

export async function sendVoiceMessageApi(conversationId: number, draft: VoiceUpload, replyId?: number) {
  if (!Number.isSafeInteger(conversationId) || conversationId < 1) {
    throw new Error('Voice messages require a connected conversation.');
  }
  const session = getApiSession();
  if (!draft.uploaded) {
    const uploaded = await uploadChatDocument(draft.file, conversationId);
    if (!uploaded?.attachment_url || !isProtectedVoiceUrl(uploaded.attachment_url) ||
      !uploaded.attachment_url.startsWith(`/v1/chat/conversations/${conversationId}/audio/`) ||
      typeof uploaded?.attachment_mime_type !== 'string' ||
      voiceMimeType(uploaded.attachment_mime_type) !== voiceMimeType(draft.file.type) ||
      uploaded.size !== draft.file.size) {
      throw new Error('The upload service did not confirm the recording.');
    }
    draft.uploaded = uploaded;
  }
  if (getApiSession() !== session) throw new Error('The signed-in session changed.');

  const { attachment_url, attachment_name, attachment_mime_type } = draft.uploaded;
  const message = await sendMessageApi(conversationId, {
    message_type: 'file',
    body: draft.duration ? `🎤 Voice message (${draft.duration})` : '🎤 Voice message',
    attachment_url,
    attachment_name,
    attachment_mime_type,
    client_message_id: draft.clientMessageId,
    reply_to_message_id: replyId,
  }, session);
  if (!message?.message_id || message.attachment_url !== attachment_url) {
    throw new Error('The chat service did not confirm delivery of the recording.');
  }
  return message;
}

export const addGroupMembersApi = async (
  conversationId: string | number,
  memberIds: number[]
): Promise<void> => {
  await api.post(
    ENDPOINTS.chat.groupMembers(conversationId),
    { member_ids: memberIds },
    getRequestConfig()
  );
};

export const removeGroupMemberApi = async (
  conversationId: string | number,
  userId: number
): Promise<void> => {
  await api.delete(
    ENDPOINTS.chat.removeGroupMember(conversationId, userId),
    getRequestConfig()
  );
};

export const leaveGroupApi = async (
  conversationId: string | number
): Promise<void> => {
  await api.post(
    ENDPOINTS.chat.leaveGroup(conversationId),
    {},
    getRequestConfig()
  );
};

export const updateGroupApi = async (
  conversationId: string | number,
  data: { name?: string; description?: string }
): Promise<void> => {
  await api.patch(
    ENDPOINTS.chat.conversationById(conversationId),
    data,
    getRequestConfig()
  );
};

export const uploadGroupImageApi = async (
  conversationId: string | number,
  file: File
): Promise<{ conversation_id: number; image_url: string }> => {
  const formData = new FormData();
  formData.append('image', file);
  const config = getRequestConfig();
  const res = await api.post(ENDPOINTS.chat.groupImage(conversationId), formData, {
    ...config,
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });
  return res.data?.data;
};
