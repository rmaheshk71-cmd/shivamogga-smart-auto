import React, { useEffect, useRef, useState } from 'react'
import {
  Bot,
  MessageSquare,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import api, { getApiError } from '../api/client'
import { useLanguage } from '../context/LanguageContext'
import { useAuth } from '../context/AuthContext'

export default function AIAssistantWidget() {
  const { lang, t } = useLanguage()
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [listening, setListening] = useState(false)
  const [speakingIdx, setSpeakingIdx] = useState(null)
  const [autoSpeak, setAutoSpeak] = useState(true)
  const [voiceError, setVoiceError] = useState('')
  const [aiStatus, setAiStatus] = useState(null)
  const recognitionRef = useRef(null)
  const messagesEndRef = useRef(null)

  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content:
        lang === 'kn'
          ? 'ನಮಸ್ಕಾರ! ನಾನು ನಮ್ಮ ಶಿವಮೊಗ್ಗ AI ಮತ್ತು ಧ್ವನಿ ಸಹಾಯಕ. ಮೈಕ್ ಒತ್ತಿ ಮಾತನಾಡಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ.'
          : 'Namaskara! I am Namma Shivamogga AI & Voice Sahayaka. Tap the Mic to speak or type your question in English or Kannada.',
    },
  ])

  useEffect(() => {
    if (open && !aiStatus) {
      api.get('/ai/status').then((r) => setAiStatus(r.data)).catch(() => {})
    }
  }, [open])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort()
        } catch {
          // ignore
        }
      }
      if (window.speechSynthesis) {
        window.speechSynthesis.cancel()
      }
    }
  }, [])

  const speakText = (rawText, msgIdx = null) => {
    if (!window.speechSynthesis) return
    window.speechSynthesis.cancel()

    const clean = (rawText || '').replace(/[*#`]/g, '').trim()
    if (!clean) return

    const utter = new SpeechSynthesisUtterance(clean)
    const isKannadaText = /[\u0C80-\u0CFF]/.test(clean) || lang === 'kn'
    utter.lang = isKannadaText ? 'kn-IN' : 'en-IN'
    utter.rate = 1.0

    const voices = window.speechSynthesis.getVoices()
    const match =
      voices.find((v) => v.lang.toLowerCase() === utter.lang.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(isKannadaText ? 'kn' : 'en'))
    if (match) utter.voice = match

    utter.onstart = () => setSpeakingIdx(msgIdx)
    utter.onend = () => setSpeakingIdx(null)
    utter.onerror = () => setSpeakingIdx(null)
    window.speechSynthesis.speak(utter)
  }

  const stopSpeaking = () => {
    if (window.speechSynthesis) {
      window.speechSynthesis.cancel()
    }
    setSpeakingIdx(null)
  }

  const quickPrompts =
    lang === 'kn'
      ? [
          'ರೈಲ್ವೆ ನಿಲ್ದಾಣದಿಂದ ಮೆಗ್ಗಾನ್ ಆಸ್ಪತ್ರೆಗೆ ರಾತ್ರಿ ದರ ಎಷ್ಟು?',
          'ಯಾವ ನಿಲ್ದಾಣದಲ್ಲಿ ಆಟೋಗಳು ಲಭ್ಯವಿವೆ?',
          '5-ಹಂತದ ಪೂರ್ವಪಾವತಿ ಬುಕಿಂಗ್ ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ?',
        ]
      : [
          'What is the night fare for 4 km?',
          'How many autos are available at Railway Station now?',
          ...(user && (user.role === 'OFFICER' || user.role === 'ADMIN')
            ? ['Give me an Officer briefing on SOS alerts and pending reviews.']
            : ['Explain the 5-step prepaid booking and ₹1 receipt flow.']),
        ]

  const sendMessage = async (textOverride = null, fromVoice = false) => {
    const text = (textOverride ?? input).trim()
    if (!text || loading) return

    const nextMsgs = [...messages, { role: 'user', content: text }]
    setMessages(nextMsgs)
    if (!textOverride) setInput('')
    setLoading(true)
    setVoiceError('')

    try {
      const res = await api.post('/ai/chat', {
        message: text,
        language: lang,
        history: nextMsgs.slice(-6),
      })
      const replyText = res.data.reply
      const metaLabel =
        res.data.provider === 'groq'
          ? `Groq Live • ${res.data.model}`
          : `Local Smart Assistant${res.data.error_detail ? ` (${res.data.error_detail})` : ''}`

      const newIdx = nextMsgs.length
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: replyText,
          meta: metaLabel,
        },
      ])
      if (autoSpeak || fromVoice) {
        speakText(replyText, newIdx)
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: getApiError(err, 'AI Assistant unavailable right now.') },
      ])
    } finally {
      setLoading(false)
    }
  }

  const toggleVoiceInput = () => {
    setVoiceError('')
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      setVoiceError('Voice recognition requires Chrome or Edge browser.')
      return
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop()
      setListening(false)
      return
    }

    stopSpeaking()
    const recognition = new SpeechRecognition()
    recognitionRef.current = recognition
    recognition.lang = lang === 'kn' ? 'kn-IN' : 'en-IN'
    recognition.interimResults = true
    recognition.maxAlternatives = 1

    let finalTranscript = ''
    recognition.onstart = () => setListening(true)
    recognition.onresult = (event) => {
      let interim = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const piece = event.results[i][0].transcript
        if (event.results[i].isFinal) {
          finalTranscript += piece + ' '
        } else {
          interim += piece
        }
      }
      setInput((finalTranscript + interim).trim())
    }
    recognition.onerror = (ev) => {
      setListening(false)
      if (ev.error === 'not-allowed') {
        setVoiceError('Microphone permission denied. Please allow mic access in browser settings.')
      } else if (ev.error !== 'no-speech') {
        setVoiceError(`Voice input error: ${ev.error}`)
      }
    }
    recognition.onend = () => {
      setListening(false)
      const spoken = finalTranscript.trim()
      if (spoken) {
        setInput('')
        sendMessage(spoken, true)
      }
    }
    recognition.start()
  }

  return (
    <div className="no-print fixed bottom-5 right-5 z-40">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-3 rounded-full bg-navy-900 hover:bg-slate-800 text-white shadow-xl border border-amber-400/50 text-sm font-bold transition"
        >
          <Sparkles className="w-4 h-4 text-amber-400" />
          <Mic className="w-4 h-4 text-emerald-400" />
          <span>{t('aiTitle')}</span>
        </button>
      ) : (
        <div className="w-[345px] sm:w-[400px] h-[520px] bg-white border border-slate-200 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
          <div className="bg-navy-900 text-white px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center">
                <Bot className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-bold leading-tight flex items-center gap-1.5">
                  {t('aiTitle')}
                  {aiStatus?.groq_configured && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-bold">
                      GROQ + VOICE
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-amber-300">{t('aiSubtitle')}</div>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  if (autoSpeak) stopSpeaking()
                  setAutoSpeak(!autoSpeak)
                }}
                title={autoSpeak ? 'Mute Auto Voice Reply' : 'Enable Auto Voice Reply'}
                className={`p-1.5 rounded-lg transition ${
                  autoSpeak ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-400'
                }`}
              >
                {autoSpeak ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  stopSpeaking()
                  setOpen(false)
                }}
                className="p-1.5 rounded-lg hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-slate-50">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-navy-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-800 shadow-sm'
                  }`}
                >
                  {m.content}
                </div>
                <div className="flex items-center gap-2 mt-1 px-1">
                  {m.meta && <span className="text-[10px] text-slate-400">{m.meta}</span>}
                  {m.role === 'assistant' && (
                    <button
                      type="button"
                      onClick={() =>
                        speakingIdx === idx ? stopSpeaking() : speakText(m.content, idx)
                      }
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-700 hover:underline"
                    >
                      {speakingIdx === idx ? (
                        <>
                          <Square className="w-2.5 h-2.5 fill-current" /> Stop
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3 h-3" /> Listen
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="text-xs text-slate-500 italic flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 animate-pulse" />
                Thinking...
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {voiceError && (
            <div className="px-3 py-1.5 bg-amber-50 border-t border-amber-200 text-[11px] text-amber-900">
              {voiceError}
            </div>
          )}

          {listening && (
            <div className="px-3 py-1.5 bg-red-50 border-t border-red-200 text-xs font-semibold text-red-700 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-red-600 animate-ping" />
                Listening ({lang === 'kn' ? 'ಕನ್ನಡ' : 'English'})... Speak now
              </span>
              <button
                type="button"
                onClick={toggleVoiceInput}
                className="underline text-[11px]"
              >
                Stop
              </button>
            </div>
          )}

          {/* Quick prompts */}
          <div className="px-3 py-2 bg-white border-t border-slate-100 flex gap-1.5 overflow-x-auto">
            {quickPrompts.map((qp, i) => (
              <button
                key={i}
                type="button"
                onClick={() => sendMessage(qp)}
                className="shrink-0 px-2.5 py-1 rounded-full bg-amber-50 hover:bg-amber-100 border border-amber-200 text-[11px] font-medium text-amber-950"
              >
                {qp}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              sendMessage()
            }}
            className="p-2.5 bg-white border-t border-slate-200 flex gap-1.5 items-center"
          >
            <button
              type="button"
              onClick={toggleVoiceInput}
              title="Voice Input (English / Kannada)"
              className={`p-2 rounded-xl border transition ${
                listening
                  ? 'bg-red-600 text-white border-red-600 animate-pulse'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
              }`}
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t('aiPlaceholder')}
              className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-navy-900"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="p-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </div>
  )
}
