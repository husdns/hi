import fs from 'node:fs';
import { Config } from '@remotion/cli/config';

// Use the preinstalled headless Chromium when present (cloud container); elsewhere Remotion downloads its own.
const preinstalled = '/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell';
if (fs.existsSync(preinstalled)) Config.setBrowserExecutable(preinstalled);

Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(92);
Config.setCodec('h264');
Config.setCrf(18);
Config.setPixelFormat('yuv420p');
Config.setAudioBitrate('192k');
Config.setConcurrency(null);
