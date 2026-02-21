
import React from 'react';
import { VoiceOption } from './types';

export const VOICE_OPTIONS: VoiceOption[] = [
  { id: 'Kore', name: 'Kore', description: 'Clear and bright', gender: 'Female' },
  { id: 'Zephyr', name: 'Zephyr', description: 'Warm and friendly', gender: 'Male' },
  { id: 'Puck', name: 'Puck', description: 'Energetic and playful', gender: 'Male' },
  { id: 'Charon', name: 'Charon', description: 'Deep and resonant', gender: 'Male' },
  { id: 'Fenrir', name: 'Fenrir', description: 'Strong and authoritative', gender: 'Male' },
];

export const APP_THEME = {
  primary: 'from-indigo-500 to-purple-600',
  secondary: 'bg-slate-800',
  accent: 'text-indigo-400',
};
