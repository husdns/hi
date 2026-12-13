#!/usr/bin/env bash
# Voice treatment: warm EQ + compression + short room echo for the narration,
# and a lower, long-echo "ghost" copy that the mix only opens on the Tantal's lines.
set -e
cd "$(dirname "$0")/../public/audio"
ffmpeg -loglevel error -y -i narration.mp3 -af "highpass=f=70,equalizer=f=140:t=q:w=1:g=2.5,equalizer=f=3200:t=q:w=1.2:g=2,acompressor=threshold=-20dB:ratio=3:attack=8:release=120:makeup=2,aecho=0.85:0.55:45|95|160:0.22|0.14|0.08" -ar 44100 voice.wav
ffmpeg -loglevel error -y -i narration.mp3 -af "asetrate=44100*0.82,atempo=1/0.82,aresample=44100,lowpass=f=3000,aecho=0.8:0.9:220|470|780:0.5|0.35|0.22,volume=1.4" ghost.wav
echo "voice.wav + ghost.wav ready"
