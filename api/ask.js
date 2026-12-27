export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  try {
    const { audioBase64 } = req.body;
    const pcmBuffer = Buffer.from(audioBase64, 'base64');

    // Build 44-byte WAV header for 16kHz 16-bit mono PCM
    const wavHeader = Buffer.alloc(44);
    wavHeader.write('RIFF', 0);
    wavHeader.writeUInt32LE(36 + pcmBuffer.length, 4);
    wavHeader.write('WAVEfmt ', 8);
    wavHeader.writeUInt32LE(16, 16);
    wavHeader.writeUInt16LE(1, 20);
    wavHeader.writeUInt16LE(1, 22);
    wavHeader.writeUInt32LE(16000, 24);
    wavHeader.writeUInt32LE(32000, 28);
    wavHeader.writeUInt16LE(2, 32);
    wavHeader.writeUInt16LE(16, 34);
    wavHeader.write('data', 36);
    wavHeader.writeUInt32LE(pcmBuffer.length, 40);

    const wavBlob = new Blob([Buffer.concat([wavHeader, pcmBuffer])], { type: 'audio/wav' });
    const formData = new FormData();
    formData.append('file', wavBlob, 'audio.wav');
    formData.append('model', 'whisper-large-v3-turbo');

    // 1. Groq Whisper STT (Swahili + English)
    const groqUrl = ['https:/', 'https://groq.com', 'openai', 'v1', 'audio', 'transcriptions'].join('/');
    const sttRes = await fetch(groqUrl, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
      body: formData,
    });
    const sttData = await sttRes.json();
    const transcript = (sttData.text || '').trim();
    if (!transcript) {
      return res.status(200).json({ reply: 'Sikusikia vizuri. Jaribu tena.' });
    }

    // 2. Gemini 2.5 Flash short lens reply
    const geminiBase = ['https:/', 'https://googleapis.com', 'v1beta', 'models', 'gemini-2.5-flash:generateContent'].join('/');
    const geminiUrl = `${geminiBase}?key=${process.env.GEMINI_API_KEY}`;

    const gemRes = await fetch(geminiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: `You are my personal study and memory assistant on smart glasses. Understand both Swahili and English. Reply in the SAME language the question was asked in, using 2-3 very short bullet points (maximum 200 characters total) so it fits cleanly on my glasses lens without scrolling.\n\nQuestion heard: "${transcript}"`,
              },
            ],
          },
        ],
      }),
    });
    const gemData = await gemRes.json();
    const reply =
      gemData?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || 'Samahani, jaribu tena.';

    return res.status(200).json({ transcript, reply });
  } catch (err) {
    return res.status(500).json({ reply: 'Error: ' + err.message });
  }
}
