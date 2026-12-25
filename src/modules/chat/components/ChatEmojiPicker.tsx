// src/modules/chat/components/ChatEmojiPicker.tsx
// Loaded with React.lazy from ChatConversation, so the picker, its emoji data and its
// font stay out of the chat page's initial load.
import React from 'react';
import EmojiPicker, { Categories, EmojiStyle, SuggestionMode, Theme, type EmojiClickData } from 'emoji-picker-react';
import './ChatEmojiPicker.css';
import { ensureNotoEmojiStylesheet } from '../notoEmoji';

// Noto Color Emoji: shared loader (ChatPage starts it on open; this is a no-op if it ran).
// The picker's emoji switch to Noto under the same data-noto-emoji="on" check as the chat.
ensureNotoEmojiStylesheet();

interface ChatEmojiPickerProps {
  onSelect: (emoji: string) => void;
  autoFocusSearch: boolean;
}

// Section and tab names; "Recent" replaces the library's "Recently Used".
const categories = [
  { category: Categories.SUGGESTED, name: 'Recent' },
  { category: Categories.SMILEYS_PEOPLE, name: 'Smileys & People' },
  { category: Categories.ANIMALS_NATURE, name: 'Animals & Nature' },
  { category: Categories.FOOD_DRINK, name: 'Food & Drink' },
  { category: Categories.TRAVEL_PLACES, name: 'Travel & Places' },
  { category: Categories.ACTIVITIES, name: 'Activities' },
  { category: Categories.OBJECTS, name: 'Objects' },
  { category: Categories.SYMBOLS, name: 'Symbols' },
  { category: Categories.FLAGS, name: 'Flags' },
];

const ChatEmojiPicker: React.FC<ChatEmojiPickerProps> = ({ onSelect, autoFocusSearch }) => (
  <EmojiPicker
    className="rp-emoji"
    onEmojiClick={(data: EmojiClickData) => onSelect(data.emoji)}
    emojiStyle={EmojiStyle.NATIVE}
    theme={Theme.LIGHT}
    suggestedEmojisMode={SuggestionMode.RECENT}
    categories={categories}
    autoFocusSearch={autoFocusSearch}
    searchPlaceholder="Search emoji"
    previewConfig={{ showPreview: false }}
    lazyLoadEmojis
    width="100%"
    height="100%"
  />
);

export default ChatEmojiPicker;
