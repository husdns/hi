#!/usr/bin/env bash
# Voice treatment: dry and clear (de-mud EQ, presence boost, compression) for the narration,
# and a lower, long-echo "ghost" copy that the mix only opens on the Tantal's lines.
set -e
cd "$(dirname "$0")/../public/audio"
ffmpeg -loglevel error -y -i narration.mp3 -af "highpass=f=80,equalizer=f=300:t=q:w=1.2:g=-3,equalizer=f=2800:t=q:w=1.2:g=3,equalizer=f=6000:t=q:w=1.5:g=1.5,acompressor=threshold=-24dB:ratio=4:attack=5:release=100:makeup=4,loudnorm=I=-16:TP=-1.5:LRA=7" -ar 44100 voice.wav
ffmpeg -loglevel error -y -i narration.mp3 -af "asetrate=44100*0.82,atempo=1/0.82,aresample=44100,lowpass=f=3000,aecho=0.8:0.9:220|470|780:0.5|0.35|0.22,volume=1.4" ghost.wav
echo "voice.wav + ghost.wav ready"
