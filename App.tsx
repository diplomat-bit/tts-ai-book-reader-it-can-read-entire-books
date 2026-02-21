
import React, { useState, useRef, useCallback, useEffect } from 'react';
import { 
  Play, Square, Loader2, History, Volume2, 
  Trash2, CreditCard, CheckCircle2, Lock, 
  BookOpen, Crown, X, Headphones, Settings,
  AlertTriangle
} from 'lucide-react';
import { VOICE_OPTIONS } from './constants';
import { VoiceName, SpeechHistoryItem } from './types';
import { generateSpeech } from './services/geminiService';
import { decodeBase64, decodeAudioData } from './utils/audioUtils';
import { splitTextIntoChunks } from './utils/textUtils';

const App: React.FC = () => {
  const [text, setText] = useState('');
  const [selectedVoice, setSelectedVoice] = useState<VoiceName>('Kore');
  const [isLoading, setIsLoading] = useState(false);
  const [isPremium, setIsPremium] = useState(false);
  const [showStripe, setShowStripe] = useState(false);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [history, setHistory] = useState<SpeechHistoryItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  const audioContextRef = useRef<AudioContext | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef(0);
  const currentSessionIdRef = useRef<string>("");
  const chunkCacheRef = useRef<Map<number, AudioBuffer>>(new Map());

  const initAudioContext = () => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({
        sampleRate: 24000,
      });
    }
    if (audioContextRef.current.state === 'suspended') {
      audioContextRef.current.resume();
    }
  };

  const stopAudio = useCallback(() => {
    currentSessionIdRef.current = ""; // Invalidate session
    activeSourcesRef.current.forEach(source => {
      try { source.stop(); } catch (e) {}
    });
    activeSourcesRef.current.clear();
    chunkCacheRef.current.clear();
    nextStartTimeRef.current = 0;
    setIsLoading(false);
    setProgress({ current: 0, total: 0 });
  }, []);

  const handleStripeCheckout = () => {
    setIsProcessingPayment(true);
    setTimeout(() => {
      setIsPremium(true);
      setIsProcessingPayment(false);
      setShowStripe(false);
    }, 2000);
  };

  const fetchChunk = async (chunkText: string, index: number, sessionId: string) => {
    try {
      const base64Audio = await generateSpeech(chunkText, selectedVoice);
      if (currentSessionIdRef.current !== sessionId) return null;
      
      const audioBytes = decodeBase64(base64Audio);
      const audioBuffer = await decodeAudioData(audioBytes, audioContextRef.current!);
      return audioBuffer;
    } catch (err) {
      console.error(`Error fetching chunk ${index}:`, err);
      return null;
    }
  };

  const handleSpeak = async (overrideText?: string) => {
    const textToSpeak = overrideText || text;
    if (!textToSpeak.trim()) return;

    if (textToSpeak.length > 3000 && !isPremium) {
      setShowStripe(true);
      return;
    }

    const sessionId = Math.random().toString(36);
    currentSessionIdRef.current = sessionId;
    
    setIsLoading(true);
    setError(null);
    stopAudio();
    currentSessionIdRef.current = sessionId; // Reset after stopAudio cleared it
    
    initAudioContext();
    nextStartTimeRef.current = audioContextRef.current!.currentTime;

    const chunks = splitTextIntoChunks(textToSpeak);
    setProgress({ current: 0, total: chunks.length });

    if (!overrideText) {
      const newItem: SpeechHistoryItem = {
        id: Math.random().toString(36).substr(2, 9),
        text: textToSpeak.substring(0, 200) + (textToSpeak.length > 200 ? '...' : ''),
        voice: selectedVoice,
        timestamp: Date.now(),
      };
      setHistory(prev => [newItem, ...prev].slice(0, 10));
    }

    // PIPELINED PLAYBACK ENGINE
    let playIndex = 0;
    let fetchIndex = 0;
    const MAX_LOOKAHEAD = 3;

    try {
      // Start initial batch of fetches
      const fetchNext = async () => {
        if (fetchIndex >= chunks.length || currentSessionIdRef.current !== sessionId) return;
        const idx = fetchIndex++;
        const buffer = await fetchChunk(chunks[idx], idx, sessionId);
        if (buffer && currentSessionIdRef.current === sessionId) {
          chunkCacheRef.current.set(idx, buffer);
        }
      };

      // Initial fill
      for (let i = 0; i < MAX_LOOKAHEAD; i++) await fetchNext();

      while (playIndex < chunks.length) {
        if (currentSessionIdRef.current !== sessionId) return;

        const buffer = chunkCacheRef.current.get(playIndex);
        
        if (!buffer) {
          // Wait for buffer if it's not ready
          await new Promise(r => setTimeout(r, 200));
          continue;
        }

        const source = audioContextRef.current!.createBufferSource();
        source.buffer = buffer;
        source.connect(audioContextRef.current!.destination);
        
        const startTime = Math.max(nextStartTimeRef.current, audioContextRef.current!.currentTime);
        source.start(startTime);
        
        activeSourcesRef.current.add(source);
        nextStartTimeRef.current = startTime + buffer.duration;

        source.onended = () => {
          activeSourcesRef.current.delete(source);
        };

        // Clear cache and trigger next fetch
        chunkCacheRef.current.delete(playIndex);
        playIndex++;
        setProgress(p => ({ ...p, current: playIndex }));
        
        await fetchNext();

        // Control playback speed vs fetch speed
        const timeRemaining = nextStartTimeRef.current - audioContextRef.current!.currentTime;
        if (timeRemaining > 20) {
           // We have plenty of audio scheduled, slow down the loop
           await new Promise(r => setTimeout(r, 5000));
        }
      }
    } catch (err: any) {
      if (currentSessionIdRef.current === sessionId) {
        setError("Playback interrupted. The book might be too long or network is unstable.");
        setIsLoading(false);
      }
    }
  };

  return (
    <div className="min-h-screen bg-[#050505] text-slate-100 selection:bg-indigo-500/30">
      {/* Dynamic Background */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none -z-10">
        <div className="absolute top-0 left-1/4 w-full h-full bg-indigo-600/5 blur-[160px] rounded-full animate-pulse"></div>
        <div className="absolute bottom-0 right-1/4 w-full h-full bg-purple-600/5 blur-[160px] rounded-full"></div>
      </div>

      <div className="max-w-7xl mx-auto px-4 md:px-8 py-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          
          {/* Controls & Voices */}
          <div className="lg:col-span-3 space-y-6 lg:sticky lg:top-12">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-600/20">
                <Headphones className="w-6 h-6 text-white" />
              </div>
              <h1 className="text-xl font-black tracking-tighter">VOXGEMINI</h1>
            </div>

            <div className="glass rounded-3xl p-5 border-white/5 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">Select Narrator</span>
                <Settings className="w-3 h-3 text-slate-500" />
              </div>
              <div className="space-y-2">
                {VOICE_OPTIONS.map((voice) => (
                  <button
                    key={voice.id}
                    onClick={() => setSelectedVoice(voice.id)}
                    className={`w-full p-3 rounded-xl text-left transition-all border flex items-center justify-between group ${
                      selectedVoice === voice.id
                        ? 'bg-indigo-600 border-indigo-500 text-white'
                        : 'bg-white/5 border-transparent text-slate-400 hover:bg-white/10'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-bold">{voice.name}</p>
                      <p className={`text-[10px] ${selectedVoice === voice.id ? 'text-indigo-200' : 'text-slate-500'}`}>{voice.gender}</p>
                    </div>
                    {selectedVoice === voice.id && <div className="w-2 h-2 bg-white rounded-full animate-ping" />}
                  </button>
                ))}
              </div>
            </div>

            <div className="glass rounded-3xl p-5 border-white/5">
              <div className="flex items-center gap-2 mb-4">
                <Crown className={`w-4 h-4 ${isPremium ? 'text-yellow-400' : 'text-slate-500'}`} />
                <h3 className="text-xs font-bold uppercase tracking-widest text-slate-300">Membership</h3>
              </div>
              {isPremium ? (
                <div className="bg-yellow-400/10 border border-yellow-400/20 p-3 rounded-xl">
                  <p className="text-[10px] font-black text-yellow-400 uppercase tracking-tighter mb-1">PRO SUBSCRIBER</p>
                  <p className="text-[10px] text-slate-400 leading-tight">Unlimited book reading enabled.</p>
                </div>
              ) : (
                <button 
                  onClick={() => setShowStripe(true)}
                  className="w-full py-3 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 rounded-xl text-xs font-bold text-white transition-all shadow-lg shadow-indigo-600/20"
                >
                  Unlock Book Mode
                </button>
              )}
            </div>

            <div className="hidden lg:block">
              <div className="flex items-center gap-2 mb-4 px-1">
                <History className="w-4 h-4 text-slate-500" />
                <span className="text-xs font-bold text-slate-500 uppercase tracking-widest">Library</span>
              </div>
              <div className="space-y-2">
                {history.map((item) => (
                  <button key={item.id} onClick={() => {setText(item.text); handleSpeak(item.text);}} className="w-full text-left p-3 rounded-xl hover:bg-white/5 transition-all group">
                    <p className="text-[10px] text-slate-400 line-clamp-1 italic">"{item.text}"</p>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Main Reader */}
          <div className="lg:col-span-9 space-y-6">
            <div className="relative glass rounded-[2.5rem] border-white/5 p-8 md:p-12 shadow-2xl min-h-[70vh] flex flex-col">
              
              {/* Progress Indicator */}
              {progress.total > 0 && (
                <div className="absolute top-0 left-0 right-0 h-1 bg-white/5 overflow-hidden">
                  <div 
                    className="h-full bg-indigo-500 transition-all duration-1000 ease-out shadow-[0_0_20px_rgba(99,102,241,0.5)]" 
                    style={{ width: `${(progress.current / progress.total) * 100}%` }}
                  />
                </div>
              )}

              {error && (
                <div className="mb-6 flex items-center gap-3 p-4 bg-red-500/10 border border-red-500/20 rounded-2xl text-red-400 text-sm">
                  <AlertTriangle className="w-5 h-5 flex-shrink-0" />
                  {error}
                </div>
              )}

              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Paste your 200-page book here and hit Read..."
                className="flex-1 w-full bg-transparent text-slate-200 placeholder-slate-800 focus:outline-none transition-all resize-none text-2xl font-light leading-relaxed scrollbar-hide"
                spellCheck={false}
              />

              <div className="mt-8 pt-8 border-t border-white/5 flex flex-col md:flex-row items-center gap-6">
                <div className="flex-1">
                  {isLoading ? (
                    <div className="flex items-center gap-4 text-indigo-400">
                      <div className="flex gap-1 items-end h-4">
                        {[0,1,2,3].map(i => (
                          <div key={i} className="w-1 bg-current rounded-full animate-bounce" style={{animationDelay: `${i * 0.1}s`, height: `${40 + Math.random() * 60}%`}} />
                        ))}
                      </div>
                      <span className="text-sm font-black uppercase tracking-tighter">
                        Reading Page {progress.current} of {progress.total}
                      </span>
                    </div>
                  ) : (
                    <div className="text-slate-500 text-xs font-medium">
                      {text.length.toLocaleString()} characters detected • {Math.ceil(text.length / 1000)} minute read
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-3 w-full md:w-auto">
                  {isLoading ? (
                    <button
                      onClick={stopAudio}
                      className="flex-1 md:w-32 h-14 rounded-2xl bg-white/5 border border-white/10 hover:bg-red-500/20 hover:border-red-500/40 text-slate-100 font-bold transition-all flex items-center justify-center gap-2"
                    >
                      <Square className="w-4 h-4 fill-current" /> Stop
                    </button>
                  ) : (
                    <button
                      disabled={!text.trim()}
                      onClick={() => handleSpeak()}
                      className={`flex-1 md:w-56 h-16 rounded-2xl font-black text-lg transition-all flex items-center justify-center gap-3 shadow-2xl ${
                        !text.trim()
                          ? 'bg-slate-900 text-slate-700 cursor-not-allowed border border-white/5'
                          : 'bg-white text-black hover:bg-indigo-50 hover:scale-[1.02] active:scale-[0.98]'
                      }`}
                    >
                      <Play className="w-5 h-5 fill-current" /> START READING
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Stripe Checkout Simulator */}
      {showStripe && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-xl">
          <div className="bg-white text-slate-900 w-full max-w-lg rounded-[2.5rem] shadow-2xl overflow-hidden">
            <div className="p-8 flex justify-between items-center border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 bg-[#635bff] rounded-lg flex items-center justify-center text-white font-bold">S</div>
                <span className="font-bold text-slate-400 text-xs uppercase tracking-widest">Stripe Checkout</span>
              </div>
              <button onClick={() => setShowStripe(false)} className="p-2 hover:bg-slate-100 rounded-full transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="p-10">
              <div className="mb-10">
                <p className="text-slate-500 font-bold text-xs uppercase tracking-widest mb-2">Subscribe to VoxGemini Pro</p>
                <h3 className="text-5xl font-black text-slate-900 mb-2">$19.00<span className="text-xl text-slate-400 font-medium">/mo</span></h3>
                <p className="text-slate-500">Unlocks AI Narrative Mode for long-form books and documents.</p>
              </div>

              <div className="space-y-6">
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-slate-400 uppercase ml-1">Card Details</label>
                  <div className="h-14 border-2 border-slate-200 focus-within:border-[#635bff] rounded-2xl flex items-center px-5 gap-3 bg-slate-50 transition-all">
                    <CreditCard className="w-5 h-5 text-slate-400" />
                    <input type="text" placeholder="4242 4242 4242 4242" className="flex-1 bg-transparent outline-none font-medium text-lg" disabled />
                  </div>
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                  <div className="h-14 border-2 border-slate-200 rounded-2xl flex items-center px-5 bg-slate-50">
                    <input type="text" placeholder="MM / YY" className="w-full bg-transparent outline-none font-medium" disabled />
                  </div>
                  <div className="h-14 border-2 border-slate-200 rounded-2xl flex items-center px-5 bg-slate-50">
                    <input type="text" placeholder="CVC" className="w-full bg-transparent outline-none font-medium" disabled />
                  </div>
                </div>

                <button 
                  onClick={handleStripeCheckout}
                  disabled={isProcessingPayment}
                  className={`w-full h-16 mt-4 bg-[#635bff] hover:bg-[#5349e0] text-white rounded-2xl font-black text-xl flex items-center justify-center gap-3 shadow-2xl shadow-indigo-200 transition-all ${isProcessingPayment ? 'opacity-70 scale-95' : ''}`}
                >
                  {isProcessingPayment ? (
                    <Loader2 className="w-6 h-6 animate-spin" />
                  ) : (
                    <>
                      <Lock className="w-5 h-5" /> Subscribe Now
                    </>
                  )}
                </button>
                <div className="flex items-center justify-center gap-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest pt-4">
                  <div className="flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> Secure</div>
                  <div className="flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> Encrypted</div>
                  <div className="flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> Cancel Anytime</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
