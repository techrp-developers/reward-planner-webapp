// src/modules/chat/components/ChatConversation.tsx
import React, { useState, useRef, useEffect, useCallback, useLayoutEffect, lazy, Suspense } from 'react';
import {
  ArrowLeft,
  Smile,
  Paperclip,
  Mic,
  Send,
  Users,
  Megaphone,
  Check,
  CheckCheck,
  Clock,
  Image as ImageIcon,
  FileText,
  Camera,
  X,
  Volume2,
  Loader2,
  Trash2,
  Ban,
  Download,
  Lock,
  Phone,
  Video,
  MoreVertical,
  Reply,
  Copy,
  Pencil,
  ChevronDown,
  Info,
  CornerUpRight,
  Pin,
  Star,
  Plus,
  Search,
  Pause,
  Play,
  Square,
} from 'lucide-react';
import { isAxiosError } from 'axios';
import { ChatConversation, ChatMessage, MessageStatus, ChatMessageReply } from '../chatTypes';
import { fetchChatVoice, uploadChatImage, uploadChatDocument } from '../services/chatApi';
import { MessageStatusIcon } from './MessageStatusIcon';
import { createVoiceFile, getRemoteVoiceUrl, isProtectedVoiceUrl, isVoiceMessage, selectRecordingMimeType, type VoiceDraft } from '../voiceRecording';

interface ChatConversationProps {
  conversation: ChatConversation;
  allConversations?: ChatConversation[];
  onBackMobile: () => void;
  onSendMessage: (
    text: string,
    image?: string,
    attachmentData?: { url: string; name: string; mimeType: string; type: string },
    replyTo?: ChatMessageReply
  ) => void;
  onSendVoice: (draft: VoiceDraft, replyTo?: ChatMessageReply) => Promise<void>;
  onAudioCall: () => void;
  onVideoCall: () => void;
  onOpenInfo: () => void;
  onDeleteMessage?: (messageId: string) => void;
  onDeleteMessages?: (messageIds: string[], deleteType: 'for_everyone' | 'for_me') => void;
  onEditMessage?: (messageId: string, newText: string) => void;
  onReactMessage?: (messageId: string, emoji: string) => void;
  onStarMessage?: (messageId: string) => void;
  onPinMessage?: (messageId: string) => void;
  onForwardMessage?: (targetChatId: string, message: ChatMessage) => void | Promise<void>;
  onOpenDisappearingModal?: () => void;
  onClearMessages?: () => void;
}

// Full emoji picker, split into its own chunk and fetched the first time it opens.
const ChatEmojiPicker = lazy(() => import('./ChatEmojiPicker'));
const REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

/**
 * Downloads a file or image directly to the client's device
 */
const downloadFile = async (url: string, filename = 'download.jpg') => {
  try {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) throw new Error('Fetch failed');
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
  } catch {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
};

export const ChatConversationView: React.FC<ChatConversationProps> = ({
  conversation,
  allConversations = [],
  onBackMobile,
  onSendMessage,
  onSendVoice,
  onAudioCall,
  onVideoCall,
  onOpenInfo,
  onDeleteMessage,
  onDeleteMessages,
  onEditMessage,
  onReactMessage,
  onStarMessage,
  onPinMessage,
  onForwardMessage,
  onOpenDisappearingModal,
  onClearMessages,
}) => {
  const [inputText, setInputText] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [isRecordingPaused, setIsRecordingPaused] = useState(false);
  const [isPreparingVoice, setIsPreparingVoice] = useState(false);
  const [isStoppingVoice, setIsStoppingVoice] = useState(false);
  const [isSendingVoice, setIsSendingVoice] = useState(false);
  const [voiceDraft, setVoiceDraft] = useState<VoiceDraft | null>(null);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [showMicPermissionModal, setShowMicPermissionModal] = useState(false);
  const [waveLevels, setWaveLevels] = useState<number[]>(() => Array.from({ length: 30 }, () => 4));
  const [playingVoiceMsgId, setPlayingVoiceMsgId] = useState<string | null>(null);

  // WhatsApp Features State: Reply, Edit within 30s, Menu, Reactions, Forward, Info, Toast, Time Ticker
  const [replyingTo, setReplyingTo] = useState<ChatMessageReply | null>(null);
  const [editingMessage, setEditingMessage] = useState<{ id: string; text: string; timestamp: number } | null>(null);
  const [activeMenuMsgId, setActiveMenuMsgId] = useState<string | null>(null);
  const [menuPlacement, setMenuPlacement] = useState<'top' | 'bottom'>('bottom');
  const [reactionTargetMsgId, setReactionTargetMsgId] = useState<string | null>(null);
  // Full picker opened by "More reactions": the message it reacts to and the button it opened from.
  const [reactionPicker, setReactionPicker] = useState<{ messageId: string; anchor: { top: number; bottom: number; left: number; width: number } } | null>(null);
  const [viewportSize, setViewportSize] = useState(() => ({ width: window.innerWidth, height: window.visualViewport?.height ?? window.innerHeight }));
  const reactionPanelRef = useRef<HTMLDivElement>(null);
  const [forwardingMessage, setForwardingMessage] = useState<ChatMessage | null>(null);
  const [forwardSearch, setForwardSearch] = useState('');
  const [infoMessage, setInfoMessage] = useState<ChatMessage | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  // WhatsApp Multi-Select Delete Mode & Confirmation Modal (Image 1 & 2)
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedMessageIds, setSelectedMessageIds] = useState<Set<string>>(new Set());
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  const menuRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const emojiPanelRef = useRef<HTMLDivElement>(null);
  const emojiButtonRef = useRef<HTMLButtonElement>(null);
  // Last caret/selection in the message input, and the text it belongs to, so an
  // emoji chosen after focus moved into the picker still lands where the user was.
  const inputSelectionRef = useRef<{ start: number; end: number; text: string } | null>(null);
  const pendingCaretRef = useRef<number | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const audioPlayerRef = useRef<{ id: string; element: HTMLAudioElement; objectUrl?: string } | null>(null);
  const voicePlaybackRequest = useRef<AbortController | null>(null);
  const voiceDraftRef = useRef<VoiceDraft | null>(null);
  const voiceRequestRef = useRef<AbortController | null>(null);
  const sendingVoiceRef = useRef<VoiceDraft | null>(null);
  const recordingTimeRef = useRef({ startedAt: 0, elapsedMs: 0 });

  // Live timer tick for 30s edit window countdown
  useEffect(() => {
    if (activeMenuMsgId || editingMessage) {
      const interval = setInterval(() => setNow(Date.now()), 1000);
      return () => clearInterval(interval);
    }
  }, [activeMenuMsgId, editingMessage]);

  // Toast notification helper
  const showToast = (message: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast(message);
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 2200);
  };

  // Close dropdown menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowMenu(false);
      }
    };
    if (showMenu) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showMenu]);

  // Auto-scroll to bottom
  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
    messagesEndRef.current?.scrollIntoView({ behavior });
  };

  useEffect(() => {
    scrollToBottom('auto');
  }, [conversation.id]);

  useEffect(() => {
    scrollToBottom('smooth');
  }, [conversation.messages.length]);

  // Format MM:SS timer (Matching Image 3)
  const formatTimer = (totalSeconds: number): string => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const getRecordingSeconds = useCallback(() => {
    const { startedAt, elapsedMs } = recordingTimeRef.current;
    return Math.floor((elapsedMs + (startedAt ? performance.now() - startedAt : 0)) / 1000);
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval>;
    if (isRecordingVoice && !isRecordingPaused) {
      timer = setInterval(() => setRecordSeconds(getRecordingSeconds()), 250);
    }
    return () => clearInterval(timer);
  }, [isRecordingVoice, isRecordingPaused, getRecordingSeconds]);

  // Live soundwave animation while recording (Matching Image 3)
  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (isRecordingVoice && !isRecordingPaused) {
      interval = setInterval(() => {
        if (analyserRef.current) {
          const dataArray = new Uint8Array(analyserRef.current.frequencyBinCount);
          analyserRef.current.getByteFrequencyData(dataArray);
          const bars: number[] = [];
          const step = Math.max(1, Math.floor(dataArray.length / 30));
          for (let i = 0; i < 30; i++) {
            const val = dataArray[i * step] || 0;
            const height = Math.round(4 + (val / 255) * 22);
            bars.push(height);
          }
          setWaveLevels(bars);
        }
      }, 80);
    } else if (isRecordingPaused) {
      setWaveLevels((prev) => prev.map(() => 4));
    }
    return () => clearInterval(interval);
  }, [isRecordingVoice, isRecordingPaused]);

  // Calculate remaining seconds for 30s edit rule
  const getEditTimeLeft = (msg: ChatMessage): number => {
    const elapsed = now - msg.timestamp;
    return Math.max(0, Math.ceil((30000 - elapsed) / 1000));
  };

  // Dynamically determine whether dropdown should open upwards or downwards
  const handleToggleMenu = (e: React.MouseEvent, msgId: string) => {
    e.stopPropagation();
    if (activeMenuMsgId === msgId) {
      setActiveMenuMsgId(null);
      return;
    }
    const triggerEl = e.currentTarget as HTMLElement;
    const rect = triggerEl.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    // Context menu height is ~340px. If space below is less than 340px and there's more space above, open upwards.
    const placement = spaceBelow >= 340 ? 'bottom' : (spaceAbove >= spaceBelow ? 'top' : 'bottom');
    setMenuPlacement(placement);
    setActiveMenuMsgId(msgId);
  };

  // Start reply mode
  const handleStartReply = (msg: ChatMessage) => {
    setReplyingTo({
      id: msg.id,
      senderName: msg.isOutgoing ? 'You' : msg.senderName,
      senderColor: msg.senderColor,
      text: msg.text,
      image: msg.image,
      isOutgoing: msg.isOutgoing,
    });
    setEditingMessage(null);
    setActiveMenuMsgId(null);
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  // Copy text to clipboard
  const handleCopyText = (text?: string) => {
    if (!text) return;
    navigator.clipboard
      .writeText(text)
      .then(() => {
        showToast('Message copied to clipboard');
      })
      .catch(() => {
        showToast('Failed to copy');
      });
    setActiveMenuMsgId(null);
  };

  // Download image or attachment
  const handleDownload = (url?: string, name?: string) => {
    if (!url) return;
    showToast('Downloading...');
    downloadFile(url, name || `rp-image-${Date.now()}.jpg`);
    setActiveMenuMsgId(null);
  };

  // Start multi-select delete mode (Matching Image 1)
  const handleStartDeleteSelection = (msgId: string) => {
    setActiveMenuMsgId(null);
    setIsSelectionMode(true);
    setSelectedMessageIds(new Set([msgId]));
  };

  // Toggle selection for a message
  const handleToggleSelectMessage = (msgId: string) => {
    setSelectedMessageIds((prev) => {
      const next = new Set(prev);
      if (next.has(msgId)) {
        next.delete(msgId);
        if (next.size === 0) {
          setIsSelectionMode(false);
        }
      } else {
        next.add(msgId);
      }
      return next;
    });
  };

  // Exit selection mode
  const handleExitSelection = () => {
    setIsSelectionMode(false);
    setSelectedMessageIds(new Set());
    setShowDeleteModal(false);
  };

  // 24-Hour rule for "Delete for everyone" (Image 2)
  // Only available if ALL selected messages are outgoing, not already deleted, and sent <= 24 hours ago
  const selectedMsgs = conversation.messages.filter((m) => selectedMessageIds.has(m.id));
  const canDeleteForEveryone =
    selectedMsgs.length > 0 &&
    selectedMsgs.every(
      (m) =>
        m.isOutgoing &&
        m.text !== 'This message was deleted' &&
        now - m.timestamp <= 24 * 60 * 60 * 1000
    );

  // Execute confirmed delete
  const handleConfirmDelete = (deleteType: 'for_everyone' | 'for_me') => {
    const ids = Array.from(selectedMessageIds);
    if (onDeleteMessages) {
      onDeleteMessages(ids, deleteType);
    } else if (onDeleteMessage) {
      ids.forEach((id) => onDeleteMessage(id));
    }
    showToast(deleteType === 'for_everyone' ? 'Message deleted for everyone' : 'Message deleted for me');
    setShowDeleteModal(false);
    setIsSelectionMode(false);
    setSelectedMessageIds(new Set());
  };

  // Start edit mode (within 30s only)
  const handleStartEdit = (msg: ChatMessage) => {
    const timeLeft = getEditTimeLeft(msg);
    if (timeLeft <= 0) {
      showToast('Edit time expired: Messages can only be edited within 30 seconds.');
      setActiveMenuMsgId(null);
      return;
    }
    setEditingMessage({
      id: msg.id,
      text: msg.text || '',
      timestamp: msg.timestamp,
    });
    setReplyingTo(null);
    setInputText(msg.text || '');
    setActiveMenuMsgId(null);
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  // Smooth scroll to original quoted message
  const handleScrollToOriginal = (messageId?: string) => {
    if (!messageId) return;
    const targetEl = document.getElementById(`msg-${messageId}`);
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      targetEl.classList.add('chat-bubble-highlight');
      setTimeout(() => {
        targetEl.classList.remove('chat-bubble-highlight');
      }, 1500);
    } else {
      showToast('Original message not found in visible history');
    }
  };

  const handleSend = async () => {
    // If user is currently editing a message
    if (editingMessage) {
      const elapsed = Date.now() - editingMessage.timestamp;
      if (elapsed > 30000) {
        showToast('Edit time expired: Messages can only be edited within 30 seconds.');
        setEditingMessage(null);
        setInputText('');
        return;
      }
      const trimmed = inputText.trim();
      if (!trimmed) {
        showToast('Message cannot be empty.');
        return;
      }
      onEditMessage?.(editingMessage.id, trimmed);
      showToast('Message edited');
      setEditingMessage(null);
      setInputText('');
      return;
    }

    if (!inputText.trim() && !previewImage && !selectedFile) return;

    const replyContext = replyingTo ? { ...replyingTo } : undefined;
    setReplyingTo(null);

    if (selectedFile) {
      try {
        setIsUploading(true);
        if (selectedFile.type.startsWith('image/')) {
          const res = await uploadChatImage(selectedFile);
          onSendMessage(
            inputText.trim(),
            res?.attachment_url || previewImage || undefined,
            res
              ? {
                  url: res.attachment_url,
                  name: res.attachment_name,
                  mimeType: res.attachment_mime_type,
                  type: 'image',
                }
              : undefined,
            replyContext
          );
        } else {
          const res = await uploadChatDocument(selectedFile);
          onSendMessage(
            inputText.trim(),
            undefined,
            res
              ? {
                  url: res.attachment_url,
                  name: res.attachment_name,
                  mimeType: res.attachment_mime_type,
                  type: 'document',
                }
              : undefined,
            replyContext
          );
        }
      } catch (err) {
        console.warn('File upload fallback:', err);
        onSendMessage(inputText.trim(), previewImage || undefined, undefined, replyContext);
      } finally {
        setIsUploading(false);
        setSelectedFile(null);
        setPreviewImage(null);
        setInputText('');
      }
      return;
    }

    onSendMessage(inputText.trim(), previewImage || undefined, undefined, replyContext);
    setInputText('');
    setPreviewImage(null);
    setSelectedFile(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const rememberInputSelection = () => {
    const el = inputRef.current;
    if (!el || el.selectionStart == null) return;
    inputSelectionRef.current = { start: el.selectionStart, end: el.selectionEnd ?? el.selectionStart, text: el.value };
  };

  // Insert at the caret, replacing any selected text. A remembered selection is
  // only trusted while the text is unchanged (send/edit reset it); otherwise append.
  const insertEmoji = (emoji: string) => {
    const el = inputRef.current;
    const live = el && document.activeElement === el && el.selectionStart != null
      ? { start: el.selectionStart, end: el.selectionEnd ?? el.selectionStart, text: el.value }
      : inputSelectionRef.current;
    const usable = live && live.text === inputText ? live : null;
    const start = usable ? Math.min(usable.start, usable.end) : inputText.length;
    const end = usable ? Math.max(usable.start, usable.end) : inputText.length;
    const next = inputText.slice(0, start) + emoji + inputText.slice(end);
    const caret = start + emoji.length;
    inputSelectionRef.current = { start: caret, end: caret, text: next };
    pendingCaretRef.current = caret;
    setInputText(next);
  };

  // Put the caret right after the inserted emoji once React has rendered the new value.
  // Refocus only with a fine pointer: on touch devices focusing would raise the
  // on-screen keyboard over the picker on every tap.
  useLayoutEffect(() => {
    const caret = pendingCaretRef.current;
    const el = inputRef.current;
    if (caret == null || !el) return;
    pendingCaretRef.current = null;
    if (window.matchMedia('(pointer: fine)').matches) el.focus({ preventScroll: true });
    el.setSelectionRange(caret, caret);
  }, [inputText]);

  const openReactionPicker = (e: React.MouseEvent<HTMLElement>, messageId: string) => {
    const r = e.currentTarget.getBoundingClientRect();
    setReactionTargetMsgId(null);
    setViewportSize({ width: window.innerWidth, height: window.visualViewport?.height ?? window.innerHeight });
    setReactionPicker({ messageId, anchor: { top: r.top, bottom: r.bottom, left: r.left, width: r.width } });
  };

  // Above the button when it fits, else below, else pinned to the bottom edge; always
  // clamped 8px inside the visible viewport (which shrinks when a phone keyboard opens).
  const reactionPickerBox = (() => {
    if (!reactionPicker) return null;
    const gap = 8;
    const { width: vw, height: vh } = viewportSize;
    const width = Math.min(350, vw - gap * 2);
    const height = Math.min(400, vh - gap * 2);
    const { anchor } = reactionPicker;
    const left = Math.min(Math.max(anchor.left + anchor.width / 2 - width / 2, gap), vw - width - gap);
    const above = anchor.top - height - gap;
    const below = anchor.bottom + gap;
    const top = above >= gap ? above : below + height <= vh - gap ? below : Math.max(gap, vh - height - gap);
    return { left, top, width, height };
  })();

  useEffect(() => {
    if (!reactionPicker) return;
    const onResize = () => setViewportSize({ width: window.innerWidth, height: window.visualViewport?.height ?? window.innerHeight });
    const onPointerDown = (e: PointerEvent) => {
      if (!reactionPanelRef.current?.contains(e.target as Node)) setReactionPicker(null);
    };
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') setReactionPicker(null); };
    window.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [reactionPicker]);

  // Close on a press outside the picker (the toggle button and the message input
  // keep it open, so the caret can be moved between emojis) or on Escape.
  useEffect(() => {
    if (!showEmojiPicker) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (emojiPanelRef.current?.contains(target) || emojiButtonRef.current?.contains(target) || inputRef.current?.contains(target)) return;
      setShowEmojiPicker(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setShowEmojiPicker(false);
      inputRef.current?.focus({ preventScroll: true });
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [showEmojiPicker]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      setShowAttachMenu(false);
      const reader = new FileReader();
      reader.onload = (event) => {
        setPreviewImage(event.target?.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleDocChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      setShowAttachMenu(false);
      setInputText((prev) => prev || `Document: ${file.name}`);
    }
  };

  const cleanupAudioStream = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (recorder) {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      recorder.onerror = null;
      if (recorder.state !== 'inactive') recorder.stop();
    }
    audioStreamRef.current?.getTracks().forEach((track) => track.stop());
    audioStreamRef.current = null;
    if (audioContextRef.current) void audioContextRef.current.close().catch(() => {});
    audioContextRef.current = null;
    analyserRef.current = null;
    audioChunksRef.current = [];
    recordingTimeRef.current = { startedAt: 0, elapsedMs: 0 };
  }, []);

  const releaseVoiceDraft = useCallback(() => {
    if (voiceDraftRef.current) URL.revokeObjectURL(voiceDraftRef.current.previewUrl);
    voiceDraftRef.current = null;
  }, []);

  const stopVoicePlayback = useCallback(() => {
    voicePlaybackRequest.current?.abort();
    voicePlaybackRequest.current = null;
    const player = audioPlayerRef.current;
    audioPlayerRef.current = null;
    if (!player) return;
    const audio = player.element;
    audio.onended = null;
    audio.onerror = null;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    if (player.objectUrl) URL.revokeObjectURL(player.objectUrl);
  }, []);

  useEffect(() => {
    setIsPreparingVoice(false);
    setIsStoppingVoice(false);
    setIsRecordingVoice(false);
    setIsRecordingPaused(false);
    setIsSendingVoice(false);
    setRecordSeconds(0);
    setVoiceDraft(null);
    setPlayingVoiceMsgId(null);
    setShowMicPermissionModal(false);
    return () => {
      voiceRequestRef.current?.abort();
      voiceRequestRef.current = null;
      sendingVoiceRef.current = null;
      cleanupAudioStream();
      releaseVoiceDraft();
      stopVoicePlayback();
    };
  }, [conversation.id, cleanupAudioStream, releaseVoiceDraft, stopVoicePlayback]);

  const handleMicClick = async () => {
    if (voiceRequestRef.current || mediaRecorderRef.current || voiceDraftRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast('Voice recording is not available in this browser.');
      return;
    }

    const request = new AbortController();
    voiceRequestRef.current = request;
    setIsPreparingVoice(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (request.signal.aborted) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      audioStreamRef.current = stream;
      const mimeType = selectRecordingMimeType((type) => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      mediaRecorderRef.current = recorder;
      recorder.ondataavailable = ({ data }) => {
        if (data.size) audioChunksRef.current.push(data);
      };
      recorder.onerror = () => {
        cleanupAudioStream();
        setIsRecordingVoice(false);
        setIsRecordingPaused(false);
        setIsStoppingVoice(false);
        showToast('Voice recording failed. Try recording again.');
      };
      recorder.onstop = recorder.onerror;
      recorder.start();
      recordingTimeRef.current = { startedAt: performance.now(), elapsedMs: 0 };
      setRecordSeconds(0);
      setWaveLevels((previous) => previous.map(() => 4));
      setIsRecordingPaused(false);
      setIsRecordingVoice(true);

      // A waveform is optional. Recording uses the microphone stream directly.
      if (typeof AudioContext !== 'undefined') {
        try {
          const context = new AudioContext();
          audioContextRef.current = context;
          const analyser = context.createAnalyser();
          analyser.fftSize = 64;
          context.createMediaStreamSource(stream).connect(analyser);
          analyserRef.current = analyser;
        } catch {
          analyserRef.current = null;
        }
      }
    } catch (error) {
      if (request.signal.aborted) return;
      cleanupAudioStream();
      if (error instanceof DOMException && error.name === 'NotAllowedError') {
        setShowMicPermissionModal(true);
      } else {
        showToast('Could not start recording. Check that a microphone is connected.');
      }
    } finally {
      if (voiceRequestRef.current === request) {
        voiceRequestRef.current = null;
        setIsPreparingVoice(false);
      }
    }
  };

  const handleVoiceDiscard = () => {
    if (sendingVoiceRef.current) return;
    cleanupAudioStream();
    releaseVoiceDraft();
    setVoiceDraft(null);
    setIsRecordingVoice(false);
    setIsRecordingPaused(false);
    setIsStoppingVoice(false);
    setRecordSeconds(0);
    showToast('Voice message discarded');
  };

  const handleVoicePauseToggle = () => {
    const recorder = mediaRecorderRef.current;
    if (recorder?.state === 'recording') {
      recorder.pause();
      const timing = recordingTimeRef.current;
      timing.elapsedMs += performance.now() - timing.startedAt;
      timing.startedAt = 0;
      setRecordSeconds(getRecordingSeconds());
      setIsRecordingPaused(true);
    } else if (recorder?.state === 'paused') {
      recorder.resume();
      recordingTimeRef.current.startedAt = performance.now();
      setIsRecordingPaused(false);
    }
  };

  const handleVoiceStop = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === 'inactive') return;
    const duration = formatTimer(getRecordingSeconds());
    setIsStoppingVoice(true);
    recorder.onstop = () => {
      try {
        const file = createVoiceFile(audioChunksRef.current, recorder.mimeType);
        const draft: VoiceDraft = {
          file,
          duration,
          clientMessageId: crypto.randomUUID(),
          previewUrl: URL.createObjectURL(file),
        };
        voiceDraftRef.current = draft;
        setVoiceDraft(draft);
      } catch (error) {
        showToast(error instanceof Error ? error.message : 'Could not prepare the recording.');
      } finally {
        cleanupAudioStream();
        setIsRecordingVoice(false);
        setIsRecordingPaused(false);
        setIsStoppingVoice(false);
      }
    };
    recorder.stop();
  };

  const handleVoiceSend = async () => {
    const draft = voiceDraftRef.current;
    if (!draft || sendingVoiceRef.current) return;
    sendingVoiceRef.current = draft;
    setIsSendingVoice(true);
    try {
      await onSendVoice(draft, replyingTo || undefined);
      if (voiceDraftRef.current === draft) {
        releaseVoiceDraft();
        setVoiceDraft(null);
        setReplyingTo(null);
      }
    } catch (error) {
      if (voiceDraftRef.current !== draft) return;
      const message = isAxiosError(error) ? error.response?.data?.message : '';
      showToast(typeof message === 'string' && /unsupported document type|invalid file type/i.test(message)
        ? 'The chat server does not currently accept voice recordings.'
        : 'Could not send the recording. You can try again.');
    } finally {
      if (sendingVoiceRef.current === draft) {
        sendingVoiceRef.current = null;
        setIsSendingVoice(false);
      }
    }
  };

  const handlePlayVoice = async (msgId: string, attachmentUrl?: string) => {
    const url = getRemoteVoiceUrl(attachmentUrl);
    if (!url) {
      showToast('This voice message has no playable recording.');
      return;
    }
    const current = audioPlayerRef.current;
    if (current?.id === msgId && playingVoiceMsgId === msgId) {
      current.element.pause();
      setPlayingVoiceMsgId(null);
      return;
    }
    if (!current && playingVoiceMsgId === msgId && voicePlaybackRequest.current) {
      stopVoicePlayback();
      setPlayingVoiceMsgId(null);
      return;
    }
    if (current?.id !== msgId) stopVoicePlayback();
    let player = current?.id === msgId ? current : null;
    setPlayingVoiceMsgId(msgId);
    if (!player && isProtectedVoiceUrl(url)) {
      const request = new AbortController();
      voicePlaybackRequest.current = request;
      try {
        const blob = await fetchChatVoice(url, request.signal);
        if (request.signal.aborted) return;
        const objectUrl = URL.createObjectURL(blob);
        player = { id: msgId, element: new Audio(objectUrl), objectUrl };
      } catch {
        if (!request.signal.aborted) {
          setPlayingVoiceMsgId(null);
          showToast('Unable to load this voice message.');
        }
        return;
      } finally {
        if (voicePlaybackRequest.current === request) voicePlaybackRequest.current = null;
      }
    }
    player ??= { id: msgId, element: new Audio(url) };
    audioPlayerRef.current = player;
    const audio = player.element;
    const finish = (failed = false) => {
      if (audioPlayerRef.current?.element !== audio) return;
      stopVoicePlayback();
      setPlayingVoiceMsgId(null);
      if (failed) showToast('Unable to play this voice message.');
    };
    audio.onended = () => finish();
    audio.onerror = () => finish(true);
    void audio.play().catch(() => finish(true));
  };

  const filteredForwardChats = allConversations.filter((c) =>
    c.name.toLowerCase().includes(forwardSearch.toLowerCase().trim())
  );

  return (
    <div className="flex-1 h-full flex flex-col bg-[#EFEAE2] relative overflow-hidden select-none font-['Segoe_UI',Helvetica,Arial,sans-serif]">
      
      {/* 1. Conversation Header (WhatsApp Web Light Theme Header) */}
      <header className="h-16 px-4 bg-white border-b border-[#E2E8F0] flex items-center justify-between z-10 select-none shrink-0">
        
        {/* Left: Avatar + Title + Back */}
        <div className="flex items-center space-x-3 min-w-0">
          <button
            onClick={onBackMobile}
            className="p-1.5 -ml-1 text-[#475569] hover:text-[#0F172A] rounded-full hover:bg-[#E2E8F0] transition cursor-pointer"
            aria-label="Back"
            title="Back to Chats"
          >
            <ArrowLeft className="w-5 h-5 stroke-[2.2]" />
          </button>

          <div
            onClick={onOpenInfo}
            className="flex items-center space-x-3 cursor-pointer group min-w-0"
          >
            {/* Avatar */}
            <div className="relative shrink-0">
              {conversation.avatarIconType === 'image' && conversation.avatar ? (
                <img
                  src={conversation.avatar}
                  alt={conversation.name}
                  className="w-10 h-10 rounded-full object-cover group-hover:opacity-90 transition"
                />
              ) : conversation.isCommunity ? (
                <div
                  style={{ backgroundColor: conversation.avatarBg || '#059669' }}
                  className="w-10 h-10 rounded-2xl flex items-center justify-center text-white shadow-xs group-hover:opacity-90 transition"
                >
                  <Users className="w-5 h-5 text-white" />
                </div>
              ) : conversation.avatarIconType === 'purple_group' ? (
                <div
                  style={{ backgroundColor: conversation.avatarBg || '#f3e8ff' }}
                  className="w-10 h-10 rounded-full flex items-center justify-center text-[#9333ea] group-hover:opacity-90 transition"
                >
                  <Users className="w-5 h-5" />
                </div>
              ) : (
                <div
                  style={{ backgroundColor: conversation.avatarBg || '#ffe4cc' }}
                  className="w-10 h-10 rounded-full flex items-center justify-center text-[#733d1b] font-bold text-sm group-hover:opacity-90 transition"
                >
                  {conversation.name.charAt(0).toUpperCase()}
                </div>
              )}

              {/* WhatsApp Authentic Disappearing Messages Clock Badge on Header Avatar */}
              {conversation.disappearingTimer && conversation.disappearingTimer !== 'off' && (
                <span
                  className="absolute -bottom-0.5 -right-0.5 w-[18px] h-[18px] rounded-full bg-white border border-[#CBD5E1] shadow-2xs flex items-center justify-center z-10"
                  title={`Disappearing messages: ${conversation.disappearingTimer.replace('_', ' ')}`}
                >
                  <svg viewBox="0 0 16 16" fill="currentColor" className="w-3 h-3 text-[#00A884]">
                    <path d="M8 0a8 8 0 1 0 8 8A8.01 8.01 0 0 0 8 0zm0 14.5A6.5 6.5 0 1 1 14.5 8 6.51 6.51 0 0 1 8 14.5zm.75-10.25h-1.5v4.5l3.5 2.1.75-1.23-2.75-1.62z" />
                  </svg>
                </span>
              )}
            </div>

            {/* Name & Subtitle */}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-[16px] font-medium text-[#0F172A] truncate">
                  {conversation.name}
                </h2>
                {conversation.isCommunity && (
                  <span className="text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-800 shrink-0 leading-tight">
                    Community
                  </span>
                )}
                {/* Disappearing messages badge */}
                {conversation.disappearingTimer && conversation.disappearingTimer !== 'off' && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenDisappearingModal?.();
                    }}
                    title={`Disappearing messages: ${conversation.disappearingTimer.replace('_', ' ')} (Click to change)`}
                    className="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded-full bg-emerald-50 text-[#00A884] text-[11px] font-semibold border border-emerald-200 hover:bg-emerald-100 transition cursor-pointer shrink-0"
                  >
                    <Clock className="w-3 h-3 stroke-[2.2]" />
                    <span>
                      {conversation.disappearingTimer === '24_hours'
                        ? '24h'
                        : conversation.disappearingTimer === '7_days'
                        ? '7d'
                        : '90d'}
                    </span>
                  </button>
                )}
              </div>
              <p className="text-xs text-[#64748B] truncate">
                {conversation.isCommunity
                  ? `Community • ${conversation.membersCount || conversation.members?.length || 1} members`
                  : conversation.isGroup
                  ? `${conversation.membersCount || conversation.members?.length || 12} members`
                  : conversation.isOnline
                  ? 'online'
                  : 'last seen recently'}
              </p>
            </div>
          </div>
        </div>

        {/* Right Header Actions: Call buttons & 3-Dots dropdown */}
        <div className="flex items-center space-x-1 sm:space-x-1.5 text-[#54656F] shrink-0 relative" ref={menuRef}>
          {/* <button
            onClick={onAudioCall}
            aria-label="Audio call"
            title="Audio call"
            className="p-2 rounded-full hover:bg-slate-100 text-[#54656F] hover:text-[#0F172A] transition cursor-pointer"
          >
            <Phone className="w-5 h-5 stroke-[1.8]" />
          </button>

          <button
            onClick={onVideoCall}
            aria-label="Video call"
            title="Video call"
            className="p-2 rounded-full hover:bg-slate-100 text-[#54656F] hover:text-[#0F172A] transition cursor-pointer"
          >
            <Video className="w-5 h-5 stroke-[1.8]" />
          </button> */}

          <div className="relative">
            <button
              onClick={() => setShowMenu((prev) => !prev)}
              aria-label="Chat options menu"
              title="More options"
              className="p-2 rounded-full hover:bg-slate-100 text-[#54656F] hover:text-[#0F172A] transition cursor-pointer"
            >
              <MoreVertical className="w-5 h-5 stroke-[1.8]" />
            </button>

            {/* Dropdown Menu */}
            {showMenu && (
              <div className="absolute right-0 top-11 w-56 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-50 animate-fadeIn text-[#0F172A] text-sm font-normal">
                <button
                  type="button"
                  onClick={() => {
                    setShowMenu(false);
                    onOpenInfo();
                  }}
                  className="w-full px-4 py-2 text-left hover:bg-slate-50 flex items-center space-x-2.5 transition cursor-pointer"
                >
                  <Users className="w-4 h-4 text-slate-500" />
                  <span>{conversation.isGroup ? 'Group info' : 'Contact info'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowMenu(false);
                    onOpenDisappearingModal?.();
                  }}
                  className="w-full px-4 py-2 text-left hover:bg-slate-50 flex items-center justify-between transition cursor-pointer"
                >
                  <div className="flex items-center space-x-2.5 min-w-0">
                    <Clock className="w-4 h-4 text-[#00A884]" />
                    <span className="truncate">Disappearing messages</span>
                  </div>
                  <span className="text-[11px] font-semibold text-[#00A884] bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-100 ml-2 shrink-0">
                    {conversation.disappearingTimer && conversation.disappearingTimer !== 'off'
                      ? conversation.disappearingTimer === '24_hours'
                        ? '24h'
                        : conversation.disappearingTimer === '7_days'
                        ? '7d'
                        : '90d'
                      : 'Off'}
                  </span>
                </button>

                <div className="h-px bg-slate-100 my-1" />

                {onClearMessages && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowMenu(false);
                      if (window.confirm('Are you sure you want to clear messages in this chat?')) {
                        onClearMessages();
                      }
                    }}
                    className="w-full px-4 py-2 text-left hover:bg-slate-50 flex items-center space-x-2.5 text-slate-700 transition cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4 text-slate-400" />
                    <span>Clear messages</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setShowMenu(false);
                    onBackMobile();
                  }}
                  className="w-full px-4 py-2 text-left hover:bg-slate-50 flex items-center space-x-2.5 text-slate-700 transition cursor-pointer"
                >
                  <X className="w-4 h-4 text-slate-400" />
                  <span>Close chat</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* 2. Chat Messages Area (Authentic WhatsApp Light Doodle Wallpaper) */}
      <div className="flex-1 overflow-y-auto chat-custom-scroll p-4 md:p-6 chat-wallpaper-bg flex flex-col justify-between">
        <div className="relative z-1 space-y-3 max-w-4xl w-full mx-auto">
          
          {/* Centered Date Badge (Matching WhatsApp exact pill) */}
          <div className="flex justify-center my-2">
            <span className="bg-white/95 border border-[#E2E8F0]/80 text-[#54656F] text-[12px] font-medium px-3.5 py-1 rounded-lg tracking-wide shadow-2xs">
              Today
            </span>
          </div>

          {/* Yellow End-to-End Encryption Notice Badge */}
          <div className="flex justify-center my-3">
            <div className="bg-[#FFEECD] border border-[#F5E3B5] rounded-xl py-2 px-4 text-[#54656F] text-xs text-center max-w-md shadow-2xs flex items-center justify-center space-x-1.5 leading-relaxed">
              <Lock className="w-3.5 h-3.5 text-[#54656F] shrink-0" />
              <span>
                Messages and calls are end-to-end encrypted. Only people in this chat can read, listen to, or share them. <span className="font-semibold text-[#111B21] cursor-pointer hover:underline">Learn more</span>
              </span>
            </div>
          </div>

          {/* Message Bubbles */}
          {conversation.messages
            .filter((msg) => !msg.expiresAt || msg.expiresAt > Date.now())
            .map((msg, index, arr) => {
              if (msg.isSystemNotice) {
                return (
                  <div key={msg.id} className="flex justify-center my-2.5">
                    <div
                      onClick={onOpenDisappearingModal}
                      className="bg-white/95 border border-[#E2E8F0] shadow-2xs rounded-xl px-4 py-2 text-xs text-[#54656F] flex items-center space-x-2 max-w-md text-center cursor-pointer hover:bg-white hover:border-emerald-300 transition group"
                      title="Click to configure disappearing messages"
                    >
                      <Clock className="w-4 h-4 text-[#00A884] shrink-0 group-hover:scale-110 transition" />
                      <span className="leading-relaxed">
                        {msg.text}{' '}
                        <span className="text-[#00A884] font-semibold underline underline-offset-2 ml-1">
                          Tap to change
                        </span>
                      </span>
                    </div>
                  </div>
                );
              }

              const isOutgoing = msg.isOutgoing;
              const prevMsg = arr[index - 1];
              const isFirstFromSender = !prevMsg || prevMsg.senderId !== msg.senderId;
              const hasDisappearing = Boolean(
                msg.expiresAt ||
                (conversation.disappearingTimer && conversation.disappearingTimer !== 'off')
              );
              const isDeleted = msg.text === 'This message was deleted';
              const timeLeft = getEditTimeLeft(msg);
              const canEdit = isOutgoing && !isDeleted && Boolean(msg.text?.trim()) && timeLeft > 0;

              return (
                <div
                  key={msg.id}
                  id={`msg-${msg.id}`}
                  onClick={() => {
                    if (isSelectionMode) {
                      handleToggleSelectMessage(msg.id);
                    }
                  }}
                  className={`flex w-full items-center ${
                    isOutgoing ? 'justify-end' : 'justify-start'
                  } group/bubble ${isSelectionMode ? 'cursor-pointer' : ''} ${
                    selectedMessageIds.has(msg.id)
                      ? 'bg-[#00a8840d] -mx-2 px-2 py-1 rounded-xl transition-colors'
                      : ''
                  }`}
                >
                  {/* WhatsApp Selection Checkbox (Matching Image 1) */}
                  {isSelectionMode && (
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleSelectMessage(msg.id);
                      }}
                      className="mr-3 shrink-0 cursor-pointer select-none"
                    >
                      {selectedMessageIds.has(msg.id) ? (
                        <div className="w-5 h-5 rounded-md bg-[#00A884] flex items-center justify-center text-white shadow-2xs">
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </div>
                      ) : (
                        <div className="w-5 h-5 rounded-md border-2 border-[#8696A0] hover:border-[#00A884] transition bg-white/70" />
                      )}
                    </div>
                  )}

                  {/* Quick Action Hover Bar for Outgoing Messages (Appears on Left of bubble) */}
                  {isOutgoing && (
                    <div className="opacity-0 group-hover/bubble:opacity-100 transition-opacity flex items-center space-x-1 mr-1.5">
                      <button
                        type="button"
                        onClick={() => setReactionTargetMsgId((prev) => (prev === msg.id ? null : msg.id))}
                        title="React"
                        className="p-1 rounded-full text-[#8696A0] hover:text-[#111B21] hover:bg-black/5 transition cursor-pointer"
                      >
                        <Smile className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setForwardingMessage(msg)}
                        title="Forward"
                        className="p-1 rounded-full text-[#8696A0] hover:text-[#111B21] hover:bg-black/5 transition cursor-pointer"
                      >
                        <CornerUpRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {/* Incoming Message Container */}
                  {!isOutgoing && (
                    <div className="flex items-start space-x-2 max-w-[85%] sm:max-w-[70%]">
                      {isFirstFromSender ? (
                        <div className="w-8 h-8 rounded-full overflow-hidden shrink-0 mt-0.5 shadow-2xs border border-white">
                          {msg.senderAvatar ? (
                            <img
                              src={msg.senderAvatar}
                              alt={msg.senderName}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div
                              style={{ backgroundColor: (msg.senderColor || '#4F46E5') + '20', color: msg.senderColor || '#4F46E5' }}
                              className="w-full h-full flex items-center justify-center font-bold text-xs"
                            >
                              {msg.senderName.charAt(0)}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="w-8 shrink-0" />
                      )}

                      {/* Incoming Bubble (White) */}
                      <div
                        onContextMenu={(e) => {
                          e.preventDefault();
                          handleToggleMenu(e, msg.id);
                        }}
                        className="group/msg relative bg-white rounded-2xl rounded-tl-sm px-3.5 py-2 border border-[#E2E8F0] shadow-2xs text-[#0F172A] min-w-[130px]"
                      >
                        
                        {/* WhatsApp Floating Reaction Bar (shown when React is clicked) */}
                        {reactionTargetMsgId === msg.id && (
                          <>
                            <div
                              className="fixed inset-0 z-30"
                              onClick={() => setReactionTargetMsgId(null)}
                            />
                            <div className="absolute -top-11 left-2 z-40 bg-white rounded-full px-2.5 py-1 shadow-lg border border-[#E9EDEF] flex items-center space-x-1.5 animate-fadeIn select-none">
                              {REACTION_EMOJIS.map((emoji) => (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => {
                                    onReactMessage?.(msg.id, emoji);
                                    setReactionTargetMsgId(null);
                                  }}
                                  className="text-lg p-1 hover:scale-125 transition-transform duration-150 cursor-pointer rounded-full hover:bg-slate-100"
                                >
                                  {emoji}
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={(e) => openReactionPicker(e, msg.id)}
                                title="More reactions"
                                aria-label="More reactions"
                                className="p-1 hover:bg-slate-100 text-[#54656F] rounded-full transition cursor-pointer"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                            </div>
                          </>
                        )}

                        {/* WhatsApp Bubble Dropdown Chevron */}
                        <div className={`absolute top-1.5 right-1.5 ${activeMenuMsgId === msg.id ? 'opacity-100' : 'opacity-0 group-hover/msg:opacity-100'} transition-opacity z-20`}>
                          <button
                            type="button"
                            onClick={(e) => handleToggleMenu(e, msg.id)}
                            title="Message options"
                            className="p-1 rounded-full bg-white/95 hover:bg-slate-100 text-[#54656F] shadow-xs transition cursor-pointer"
                          >
                            <ChevronDown className="w-3.5 h-3.5" />
                          </button>

                          {activeMenuMsgId === msg.id && (
                            <>
                              <div
                                className="fixed inset-0 z-30"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveMenuMsgId(null);
                                }}
                              />
                              {/* Complete WhatsApp Context Menu Matching Image 1 */}
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className={`absolute ${
                                  menuPlacement === 'top'
                                    ? 'bottom-full mb-1 left-0 origin-bottom-left'
                                    : 'top-6 left-0 origin-top-left'
                                } w-48 bg-white rounded-2xl shadow-2xl border border-[#E9EDEF] py-1.5 z-40 animate-fadeIn text-[#111B21] text-[13px] font-normal max-h-[min(380px,80vh)] overflow-y-auto`}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveMenuMsgId(null);
                                    setInfoMessage(msg);
                                  }}
                                  className="w-full px-4 py-2 hover:bg-[#F5F6F6] flex items-center space-x-3 transition cursor-pointer text-left"
                                >
                                  <Info className="w-4 h-4 text-[#54656F]" />
                                  <span>Message info</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleStartReply(msg)}
                                  className="w-full px-4 py-2 hover:bg-[#F5F6F6] flex items-center space-x-3 transition cursor-pointer text-left"
                                >
                                  <Reply className="w-4 h-4 text-[#54656F]" />
                                  <span>Reply</span>
                                </button>
                                {(msg.text || msg.imageCaption) && !isDeleted && (
                                  <button
                                    type="button"
                                    onClick={() => handleCopyText(msg.text || msg.imageCaption)}
                                    className="w-full px-4 py-2 hover:bg-[#F5F6F6] flex items-center space-x-3 transition cursor-pointer text-left"
                                  >
                                    <Copy className="w-4 h-4 text-[#54656F]" />
                                    <span>Copy</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveMenuMsgId(null);
                                    setReactionTargetMsgId(msg.id);
                                  }}
                                  className="w-full px-4 py-2 hover:bg-[#F5F6F6] flex items-center space-x-3 transition cursor-pointer text-left"
                                >
                                  <Smile className="w-4 h-4 text-[#54656F]" />
                                  <span>React</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveMenuMsgId(null);
                                    setForwardingMessage(msg);
                                  }}
                                  className="w-full px-4 py-2 hover:bg-[#F5F6F6] flex items-center space-x-3 transition cursor-pointer text-left"
                                >
                                  <CornerUpRight className="w-4 h-4 text-[#54656F]" />
                                  <span>Forward</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveMenuMsgId(null);
                                    onPinMessage?.(msg.id);
                                    showToast(msg.isPinned ? 'Message unpinned' : 'Message pinned');
                                  }}
                                  className="w-full px-4 py-2 hover:bg-[#F5F6F6] flex items-center space-x-3 transition cursor-pointer text-left"
                                >
                                  <Pin className="w-4 h-4 text-[#54656F]" />
                                  <span>{msg.isPinned ? 'Unpin' : 'Pin'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveMenuMsgId(null);
                                    onStarMessage?.(msg.id);
                                    showToast(msg.isStarred ? 'Message unstarred' : 'Message starred');
                                  }}
                                  className="w-full px-4 py-2 hover:bg-[#F5F6F6] flex items-center space-x-3 transition cursor-pointer text-left"
                                >
                                  <Star className={`w-4 h-4 ${msg.isStarred ? 'text-amber-500 fill-amber-500' : 'text-[#54656F]'}`} />
                                  <span>{msg.isStarred ? 'Unstar' : 'Star'}</span>
                                </button>
                                {msg.image && (
                                  <button
                                    type="button"
                                    onClick={() => handleDownload(msg.image, `photo-${msg.id}.jpg`)}
                                    className="w-full px-4 py-2 hover:bg-[#F5F6F6] flex items-center space-x-3 transition cursor-pointer text-left"
                                  >
                                    <Download className="w-4 h-4 text-[#54656F]" />
                                    <span>Download photo</span>
                                  </button>
                                )}
                                {msg.attachmentUrl && !msg.image && (
                                  <button
                                    type="button"
                                    onClick={() => handleDownload(msg.attachmentUrl, msg.attachmentName || 'document')}
                                    className="w-full px-4 py-2 hover:bg-[#F5F6F6] flex items-center space-x-3 transition cursor-pointer text-left"
                                  >
                                    <Download className="w-4 h-4 text-[#54656F]" />
                                    <span>Download document</span>
                                  </button>
                                )}
                                {!isDeleted && (
                                  <button
                                    type="button"
                                    onClick={() => handleStartDeleteSelection(msg.id)}
                                    className="w-full px-4 py-2 hover:bg-[#F5F6F6] flex items-center space-x-3 text-red-600 transition cursor-pointer text-left"
                                  >
                                    <Trash2 className="w-4 h-4 text-red-500" />
                                    <span>Delete</span>
                                  </button>
                                )}
                              </div>
                            </>
                          )}
                        </div>

                        {/* Forwarded Header Indicator */}
                        {msg.isForwarded && (
                          <div className="flex items-center space-x-1 text-[11px] italic text-[#667781] mb-1">
                            <CornerUpRight className="w-3 h-3 text-[#667781]" />
                            <span>Forwarded</span>
                          </div>
                        )}

                        {isFirstFromSender && (
                          <p
                            style={{ color: msg.senderColor || '#4F46E5' }}
                            className="text-xs font-semibold mb-0.5 tracking-tight pr-6"
                          >
                            {msg.senderName}
                          </p>
                        )}

                        {/* Quoted Reply Box inside incoming bubble (Matching Image 1) */}
                        {msg.replyTo && (
                          <div
                            onClick={(e) => {
                              e.stopPropagation();
                              handleScrollToOriginal(msg.replyTo?.id);
                            }}
                            title="Click to view original message"
                            className="mb-1.5 p-2 rounded-lg cursor-pointer transition flex items-center justify-between gap-2 border-l-4 bg-[#F1F5F9] hover:bg-[#E2E8F0] border-[#00A884] text-left"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-[11px] font-bold text-[#00A884] truncate">
                                {msg.replyTo.senderName}
                              </p>
                              <p className="text-xs text-[#54656F] truncate">
                                {msg.replyTo.text || (msg.replyTo.image ? '📷 Photo' : 'Attachment')}
                              </p>
                            </div>
                            {msg.replyTo.image && (
                              <img
                                src={msg.replyTo.image}
                                alt="Quoted attachment"
                                className="w-8 h-8 rounded object-cover shrink-0 border border-black/10"
                              />
                            )}
                          </div>
                        )}

                        {/* Text / Caption */}
                        {msg.text && !msg.text.startsWith('🎤 Voice message') && (
                          <p
                            className={`text-sm leading-relaxed whitespace-pre-wrap ${
                              isDeleted
                                ? 'italic text-[#64748B] flex items-center space-x-1.5'
                                : 'text-[#0F172A]'
                            }`}
                          >
                            {isDeleted && (
                              <Ban className="w-3.5 h-3.5 mr-1 inline opacity-70" />
                            )}
                            <span>{msg.text}</span>
                          </p>
                        )}

                        {/* Attached Voice Note / Audio Player (Matching WhatsApp Web) */}
                        {!isDeleted && isVoiceMessage(msg) ? (
                          <div className="flex items-center space-x-3 py-2 px-2.5 min-w-[240px] my-1 bg-[#F1F5F9] rounded-2xl border border-[#CBD5E1] shadow-2xs">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handlePlayVoice(msg.id, msg.attachmentUrl);
                              }}
                              className="w-10 h-10 rounded-full bg-[#00A884] hover:bg-[#008f6f] text-white flex items-center justify-center shrink-0 shadow-xs transition cursor-pointer active:scale-95"
                              title={playingVoiceMsgId === msg.id ? 'Pause voice message' : 'Play voice message'}
                            >
                              {playingVoiceMsgId === msg.id ? (
                                <Pause className="w-5 h-5 fill-white text-white" />
                              ) : (
                                <Play className="w-5 h-5 fill-white text-white ml-0.5" />
                              )}
                            </button>
                            <div className="flex-1 min-w-0 pr-1">
                              <div className="flex items-center space-x-1 h-6 overflow-hidden">
                                {[8, 14, 6, 18, 12, 22, 10, 16, 20, 8, 14, 18, 10, 16, 12, 20, 6, 14, 18, 10].map((h, i) => (
                                  <span
                                    key={i}
                                    style={{ height: `${h}px` }}
                                    className={`w-1 rounded-full transition-all duration-150 ${
                                      playingVoiceMsgId === msg.id ? 'bg-[#00A884] animate-pulse' : 'bg-[#8696A0]'
                                    }`}
                                  />
                                ))}
                              </div>
                              <div className="flex justify-between items-center text-[11px] text-[#54656F] mt-0.5 font-medium">
                                <span>{msg.attachmentUrl ? msg.text?.match(/\((\d+:\d{2})\)$/)?.[1] : 'Audio unavailable'}</span>
                                <div className="flex items-center space-x-1 text-[#00A884]">
                                  <Mic className="w-3.5 h-3.5" />
                                  <span className="text-[10px] uppercase font-bold tracking-wider">Voice</span>
                                </div>
                              </div>
                            </div>
                          </div>
                        ) : msg.attachmentUrl ? (
                          /* Attached Document */
                          <div className="relative group/doc my-1.5">
                            <a
                              href={msg.attachmentUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center space-x-3 p-2.5 bg-[#F1F5F9] hover:bg-[#E2E8F0] rounded-xl transition border border-[#CBD5E1] text-decoration-none"
                            >
                              <div className="w-10 h-10 rounded-lg bg-[#53BDEB]/20 text-[#0284c7] flex items-center justify-center shrink-0">
                                <FileText className="w-5 h-5" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-[#0F172A] truncate">
                                  {msg.attachmentName || 'Document attachment'}
                                </p>
                                <span className="text-[10px] text-[#64748B]">Click to view</span>
                              </div>
                            </a>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDownload(msg.attachmentUrl, msg.attachmentName || 'document');
                              }}
                              title="Download document"
                              className="absolute top-2.5 right-2.5 p-1.5 rounded-lg bg-white/90 hover:bg-white text-[#54656F] shadow-xs transition cursor-pointer"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                          </div>
                        ) : null}

                        {/* Attached Image with direct download button */}
                        {msg.image && (
                          <div className="relative group/img rounded-xl overflow-hidden shadow-2xs mt-1 mb-1 border border-[#E2E8F0]">
                            <img
                              src={msg.image}
                              alt={msg.imageCaption || 'Attached Image'}
                              onClick={() => setLightboxImage(msg.image || null)}
                              className="w-full max-w-md h-auto object-cover rounded-xl cursor-pointer hover:opacity-95 transition"
                            />
                            {/* Quick Download Overlay Button */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDownload(msg.image, `photo-${msg.id}.jpg`);
                              }}
                              title="Download photo"
                              className="absolute top-2 right-2 p-1.5 rounded-full bg-black/60 hover:bg-black/80 text-white shadow-md opacity-0 group-hover/img:opacity-100 transition-all cursor-pointer"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                          </div>
                        )}

                        {/* Reactions Badge on Bubble */}
                        {msg.reactions && msg.reactions.length > 0 && (
                          <div className="flex items-center space-x-1 -mb-1 mt-1">
                            <div
                              onClick={(e) => {
                                e.stopPropagation();
                                if (msg.reactions?.[0]) {
                                  onReactMessage?.(msg.id, msg.reactions[0].emoji);
                                }
                              }}
                              className="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded-full bg-white border border-[#E9EDEF] shadow-2xs text-[11px] text-[#54656F] cursor-pointer hover:bg-slate-50 transition"
                              title="Reactions"
                            >
                              {msg.reactions.map((r) => (
                                <span key={r.emoji} className="flex items-center space-x-0.5">
                                  <span>{r.emoji}</span>
                                  {r.count > 1 && <span className="text-[10px] font-semibold text-[#54656F]">{r.count}</span>}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Timestamp & Edited & Star Indicator */}
                        <div className="flex justify-end items-center space-x-1 mt-1 text-[11px] text-[#667781]">
                          {msg.isEdited && (
                            <span className="text-[11px] text-[#667781] font-normal mr-1">Edited</span>
                          )}
                          <span>{msg.time}</span>
                          {msg.isStarred && (
                            <Star className="w-3 h-3 text-[#667781] fill-[#667781] inline ml-0.5" />
                          )}
                          {hasDisappearing && (
                            <span title="Disappearing message" role="img" aria-label="Disappearing message">
                              <Clock className="w-2.5 h-2.5 text-[#54656F]/80 inline ml-0.5" aria-hidden="true" />
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Quick Action Hover Bar for Incoming Messages (Appears on Right of bubble) */}
                  {!isOutgoing && (
                    <div className="opacity-0 group-hover/bubble:opacity-100 transition-opacity flex items-center space-x-1 ml-1.5">
                      <button
                        type="button"
                        onClick={() => setReactionTargetMsgId((prev) => (prev === msg.id ? null : msg.id))}
                        title="React"
                        className="p-1 rounded-full text-[#8696A0] hover:text-[#111B21] hover:bg-black/5 transition cursor-pointer"
                      >
                        <Smile className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setForwardingMessage(msg)}
                        title="Forward"
                        className="p-1 rounded-full text-[#8696A0] hover:text-[#111B21] hover:bg-black/5 transition cursor-pointer"
                      >
                        <CornerUpRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {/* Outgoing Message Container (WhatsApp Soft Mint Green Bubble #D9FDD3) */}
                  {isOutgoing && (
                    <div
                      onContextMenu={(e) => {
                        e.preventDefault();
                        handleToggleMenu(e, msg.id);
                      }}
                      className="group/msg relative max-w-[85%] sm:max-w-[72%] bg-[#D9FDD3] rounded-2xl rounded-tr-sm px-3.5 py-2 border border-[#C7E9C0] shadow-2xs text-[#111B21] min-w-[130px]"
                    >
                      
                      {/* WhatsApp Floating Reaction Bar (shown when React is clicked) */}
                      {reactionTargetMsgId === msg.id && (
                        <>
                          <div
                            className="fixed inset-0 z-30"
                            onClick={() => setReactionTargetMsgId(null)}
                          />
                          <div className="absolute -top-11 right-2 z-40 bg-white rounded-full px-2.5 py-1 shadow-lg border border-[#E9EDEF] flex items-center space-x-1.5 animate-fadeIn select-none">
                            {REACTION_EMOJIS.map((emoji) => (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() => {
                                  onReactMessage?.(msg.id, emoji);
                                  setReactionTargetMsgId(null);
                                }}
                                className="text-lg p-1 hover:scale-125 transition-transform duration-150 cursor-pointer rounded-full hover:bg-slate-100"
                              >
                                {emoji}
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={(e) => openReactionPicker(e, msg.id)}
                              title="More reactions"
                              aria-label="More reactions"
                              className="p-1 hover:bg-slate-100 text-[#54656F] rounded-full transition cursor-pointer"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        </>
                      )}

                      {/* WhatsApp Bubble Dropdown Chevron */}
                      <div className={`absolute top-1.5 right-1.5 ${activeMenuMsgId === msg.id ? 'opacity-100' : 'opacity-0 group-hover/msg:opacity-100'} transition-opacity z-20`}>
                        <button
                          type="button"
                          onClick={(e) => handleToggleMenu(e, msg.id)}
                          title="Message options"
                          className="p-1 rounded-full bg-[#D9FDD3]/95 hover:bg-[#c9f5c2] text-[#54656F] shadow-xs transition cursor-pointer"
                        >
                          <ChevronDown className="w-3.5 h-3.5" />
                        </button>

                        {activeMenuMsgId === msg.id && (
                          <>
                            <div
                              className="fixed inset-0 z-30"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveMenuMsgId(null);
                              }}
                            />
                            {/* Complete WhatsApp Context Menu Matching Image 1 */}
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className={`absolute ${
                                menuPlacement === 'top'
                                  ? 'bottom-full mb-1 right-0 origin-bottom-right'
                                  : 'top-6 right-0 origin-top-right'
                              } w-48 bg-white rounded-2xl shadow-2xl border border-[#E9EDEF] py-1.5 z-40 animate-fadeIn text-[#111B21] text-[13px] font-normal max-h-[min(380px,80vh)] overflow-y-auto`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveMenuMsgId(null);
                                  setInfoMessage(msg);
                                }}
                                className="w-full px-4 py-2 hover:bg-[#F5F6F6] flex items-center space-x-3 transition cursor-pointer text-left"
                              >
                                <Info className="w-4 h-4 text-[#54656F]" />
                                <span>Message info</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStartReply(msg)}
                                className="w-full px-4 py-2 hover:bg-[#F5F6F6] flex items-center space-x-3 transition cursor-pointer text-left"
                              >
                                <Reply className="w-4 h-4 text-[#54656F]" />
                                <span>Reply</span>
                              </button>
                              {(msg.text || msg.imageCaption) && !isDeleted && (
                                <button
                                  type="button"
                                  onClick={() => handleCopyText(msg.text || msg.imageCaption)}
                                  className="w-full px-4 py-2 hover:bg-[#F5F6F6] flex items-center space-x-3 transition cursor-pointer text-left"
                                >
                                  <Copy className="w-4 h-4 text-[#54656F]" />
                                  <span>Copy</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveMenuMsgId(null);
                                  setReactionTargetMsgId(msg.id);
                                }}
                                className="w-full px-4 py-2 hover:bg-[#F5F6F6] flex items-center space-x-3 transition cursor-pointer text-left"
                              >
                                <Smile className="w-4 h-4 text-[#54656F]" />
                                <span>React</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveMenuMsgId(null);
                                  setForwardingMessage(msg);
                                }}
                                className="w-full px-4 py-2 hover:bg-[#F5F6F6] flex items-center space-x-3 transition cursor-pointer text-left"
                              >
                                <CornerUpRight className="w-4 h-4 text-[#54656F]" />
                                <span>Forward</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveMenuMsgId(null);
                                  onPinMessage?.(msg.id);
                                  showToast(msg.isPinned ? 'Message unpinned' : 'Message pinned');
                                }}
                                className="w-full px-4 py-2 hover:bg-[#F5F6F6] flex items-center space-x-3 transition cursor-pointer text-left"
                              >
                                <Pin className="w-4 h-4 text-[#54656F]" />
                                <span>{msg.isPinned ? 'Unpin' : 'Pin'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveMenuMsgId(null);
                                  onStarMessage?.(msg.id);
                                  showToast(msg.isStarred ? 'Message unstarred' : 'Message starred');
                                }}
                                className="w-full px-4 py-2 hover:bg-[#F5F6F6] flex items-center space-x-3 transition cursor-pointer text-left"
                              >
                                <Star className={`w-4 h-4 ${msg.isStarred ? 'text-amber-500 fill-amber-500' : 'text-[#54656F]'}`} />
                                <span>{msg.isStarred ? 'Unstar' : 'Star'}</span>
                              </button>

                              {/* Edit Option (Available within 30s) */}
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => handleStartEdit(msg)}
                                  className="w-full px-4 py-2 hover:bg-[#F5F6F6] flex items-center justify-between text-[#111B21] transition cursor-pointer text-left"
                                >
                                  <div className="flex items-center space-x-3">
                                    <Pencil className="w-4 h-4 text-[#54656F]" />
                                    <span>Edit</span>
                                  </div>
                                  <span className="text-[10px] text-amber-700 font-semibold bg-amber-50 px-1.5 py-0.5 rounded-full border border-amber-200">
                                    {timeLeft}s
                                  </span>
                                </button>
                              )}

                              {msg.image && (
                                <button
                                  type="button"
                                  onClick={() => handleDownload(msg.image, `photo-${msg.id}.jpg`)}
                                  className="w-full px-4 py-2 hover:bg-[#F5F6F6] flex items-center space-x-3 transition cursor-pointer text-left"
                                >
                                  <Download className="w-4 h-4 text-[#54656F]" />
                                  <span>Download photo</span>
                                </button>
                              )}

                              {msg.attachmentUrl && !msg.image && (
                                <button
                                  type="button"
                                  onClick={() => handleDownload(msg.attachmentUrl, msg.attachmentName || 'document')}
                                  className="w-full px-4 py-2 hover:bg-[#F5F6F6] flex items-center space-x-3 transition cursor-pointer text-left"
                                >
                                  <Download className="w-4 h-4 text-[#54656F]" />
                                  <span>Download document</span>
                                </button>
                              )}

                              {/* Delete */}
                              {!isDeleted && (
                                <button
                                  type="button"
                                  onClick={() => handleStartDeleteSelection(msg.id)}
                                  className="w-full px-4 py-2 hover:bg-[#F5F6F6] flex items-center space-x-3 text-red-600 transition cursor-pointer text-left"
                                >
                                  <Trash2 className="w-4 h-4 text-red-500" />
                                  <span>Delete</span>
                                </button>
                              )}
                            </div>
                          </>
                        )}
                      </div>

                      {/* Forwarded Header Indicator */}
                      {msg.isForwarded && (
                        <div className="flex items-center space-x-1 text-[11px] italic text-[#667781] mb-1">
                          <CornerUpRight className="w-3 h-3 text-[#667781]" />
                          <span>Forwarded</span>
                        </div>
                      )}

                      {/* Quoted Reply Box inside outgoing bubble */}
                      {msg.replyTo && (
                        <div
                          onClick={(e) => {
                            e.stopPropagation();
                            handleScrollToOriginal(msg.replyTo?.id);
                          }}
                          title="Click to view original message"
                          className="mb-1.5 p-2 rounded-lg cursor-pointer transition flex items-center justify-between gap-2 border-l-4 bg-[#0000000a] hover:bg-[#00000014] border-[#00A884] text-left"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-[11px] font-bold text-[#00A884] truncate">
                              {msg.replyTo.senderName}
                            </p>
                            <p className="text-xs text-[#54656F] truncate">
                              {msg.replyTo.text || (msg.replyTo.image ? '📷 Photo' : 'Attachment')}
                            </p>
                          </div>
                          {msg.replyTo.image && (
                            <img
                              src={msg.replyTo.image}
                              alt="Quoted attachment"
                              className="w-8 h-8 rounded object-cover shrink-0 border border-black/10"
                            />
                          )}
                        </div>
                      )}

                      {/* Text / Caption */}
                      {msg.text && !msg.text.startsWith('🎤 Voice message') && (
                        <p
                          className={`text-sm leading-relaxed whitespace-pre-wrap mb-0.5 pr-5 ${
                            isDeleted
                              ? 'italic text-[#64748B] flex items-center space-x-1'
                              : 'text-[#0F172A]'
                          }`}
                        >
                          {isDeleted && (
                            <Ban className="w-3.5 h-3.5 mr-1 inline opacity-70" />
                          )}
                          <span>{msg.text}</span>
                        </p>
                      )}

                      {/* Attached Voice Note / Audio Player (Matching WhatsApp Web) */}
                      {!isDeleted && isVoiceMessage(msg) ? (
                        <div className="flex items-center space-x-3 py-2 px-2.5 min-w-[240px] my-1 bg-white/70 rounded-2xl border border-[#C7E9C0] shadow-2xs">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handlePlayVoice(msg.id, msg.attachmentUrl);
                            }}
                            className="w-10 h-10 rounded-full bg-[#00A884] hover:bg-[#008f6f] text-white flex items-center justify-center shrink-0 shadow-xs transition cursor-pointer active:scale-95"
                            title={playingVoiceMsgId === msg.id ? 'Pause voice message' : 'Play voice message'}
                          >
                            {playingVoiceMsgId === msg.id ? (
                              <Pause className="w-5 h-5 fill-white text-white" />
                            ) : (
                              <Play className="w-5 h-5 fill-white text-white ml-0.5" />
                            )}
                          </button>
                          <div className="flex-1 min-w-0 pr-1">
                            <div className="flex items-center space-x-1 h-6 overflow-hidden">
                              {[8, 14, 6, 18, 12, 22, 10, 16, 20, 8, 14, 18, 10, 16, 12, 20, 6, 14, 18, 10].map((h, i) => (
                                <span
                                  key={i}
                                  style={{ height: `${h}px` }}
                                  className={`w-1 rounded-full transition-all duration-150 ${
                                    playingVoiceMsgId === msg.id ? 'bg-[#00A884] animate-pulse' : 'bg-[#54656F]'
                                  }`}
                                />
                              ))}
                            </div>
                            <div className="flex justify-between items-center text-[11px] text-[#54656F] mt-0.5 font-medium">
                              <span>{msg.attachmentUrl ? msg.text?.match(/\((\d+:\d{2})\)$/)?.[1] : 'Audio unavailable'}</span>
                              <div className="flex items-center space-x-1 text-[#00A884]">
                                <Mic className="w-3.5 h-3.5" />
                                <span className="text-[10px] uppercase font-bold tracking-wider">Voice</span>
                              </div>
                            </div>
                          </div>
                        </div>
                      ) : msg.attachmentUrl ? (
                        /* Attached Document */
                        <div className="relative group/doc my-1">
                          <a
                            href={msg.attachmentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center space-x-3 p-2.5 bg-white/70 hover:bg-white rounded-xl transition border border-[#C7D2FE] text-decoration-none"
                          >
                            <div className="w-10 h-10 rounded-lg bg-[#4F46E5]/20 text-[#4F46E5] flex items-center justify-center shrink-0">
                              <FileText className="w-5 h-5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-[#0F172A] truncate">
                                {msg.attachmentName || 'Document attachment'}
                              </p>
                              <span className="text-[10px] text-[#64748B]">Click to view</span>
                            </div>
                          </a>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDownload(msg.attachmentUrl, msg.attachmentName || 'document');
                            }}
                            title="Download document"
                            className="absolute top-2.5 right-2.5 p-1.5 rounded-lg bg-white/90 hover:bg-white text-[#54656F] shadow-xs transition cursor-pointer"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                        </div>
                      ) : null}

                      {/* Image Card with direct download button */}
                      {msg.image && (
                        <div className="relative group/img rounded-xl overflow-hidden shadow-2xs mt-1 mb-1 border border-[#C7D2FE]">
                          <img
                            src={msg.image}
                            alt={msg.imageCaption || 'Attached Image'}
                            onClick={() => setLightboxImage(msg.image || null)}
                            className="w-full max-w-md h-auto object-cover rounded-xl cursor-pointer hover:opacity-95 transition"
                          />
                          {/* Quick Download Overlay Button */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDownload(msg.image, `photo-${msg.id}.jpg`);
                            }}
                            title="Download photo"
                            className="absolute top-2 right-2 p-1.5 rounded-full bg-black/60 hover:bg-black/80 text-white shadow-md opacity-0 group-hover/img:opacity-100 transition-all cursor-pointer"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                        </div>
                      )}

                      {/* Reactions Badge on Bubble */}
                      {msg.reactions && msg.reactions.length > 0 && (
                        <div className="flex items-center space-x-1 -mb-1 mt-1">
                          <div
                            onClick={(e) => {
                              e.stopPropagation();
                              if (msg.reactions?.[0]) {
                                onReactMessage?.(msg.id, msg.reactions[0].emoji);
                              }
                            }}
                            className="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded-full bg-white border border-[#E9EDEF] shadow-2xs text-[11px] text-[#54656F] cursor-pointer hover:bg-slate-50 transition"
                            title="Reactions"
                          >
                            {msg.reactions.map((r) => (
                              <span key={r.emoji} className="flex items-center space-x-0.5">
                                <span>{r.emoji}</span>
                                {r.count > 1 && <span className="text-[10px] font-semibold text-[#54656F]">{r.count}</span>}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Time & Checkmark Status Icon & Edited Indicator */}
                      <div className="flex justify-end items-center space-x-1 mt-0.5 text-[11px] text-[#667781]">
                        {msg.isEdited && (
                          <span className="text-[11px] text-[#667781] font-normal mr-1">Edited</span>
                        )}
                        <span>{msg.time}</span>
                        {msg.isStarred && (
                          <Star className="w-3 h-3 text-[#667781] fill-[#667781] inline ml-0.5" />
                        )}
                        {hasDisappearing && (
                          <span title="Disappearing message" role="img" aria-label="Disappearing message">
                            <Clock className="w-2.5 h-2.5 text-[#54656F]/80 inline ml-0.5" aria-hidden="true" />
                          </span>
                        )}
                        {!isDeleted && (
                          <MessageStatusIcon status={msg.status} />
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Image Preview Bar before sending */}
      {previewImage && (
        <div className="p-3 bg-[#F1F5F9] border-t border-[#CBD5E1] flex items-center justify-between z-10 animate-fadeIn text-[#0F172A]">
          <div className="flex items-center space-x-3">
            <img
              src={previewImage}
              alt="Preview"
              className="w-14 h-14 object-cover rounded-xl border border-[#CBD5E1]"
            />
            <div>
              <p className="text-xs font-semibold text-[#0F172A]">Image attached</p>
              <p className="text-[11px] text-[#64748B]">Ready to send with your message</p>
            </div>
          </div>
          <button
            onClick={() => setPreviewImage(null)}
            className="p-1.5 text-[#475569] hover:text-red-500 rounded-full hover:bg-white transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Active WhatsApp-Style Quoted Reply Preview Bar */}
      {replyingTo && (
        <div className="px-4 py-2 bg-white border-t border-b border-[#E2E8F0] flex items-center justify-between text-xs z-10 animate-fadeIn select-none shadow-xs">
          <div className="flex items-center space-x-3 min-w-0 border-l-4 border-[#00A884] pl-2.5 py-0.5">
            <div className="min-w-0">
              <div className="flex items-center space-x-1.5">
                <Reply className="w-3.5 h-3.5 text-[#00A884]" />
                <span className="font-bold text-[#00A884]">{replyingTo.senderName}</span>
              </div>
              <p className="text-[#54656F] truncate max-w-md mt-0.5">
                {replyingTo.text || (replyingTo.image ? '📷 Photo' : 'Attachment')}
              </p>
            </div>
            {replyingTo.image && (
              <img
                src={replyingTo.image}
                alt="Quoted thumbnail"
                className="w-10 h-10 rounded-md object-cover border border-[#E2E8F0] shrink-0"
              />
            )}
          </div>
          <button
            onClick={() => setReplyingTo(null)}
            title="Cancel reply"
            className="p-1.5 text-[#54656F] hover:text-[#111B21] rounded-full hover:bg-slate-100 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Active Edit Message Banner (WhatsApp 30s limit) */}
      {editingMessage && (
        <div className="px-4 py-2 bg-[#FFFBEB] border-t border-b border-[#FDE68A] flex items-center justify-between text-xs z-10 animate-fadeIn text-[#92400E] select-none">
          <div className="flex items-center space-x-3 min-w-0 border-l-4 border-[#F59E0B] pl-2.5 py-0.5">
            <div className="min-w-0">
              <div className="flex items-center space-x-1.5">
                <Pencil className="w-3.5 h-3.5 text-[#F59E0B]" />
                <span className="font-bold text-[#B45309]">Edit message</span>
                <span className="text-[10px] font-semibold text-[#D97706] bg-amber-100 px-1.5 py-0.2 rounded-full border border-amber-200">
                  {Math.max(0, Math.ceil((30000 - (now - editingMessage.timestamp)) / 1000))}s left
                </span>
              </div>
              <p className="text-[#78350F] truncate max-w-md mt-0.5 italic">
                "{editingMessage.text}"
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              setEditingMessage(null);
              setInputText('');
            }}
            title="Cancel edit"
            className="p-1.5 text-[#92400E] hover:text-[#78350F] rounded-full hover:bg-amber-100 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 3. Bottom Bar:
          Case A: Voice Recording Dock (Matching Image 3)
          Case B: Selection Action Bar (Matching Image 1)
          Case C: Normal Input Bar (with Mic button triggering Image 1 or 3)
      */}
      {voiceDraft ? (
        <footer className="h-16 px-4 sm:px-6 bg-[#F0F2F5] border-t border-[#E2E8F0] flex items-center gap-3 z-20 shrink-0">
          <button
            type="button"
            onClick={handleVoiceDiscard}
            disabled={isSendingVoice}
            title="Discard recording"
            className="p-2 text-[#54656F] hover:text-red-500 rounded-full hover:bg-black/5 transition cursor-pointer disabled:opacity-50"
          >
            <Trash2 className="w-5 h-5" />
          </button>
          <audio aria-label="Voice recording preview" controls src={voiceDraft.previewUrl} className="h-10 min-w-0 flex-1 max-w-md" />
          <span className="text-sm tabular-nums">{voiceDraft.duration}</span>
          <button
            type="button"
            onClick={handleVoiceSend}
            disabled={isSendingVoice}
            title="Send voice message"
            className="w-10 h-10 rounded-full bg-[#00A884] hover:bg-[#008f6f] text-white flex items-center justify-center shadow-sm transition cursor-pointer shrink-0 disabled:opacity-50"
          >
            {isSendingVoice ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-4.5 h-4.5 translate-x-0.5" />}
          </button>
        </footer>
      ) : isRecordingVoice ? (
        <footer className="h-16 px-4 sm:px-6 bg-[#F0F2F5] border-t border-[#E2E8F0] flex items-center justify-between z-20 shrink-0 animate-fadeIn">
          {/* Left: Discard Trash Button + Red Pulsing Dot + Timer */}
          <div className="flex items-center space-x-3 shrink-0">
            <button
              type="button"
              onClick={handleVoiceDiscard}
              title="Discard recording"
              className="p-2 text-[#54656F] hover:text-red-500 rounded-full hover:bg-black/5 transition cursor-pointer"
            >
              <Trash2 className="w-5 h-5" />
            </button>
            <div className="flex items-center space-x-2 pl-1 select-none">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
              <span className="text-sm font-medium text-[#111B21] tabular-nums">
                {formatTimer(recordSeconds)}
              </span>
            </div>
          </div>

          {/* Center: Live Soundwave Waveform */}
          <div className="flex-1 mx-3 sm:mx-6 flex items-center justify-center h-8 overflow-hidden select-none">
            <div className="flex items-center space-x-1 sm:space-x-1.5 w-full justify-center max-w-md">
              {waveLevels.map((lvl, idx) => (
                <span
                  key={idx}
                  style={{
                    height: isRecordingPaused ? '4px' : `${Math.max(4, lvl)}px`,
                    transition: 'height 0.08s ease',
                  }}
                  className={`w-1 rounded-full ${
                    isRecordingPaused ? 'bg-[#8696A0]/40' : 'bg-[#8696A0]'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Pause, resume, and stop controls */}
          <div className="flex items-center space-x-2 shrink-0">
            <button
              type="button"
              onClick={handleVoicePauseToggle}
              disabled={isStoppingVoice}
              title={isRecordingPaused ? 'Resume recording' : 'Pause recording'}
              className="p-2 text-red-500 hover:text-red-600 rounded-full hover:bg-red-50 transition cursor-pointer"
            >
              {isRecordingPaused ? (
                <Mic className="w-5 h-5 text-[#00A884]" />
              ) : (
                <Pause className="w-5 h-5 text-red-500" />
              )}
            </button>
            <button
              type="button"
              onClick={handleVoiceStop}
              disabled={isStoppingVoice}
              title="Stop recording"
              className="w-10 h-10 rounded-full bg-[#00A884] hover:bg-[#008f6f] text-white flex items-center justify-center shadow-sm transform active:scale-95 transition cursor-pointer shrink-0"
            >
              <Square className="w-4 h-4 fill-current" />
            </button>
          </div>
        </footer>
      ) : isSelectionMode ? (
        <footer className="h-16 px-4 sm:px-6 bg-[#F0F2F5] border-t border-[#E2E8F0] flex items-center justify-between z-20 shrink-0 animate-fadeIn">
          <div className="flex items-center space-x-4">
            <button
              type="button"
              onClick={handleExitSelection}
              className="p-2 rounded-full hover:bg-black/5 text-[#54656F] hover:text-[#111B21] transition cursor-pointer"
              title="Close selection"
            >
              <X className="w-5 h-5" />
            </button>
            <span className="text-sm font-semibold text-[#111B21]">
              {selectedMessageIds.size} selected
            </span>
          </div>
          <div>
            <button
              type="button"
              disabled={selectedMessageIds.size === 0}
              onClick={() => setShowDeleteModal(true)}
              className="p-2.5 rounded-full hover:bg-black/5 text-[#54656F] hover:text-red-600 transition cursor-pointer disabled:opacity-30"
              title="Delete selected message(s)"
            >
              <Trash2 className="w-5 h-5" />
            </button>
          </div>
        </footer>
      ) : (
      <footer className="p-2 sm:p-2.5 bg-[#F0F2F5] border-t border-[#E2E8F0] z-10 shrink-0">
        <div className="max-w-4xl mx-auto flex items-center space-x-2 relative">
          
          {/* Emoji Picker Popover: 450x350 on desktop. Width is capped by the composer row
              (not the viewport) because the chat rail stays visible beside it on phones. */}
          {showEmojiPicker && (
            <div
              ref={emojiPanelRef}
              id="chat-emoji-picker"
              role="dialog"
              aria-label="Emoji picker"
              className="absolute left-0 bottom-14 z-40 w-[min(450px,100%)] h-[min(350px,calc(100dvh-160px))] rounded-2xl shadow-[0_8px_28px_rgba(11,20,26,0.16)] bg-white animate-fadeIn"
            >
              <Suspense
                fallback={
                  <div role="status" className="w-full h-full rounded-2xl border border-[#E2E8F0] flex items-center justify-center gap-2 text-xs text-[#54656F]">
                    <Loader2 className="w-4 h-4 animate-spin" /> Loading emojis…
                  </div>
                }
              >
                <ChatEmojiPicker
                  onSelect={insertEmoji}
                  autoFocusSearch={window.matchMedia('(pointer: fine)').matches}
                />
              </Suspense>
            </div>
          )}

          {/* Attachment Menu Popover */}
          {showAttachMenu && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setShowAttachMenu(false)} />
              <div className="absolute left-10 bottom-14 bg-white rounded-2xl shadow-xl border border-[#E2E8F0] p-2 z-40 flex flex-col space-y-1 w-44 animate-fadeIn text-[#0F172A]">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full flex items-center space-x-3 px-3 py-2 rounded-xl hover:bg-[#F1F5F9] text-[#00A884] text-xs font-semibold transition cursor-pointer"
                >
                  <ImageIcon className="w-4 h-4" />
                  <span>Photos & Videos</span>
                </button>
                <button
                  onClick={() => docInputRef.current?.click()}
                  className="w-full flex items-center space-x-3 px-3 py-2 rounded-xl hover:bg-[#F1F5F9] text-[#0284c7] text-xs font-semibold transition cursor-pointer"
                >
                  <FileText className="w-4 h-4" />
                  <span>Document</span>
                </button>
                <button
                  onClick={() => {
                    setShowAttachMenu(false);
                    onSendMessage("📸 Sent from Camera", undefined, undefined, replyingTo || undefined);
                    setReplyingTo(null);
                  }}
                  className="w-full flex items-center space-x-3 px-3 py-2 rounded-xl hover:bg-[#F1F5F9] text-pink-600 text-xs font-semibold transition cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>Camera</span>
                </button>
              </div>
            </>
          )}

          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept="image/*"
            className="hidden"
          />
          <input
            type="file"
            ref={docInputRef}
            onChange={handleDocChange}
            accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,.csv"
            className="hidden"
          />

          {/* Emoji Toggle Button (😊) */}
          <button
            ref={emojiButtonRef}
            type="button"
            onClick={() => setShowEmojiPicker(!showEmojiPicker)}
            title="Emoji"
            aria-label="Emoji"
            aria-expanded={showEmojiPicker}
            aria-controls="chat-emoji-picker"
            className="p-2 text-[#54656F] hover:text-[#111B21] rounded-full hover:bg-black/5 transition cursor-pointer"
          >
            <Smile className="w-5 h-5 stroke-[2]" />
          </button>

          {/* Paperclip Attachment Button (📎) */}
          <button
            onClick={() => setShowAttachMenu(!showAttachMenu)}
            title="Attach"
            className="p-2 text-[#54656F] hover:text-[#111B21] rounded-full hover:bg-black/5 transition cursor-pointer"
          >
            <Paperclip className="w-5 h-5 stroke-[2]" />
          </button>

          {/* White Capsule Message Input Field */}
          <div className="flex-1 relative">
            <input
              ref={inputRef}
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onSelect={rememberInputSelection}
              onBlur={rememberInputSelection}
              onKeyDown={handleKeyDown}
              placeholder={editingMessage ? "Edit your message..." : "Message"}
              disabled={isUploading}
              className="w-full h-10 px-4 rounded-full bg-white text-sm text-[#111B21] placeholder-[#8696A0] border border-[#E2E8F0] focus:outline-none focus:border-[#00A884] focus:ring-2 focus:ring-[#00A884]/20 transition disabled:opacity-50 shadow-2xs"
            />
          </div>

          {/* WhatsApp Signature Action Button */}
          {editingMessage ? (
            <button
              onClick={handleSend}
              title="Save edited message"
              className="w-10 h-10 rounded-full bg-[#00A884] hover:bg-[#008f6f] text-white flex items-center justify-center shadow-sm transform active:scale-95 transition cursor-pointer shrink-0 font-bold"
            >
              <Check className="w-5 h-5 stroke-[2.5]" />
            </button>
          ) : inputText.trim() || previewImage || selectedFile ? (
            <button
              onClick={handleSend}
              disabled={isUploading}
              title="Send Message"
              className="w-10 h-10 rounded-full bg-[#00A884] hover:bg-[#008f6f] text-white flex items-center justify-center shadow-sm transform active:scale-95 transition cursor-pointer shrink-0 font-bold disabled:opacity-70"
            >
              {isUploading ? (
                <Loader2 className="w-5 h-5 animate-spin text-white" />
              ) : (
                <Send className="w-4.5 h-4.5 translate-x-0.5" />
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleMicClick}
              disabled={isPreparingVoice}
              aria-busy={isPreparingVoice}
              title="Record voice note"
              className="w-10 h-10 rounded-full bg-[#00A884] hover:bg-[#008f6f] text-white flex items-center justify-center shadow-sm transform active:scale-95 transition cursor-pointer shrink-0"
            >
              <Mic className="w-5 h-5 stroke-[2.2]" />
            </button>
          )}

        </div>
      </footer>
      )}

      {/* Full reaction picker ("More reactions"): one pick reacts to the message and closes */}
      {reactionPicker && reactionPickerBox && (
        <div
          ref={reactionPanelRef}
          id="chat-reaction-picker"
          role="dialog"
          aria-label="Choose a reaction"
          className="fixed z-50 rounded-2xl shadow-xl bg-white animate-fadeIn"
          style={reactionPickerBox}
        >
          <Suspense
            fallback={
              <div role="status" className="w-full h-full rounded-2xl border border-[#E2E8F0] flex items-center justify-center gap-2 text-xs text-[#54656F]">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading emojis…
              </div>
            }
          >
            <ChatEmojiPicker
              onSelect={(emoji) => {
                onReactMessage?.(reactionPicker.messageId, emoji);
                setReactionPicker(null);
              }}
              autoFocusSearch={window.matchMedia('(pointer: fine)').matches}
            />
          </Suspense>
        </div>
      )}

      {/* Lightbox Modal for Full View Images with Download Button */}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 animate-fadeIn"
        >
          <div className="relative max-w-4xl max-h-[90vh]" onClick={(e) => e.stopPropagation()}>
            <img
              src={lightboxImage}
              alt="Full size view"
              className="max-w-full max-h-[85vh] object-contain rounded-2xl shadow-2xl"
            />
            <div className="absolute -top-12 right-0 flex items-center space-x-2">
              <button
                type="button"
                onClick={() => handleDownload(lightboxImage, 'photo.jpg')}
                title="Download photo"
                className="p-2 text-white hover:text-gray-200 rounded-full bg-white/10 hover:bg-white/20 transition cursor-pointer flex items-center space-x-1 text-xs font-semibold"
              >
                <Download className="w-4 h-4" />
                <span>Download</span>
              </button>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="p-2 text-white hover:text-gray-300 rounded-full bg-white/10 hover:bg-white/20 transition cursor-pointer"
              >
                <X className="w-6 h-6" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Forward Message Modal (WhatsApp Style) */}
      {forwardingMessage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-fadeIn">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden flex flex-col max-h-[80vh]">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-[#111B21]">Forward message to</h3>
              <button
                type="button"
                onClick={() => setForwardingMessage(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 border-b border-slate-100 bg-[#F0F2F5]">
              <div className="flex items-center space-x-2 px-3 py-1.5 bg-white rounded-xl border border-slate-200">
                <Search className="w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search chats..."
                  value={forwardSearch}
                  onChange={(e) => setForwardSearch(e.target.value)}
                  className="w-full text-xs text-[#111B21] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-2">
              {filteredForwardChats.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">No chats found</div>
              ) : (
                filteredForwardChats.map((c) => (
                  <div
                    key={c.id}
                    onClick={async () => {
                      setForwardingMessage(null);
                      try {
                        await onForwardMessage?.(c.id, forwardingMessage);
                        showToast(`Forwarded to ${c.name}`);
                      } catch {
                        showToast('Could not forward the recording.');
                      }
                    }}
                    className="flex items-center justify-between p-2.5 hover:bg-slate-50 rounded-xl cursor-pointer transition"
                  >
                    <div className="flex items-center space-x-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                        {c.avatar ? (
                          <img src={c.avatar} alt={c.name} className="w-full h-full object-cover" />
                        ) : (
                          <span className="font-bold text-xs text-slate-600">{c.name.charAt(0)}</span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#111B21] truncate">{c.name}</p>
                        <p className="text-xs text-slate-400 truncate">{c.lastMessage || 'Tap to forward'}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="p-2 rounded-full bg-[#00A884] text-white hover:bg-[#008f6f] transition shrink-0"
                    >
                      <Send className="w-4 h-4 translate-x-0.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Message Info Modal */}
      {infoMessage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-fadeIn">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm overflow-hidden p-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-[#111B21]">Message info</h3>
              <button
                type="button"
                onClick={() => setInfoMessage(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="py-4">
              <div className="p-3 bg-[#D9FDD3] rounded-xl text-xs text-[#111B21] mb-4">
                <p className="font-medium">{infoMessage.text || (infoMessage.image ? '📷 Photo' : 'Attachment')}</p>
                <p className="text-[10px] text-[#667781] mt-1 text-right">{infoMessage.time}</p>
              </div>
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                  <div className="flex items-center space-x-2 text-[#53BDEB]">
                    <CheckCheck className="w-4 h-4 stroke-[2.5]" />
                    <span className="font-semibold text-slate-800">Read</span>
                  </div>
                  <span className="text-slate-400">{infoMessage.time}</span>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                  <div className="flex items-center space-x-2 text-[#8696A0]">
                    <CheckCheck className="w-4 h-4 stroke-[2]" />
                    <span className="font-semibold text-slate-800">Delivered</span>
                  </div>
                  <span className="text-slate-400">{infoMessage.time}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* WhatsApp Delete Confirmation Modal (Matching Image 2) */}
      {showDeleteModal && (
        <div
          onClick={() => setShowDeleteModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-2xs animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl shadow-2xl border border-slate-200/80 p-6 sm:p-7 max-w-sm w-full animate-scaleIn text-[#111B21]"
          >
            <h3 className="text-base font-semibold text-[#111B21] text-center mb-6">
              {selectedMessageIds.size > 1 ? `Delete ${selectedMessageIds.size} messages?` : 'Delete message?'}
            </h3>

            <div className="flex flex-col space-y-2.5">
              {/* Delete for everyone (Only available within 24 hours for outgoing messages) */}
              {canDeleteForEveryone && (
                <button
                  type="button"
                  onClick={() => handleConfirmDelete('for_everyone')}
                  className="w-full py-2.5 px-4 rounded-full border border-red-200 hover:bg-red-50 text-[#EA4335] hover:text-red-700 font-medium text-sm transition text-center cursor-pointer"
                >
                  Delete for everyone
                </button>
              )}

              {/* Delete for me */}
              <button
                type="button"
                onClick={() => handleConfirmDelete('for_me')}
                className="w-full py-2.5 px-4 rounded-full border border-emerald-500/40 hover:bg-emerald-50 text-[#00A884] font-medium text-sm transition text-center cursor-pointer"
              >
                Delete for me
              </button>

              {/* Cancel */}
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="w-full py-2.5 px-4 rounded-full border border-slate-200 hover:bg-slate-50 text-[#54656F] font-medium text-sm transition text-center cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WhatsApp Allow Microphone Permission Modal (Matching Image 1) */}
      {showMicPermissionModal && (
        <div
          onClick={() => setShowMicPermissionModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-2xs animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl shadow-2xl border border-slate-200/80 p-6 sm:p-7 max-w-md w-full animate-scaleIn text-[#111B21]"
          >
            <h3 className="text-xl font-bold text-[#111B21] mb-3">
              Allow microphone
            </h3>

            <p className="text-sm text-[#54656F] leading-relaxed mb-6">
              Open the site controls next to the address bar, allow <strong>Microphone</strong> access for this site, then try recording again.
            </p>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowMicPermissionModal(false)}
                className="py-2.5 px-6 rounded-full bg-[#00A884] hover:bg-[#008f6f] text-white font-semibold text-sm transition cursor-pointer shadow-xs active:scale-95"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WhatsApp Floating Toast Notification */}
      {toast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-[#111B21]/90 backdrop-blur-sm text-white text-xs font-medium px-4 py-2 rounded-full shadow-lg flex items-center space-x-2 animate-fadeIn pointer-events-none">
          <span>{toast}</span>
        </div>
      )}

    </div>
  );
};

export default ChatConversationView;
