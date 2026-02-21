
export type VoiceName = 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';

export interface VoiceOption {
  id: VoiceName;
  name: string;
  description: string;
  gender: 'Male' | 'Female';
}

export interface SpeechHistoryItem {
  id: string;
  text: string;
  voice: VoiceName;
  timestamp: number;
}
