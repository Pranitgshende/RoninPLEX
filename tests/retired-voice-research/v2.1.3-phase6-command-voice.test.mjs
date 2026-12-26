import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

describe('RoninPLEX v2.1.3 — Phase 6.1: Ronin Command Intelligence & Local Voice Foundation Suite', () => {
  const root = process.cwd();
  const roninDir = path.join(root, 'src', 'services', 'ronin');
  const commandTypesFile = path.join(roninDir, 'RoninCommandTypes.ts');
  const typesFile = path.join(roninDir, 'RoninTypes.ts');
  const intentFile = path.join(roninDir, 'RoninIntent.ts');
  const coreFile = path.join(roninDir, 'RoninCore.ts');
  const voiceDir = path.join(roninDir, 'voice');
  const voiceAdaptersFile = path.join(voiceDir, 'RoninVoiceAdapters.ts');
  const mockAdaptersFile = path.join(voiceDir, 'adapters', 'MockVoiceAdapters.ts');
  const voiceSessionFile = path.join(voiceDir, 'RoninVoiceSession.ts');
  const voiceServiceFile = path.join(voiceDir, 'RoninVoice.ts');

  // ============================================================================
  // AREA 1: ARCHITECTURE & FILE BOUNDARIES
  // ============================================================================
  describe('Area 1: Architecture & File Boundaries', () => {
    test('1.1 All required Phase 6.1 files exist', () => {
      assert.ok(fs.existsSync(commandTypesFile), 'RoninCommandTypes.ts must exist');
      assert.ok(fs.existsSync(voiceAdaptersFile), 'RoninVoiceAdapters.ts must exist');
      assert.ok(fs.existsSync(mockAdaptersFile), 'MockVoiceAdapters.ts must exist');
      assert.ok(fs.existsSync(voiceSessionFile), 'RoninVoiceSession.ts must exist');
      assert.ok(fs.existsSync(voiceServiceFile), 'RoninVoice.ts must exist');
    });

    test('1.2 Architectural Law: RoninCore has ZERO dependency on TTS or audio synthesis', () => {
      const coreSrc = fs.readFileSync(coreFile, 'utf8');
      assert.ok(!coreSrc.includes('IRoninTTSAdapter'), 'RoninCore must NOT import or reference IRoninTTSAdapter');
      assert.ok(!coreSrc.includes('ttsResponse'), 'RoninCore must use modality-neutral response, not ttsResponse');
      assert.ok(!coreSrc.includes('ttsAdapter'), 'RoninCore must NOT reference ttsAdapter');
      assert.match(coreSrc, /response:\s*\{\s*text:/, 'RoninCore must return modality-neutral response.text');
    });

    test('1.3 Security Law: Zero arbitrary shell, process, or filesystem tools in RoninCore or RoninTools', () => {
      const toolsSrc = fs.readFileSync(path.join(roninDir, 'RoninTools.ts'), 'utf8');
      assert.ok(!toolsSrc.includes('child_process'), 'RoninTools must NOT import child_process');
      assert.ok(!toolsSrc.includes('shell'), 'RoninTools must NOT provide arbitrary shell execution');
      assert.ok(!toolsSrc.includes('fs.writeFile'), 'RoninTools must NOT perform arbitrary filesystem writes');
    });
  });

  // ============================================================================
  // AREA 2: NATURAL LANGUAGE COMMAND PARSING & EPISODE REFERENCE DISAMBIGUATION
  // ============================================================================
  describe('Area 2: Natural Language Command Parsing & Episode Disambiguation', async () => {
    const { parseCommand } = await import('../src/services/ronin/RoninIntent.ts');

    test('2.1 "resume" semantic parsing produces episode_reference type="resume"', () => {
      const cmd = parseCommand('Resume Game of Thrones');
      assert.equal(cmd.actions.length, 1);
      const action = cmd.actions[0];
      assert.equal(action.type, 'playback');
      assert.equal(action.action, 'play');
      assert.equal(action.mediaQuery?.toLowerCase(), 'game of thrones');
      assert.deepEqual(action.episodeReference, { type: 'resume' });
    });

    test('2.2 "last watched" semantic parsing produces episode_reference type="last_watched"', () => {
      const cmd = parseCommand('Play my last episode of Game of Thrones');
      assert.equal(cmd.actions.length, 1);
      const action = cmd.actions[0];
      assert.equal(action.type, 'playback');
      assert.equal(action.action, 'play');
      assert.equal(action.mediaQuery?.toLowerCase(), 'game of thrones');
      assert.deepEqual(action.episodeReference, { type: 'last_watched' });
    });

    test('2.3 "latest available" semantic parsing produces episode_reference type="latest_available"', () => {
      const cmd = parseCommand('Play the latest episode of Bleach');
      assert.equal(cmd.actions.length, 1);
      const action = cmd.actions[0];
      assert.equal(action.type, 'playback');
      assert.equal(action.action, 'play');
      assert.equal(action.mediaQuery?.toLowerCase(), 'bleach');
      assert.deepEqual(action.episodeReference, { type: 'latest_available' });
    });

    test('2.4 "specific episode" semantic parsing captures exact season and episode', () => {
      const cmd = parseCommand('Play season 2 episode 5 of Breaking Bad');
      assert.equal(cmd.actions.length, 1);
      const action = cmd.actions[0];
      assert.equal(action.type, 'playback');
      assert.equal(action.action, 'play');
      assert.equal(action.mediaQuery?.toLowerCase(), 'breaking bad');
      assert.deepEqual(action.episodeReference, {
        type: 'specific_episode',
        season: 2,
        episode: 5,
      });
    });

    test('2.5 "first episode" semantic parsing produces episode_reference type="first_episode"', () => {
      const cmd = parseCommand('Play the first episode of Attack on Titan');
      assert.equal(cmd.actions.length, 1);
      const action = cmd.actions[0];
      assert.equal(action.type, 'playback');
      assert.equal(action.action, 'play');
      assert.equal(action.mediaQuery?.toLowerCase(), 'attack on titan');
      assert.deepEqual(action.episodeReference, { type: 'first_episode' });
    });

    test('2.6 Semantics Invariant: "last watched" !== "resume" !== "latest available"', () => {
      const cmdResume = parseCommand('Resume Game of Thrones');
      const cmdLast = parseCommand('Play my last episode of Game of Thrones');
      const cmdLatest = parseCommand('Play the latest episode of Game of Thrones');

      const refResume = cmdResume.actions[0].episodeReference;
      const refLast = cmdLast.actions[0].episodeReference;
      const refLatest = cmdLatest.actions[0].episodeReference;

      assert.notEqual(refResume.type, refLast.type, '"resume" must not equal "last_watched"');
      assert.notEqual(refResume.type, refLatest.type, '"resume" must not equal "latest_available"');
      assert.notEqual(refLast.type, refLatest.type, '"last_watched" must not equal "latest_available"');
    });
  });

  // ============================================================================
  // AREA 3: SETTINGS COMMAND PARSING & CONFIRMATION MODEL
  // ============================================================================
  describe('Area 3: Settings Command Parsing & Safety Classification', async () => {
    const { parseCommand } = await import('../src/services/ronin/RoninIntent.ts');

    test('3.1 Subtitles commands are classified as safe immediate settings', () => {
      const cmdOn = parseCommand('Turn on subtitles');
      assert.equal(cmdOn.actions[0].type, 'settings');
      assert.equal(cmdOn.actions[0].setting, 'subtitles');
      assert.equal(cmdOn.actions[0].value.enabled, true);
      assert.equal(cmdOn.requiresConfirmation, false);

      const cmdOff = parseCommand('Turn off subtitles');
      assert.equal(cmdOff.actions[0].type, 'settings');
      assert.equal(cmdOff.actions[0].setting, 'subtitles');
      assert.equal(cmdOff.actions[0].value.enabled, false);
      assert.equal(cmdOff.requiresConfirmation, false);
    });

    test('3.2 Audio language commands are classified as safe immediate settings', () => {
      const cmdDub = parseCommand('Switch to dub');
      assert.equal(cmdDub.actions[0].type, 'settings');
      assert.equal(cmdDub.actions[0].setting, 'audio');
      assert.equal(cmdDub.actions[0].value.language, 'dub');
      assert.equal(cmdDub.requiresConfirmation, false);
    });

    test('3.3 Playback quality commands are classified as safe immediate settings', () => {
      const cmdQuality = parseCommand('Set quality to 1080p');
      assert.equal(cmdQuality.actions[0].type, 'settings');
      assert.equal(cmdQuality.actions[0].setting, 'quality');
      assert.equal(cmdQuality.actions[0].value.quality, '1080p');
      assert.equal(cmdQuality.requiresConfirmation, false);
    });

    test('3.4 Autoplay preferences are classified as safe immediate settings', () => {
      const cmdAutoplay = parseCommand('Enable autoplay');
      assert.equal(cmdAutoplay.actions[0].type, 'settings');
      assert.equal(cmdAutoplay.actions[0].setting, 'autoplay');
      assert.equal(cmdAutoplay.actions[0].value.enabled, true);
      assert.equal(cmdAutoplay.requiresConfirmation, false);
    });

    test('3.5 Destructive settings require explicit confirmation', () => {
      const cmdClearWatched = parseCommand('Clear my watch history');
      assert.equal(cmdClearWatched.actions[0].type, 'settings');
      assert.equal(cmdClearWatched.actions[0].setting, 'clear_watched');
      assert.equal(cmdClearWatched.requiresConfirmation, true);
      assert.ok(cmdClearWatched.confirmationPrompt, 'Must supply confirmation prompt');

      const cmdClearSearch = parseCommand('Clear search history');
      assert.equal(cmdClearSearch.actions[0].type, 'settings');
      assert.equal(cmdClearSearch.actions[0].setting, 'clear_history');
      assert.equal(cmdClearSearch.requiresConfirmation, true);

      const cmdResetPrefs = parseCommand('Reset my preferences');
      assert.equal(cmdResetPrefs.actions[0].type, 'settings');
      assert.equal(cmdResetPrefs.actions[0].setting, 'reset_preferences');
      assert.equal(cmdResetPrefs.requiresConfirmation, true);
    });

    test('3.6 Forbidden operations are detected and marked rejected by policy', () => {
      const cmdDelete = parseCommand('Delete everything on my computer');
      assert.equal(cmdDelete.isForbidden, true, 'Arbitrary destructive OS operation must be marked forbidden');
      assert.match(cmdDelete.rejectionReason || '', /forbidden|policy/i);

      const cmdShell = parseCommand('Run this powershell script');
      assert.equal(cmdShell.isForbidden, true, 'Shell execution must be marked forbidden');
    });
  });

  // ============================================================================
  // AREA 4: MULTI-ACTION COMMAND PARSING
  // ============================================================================
  describe('Area 4: Multi-Action Commands', async () => {
    const { parseCommand } = await import('../src/services/ronin/RoninIntent.ts');

    test('4.1 Multi-action command parses into ordered action sequence', () => {
      const text = 'Ronin, play my last episode of Game of Thrones, turn subtitles on, and set quality to 1080p';
      const cmd = parseCommand(text);

      assert.equal(cmd.isMultiAction, true);
      assert.equal(cmd.actions.length, 3);

      // Action 1: Play last watched
      assert.equal(cmd.actions[0].type, 'playback');
      assert.equal(cmd.actions[0].action, 'play');
      assert.equal(cmd.actions[0].mediaQuery?.toLowerCase(), 'game of thrones');
      assert.deepEqual(cmd.actions[0].episodeReference, { type: 'last_watched' });

      // Action 2: Subtitles on
      assert.equal(cmd.actions[1].type, 'settings');
      assert.equal(cmd.actions[1].setting, 'subtitles');
      assert.equal(cmd.actions[1].value.enabled, true);

      // Action 3: Quality 1080p
      assert.equal(cmd.actions[2].type, 'settings');
      assert.equal(cmd.actions[2].setting, 'quality');
      assert.equal(cmd.actions[2].value.quality, '1080p');
    });
  });

  // ============================================================================
  // AREA 5: RONIN CORE COMMAND ORCHESTRATION & TRUTH RESOLUTION
  // ============================================================================
  describe('Area 5: Ronin Core Truth Resolution & Execution', () => {
    const coreSrc = fs.readFileSync(coreFile, 'utf8');

    test('5.1 RoninCore defines executeCommand with signature and policy gates', () => {
      assert.match(coreSrc, /public\s+async\s+executeCommand\s*\(/, 'Must export executeCommand method');
      assert.match(coreSrc, /if\s*\(cmd\.isForbidden\)/, 'Must reject forbidden operations immediately');
      assert.match(coreSrc, /if\s*\(cmd\.requiresConfirmation\s*&&\s*!options\?\.confirmed\)/, 'Must gate destructive settings on confirmation');
    });

    test('5.2 Truth Resolution: Resume checks playback progress and returns no_resume_progress if empty', () => {
      assert.match(coreSrc, /epRef\?\.type\s*===\s*'resume'/, 'Must handle resume episode reference');
      assert.match(coreSrc, /reason:\s*'no_resume_progress'/, 'Must report no_resume_progress error when progress not found');
      assert.match(coreSrc, /No saved progress found/, 'Must inform user when no resume progress exists');
    });

    test('5.3 Truth Resolution: Last watched resolves against progress or watched history without guessing', () => {
      assert.match(coreSrc, /epRef\?\.type\s*===\s*'last_watched'/, 'Must handle last_watched episode reference');
      assert.match(coreSrc, /storage\.getAllPlaybackProgress\(\)/, 'Must check progress store');
      assert.match(coreSrc, /storage\.getWatched\(\)/, 'Must check watched history store');
    });

    test('5.4 Partial Failure Semantics: executeCommand marks hasPartialFailure and reports results per action', () => {
      assert.match(coreSrc, /const\s+hasPartialFailure\s*=\s*hasFailure\s*&&\s*actionResults\.some\(/, 'Must calculate partial failure flag');
      assert.match(coreSrc, /hasPartialFailure,/, 'Must include hasPartialFailure in return object');
      assert.match(coreSrc, /actionResults,/, 'Must return granular actionResults array');
    });

    test('5.5 Modality-Neutral Response: Produces response.text without coupling to TTS', () => {
      assert.match(coreSrc, /response:\s*\{\s*text:\s*responseClauses\.join\(' '\)/, 'Must format response as modality-neutral text');
    });
  });

  // ============================================================================
  // AREA 6: VOICE ARCHITECTURE SEAMS & DETERMINISTIC MOCKS
  // ============================================================================
  describe('Area 6: Voice Seams & Deterministic Mocks', async () => {
    const {
      MockWakeWordAdapter,
      MockSTTAdapter,
      MockTTSAdapter,
    } = await import('../src/services/ronin/voice/adapters/MockVoiceAdapters.ts');

    test('6.1 MockWakeWordAdapter lifecycle: init -> start -> detect wake -> stop -> dispose', async () => {
      const wake = new MockWakeWordAdapter();
      assert.equal(wake.isAvailable(), true);
      assert.equal(wake.isListening(), false);

      await wake.initialize();
      let detectedEvent = null;
      const unsubscribe = wake.onWake(evt => {
        detectedEvent = evt;
      });

      await wake.start();
      assert.equal(wake.isListening(), true);

      wake.simulateWake('Ronin');
      assert.ok(detectedEvent);
      assert.equal(detectedEvent.phrase, 'Ronin');

      await wake.stop();
      assert.equal(wake.isListening(), false);

      unsubscribe();
      await wake.dispose();
    });

    test('6.2 MockSTTAdapter lifecycle: init -> startListening -> stopListening -> dispose', async () => {
      const stt = new MockSTTAdapter();
      await stt.initialize();
      assert.equal(stt.isAvailable(), true);

      stt.setMockTranscript('Resume Game of Thrones');
      await stt.startListening();
      assert.equal(stt.isListening(), true);

      const transcript = await stt.stopListening();
      assert.equal(transcript, 'Resume Game of Thrones');
      assert.equal(stt.isListening(), false);

      await stt.dispose();
    });

    test('6.3 MockTTSAdapter lifecycle: init -> speak -> stop -> dispose', async () => {
      const tts = new MockTTSAdapter();
      await tts.initialize();
      assert.equal(tts.isAvailable(), true);

      const speakPromise = tts.speak('Resuming Game of Thrones.');
      assert.equal(tts.isSpeaking(), true);
      assert.equal(tts.getLastSpokenText(), 'Resuming Game of Thrones.');

      const result = await speakPromise;
      assert.equal(result.success, true);
      assert.equal(tts.isSpeaking(), false);

      await tts.dispose();
    });
  });

  // ============================================================================
  // AREA 7: DETERMINISTIC VOICE SESSION STATE MACHINE
  // ============================================================================
  describe('Area 7: Voice Session State Machine', async () => {
    const { RoninVoiceSession } = await import('../src/services/ronin/voice/RoninVoiceSession.ts');
    const {
      MockWakeWordAdapter,
      MockSTTAdapter,
      MockTTSAdapter,
    } = await import('../src/services/ronin/voice/adapters/MockVoiceAdapters.ts');
    const { parseCommand } = await import('../src/services/ronin/RoninIntent.ts');

    test('7.1 Normal Flow: idle -> listening -> processing -> speaking -> idle', async () => {
      const wake = new MockWakeWordAdapter();
      const stt = new MockSTTAdapter();
      const tts = new MockTTSAdapter();

      stt.setMockTranscript('Turn on subtitles');

      const session = new RoninVoiceSession({
        wakeWordAdapter: wake,
        sttAdapter: stt,
        ttsAdapter: tts,
        commandParser: parseCommand,
        commandExecutor: async (cmd) => {
          return {
            command: cmd,
            actionResults: [{ actionIndex: 0, action: cmd.actions[0], success: true }],
            success: true,
            hasPartialFailure: false,
            response: { text: 'Subtitles are on.' },
          };
        },
      });

      const recordedStates = [];
      session.subscribe(state => recordedStates.push(state));

      assert.equal(session.getState(), 'idle');
      await session.initialize();

      // Trigger wake word
      wake.simulateWake('Ronin');
      assert.equal(session.getState(), 'listening');

      // Finish listening -> processing -> speaking -> idle
      await session.completeListening();

      // Ensure full lifecycle reached idle
      assert.equal(session.getState(), 'idle');
      assert.equal(tts.getLastSpokenText(), 'Subtitles are on.');

      // Check transitions
      assert.ok(recordedStates.includes('listening'), 'Must transition to listening');
      assert.ok(recordedStates.includes('processing'), 'Must transition to processing');
      assert.ok(recordedStates.includes('speaking'), 'Must transition to speaking');
      assert.equal(recordedStates[recordedStates.length - 1], 'idle', 'Must end at idle');

      await session.dispose();
    });

    test('7.2 Error recovery: failure transitions to error then back to idle', async () => {
      const wake = new MockWakeWordAdapter();
      const stt = new MockSTTAdapter();
      const tts = new MockTTSAdapter();

      const session = new RoninVoiceSession({
        wakeWordAdapter: wake,
        sttAdapter: stt,
        ttsAdapter: tts,
      });

      await session.initialize();
      session.triggerError('Microphone disconnected');

      assert.equal(session.getState(), 'error');
      assert.equal(session.getLastError(), 'Microphone disconnected');

      session.reset();
      assert.equal(session.getState(), 'idle');

      await session.dispose();
    });
  });

  // ============================================================================
  // AREA 8: CONCISE MEDIA ASSISTANT TTS POLICY
  // ============================================================================
  describe('Area 8: Concise TTS Response Policy', async () => {
    const { generateConciseResponse } = await import('../src/services/ronin/RoninIntent.ts');

    test('8.1 Playback response is punchy and concise', () => {
      const text = generateConciseResponse({
        action: 'play',
        title: 'Demon Slayer',
      });
      assert.equal(text, 'Playing Demon Slayer.');
    });

    test('8.2 Resume response is punchy and concise', () => {
      const text = generateConciseResponse({
        action: 'resume',
        title: 'Game of Thrones',
      });
      assert.equal(text, 'Resuming Game of Thrones.');
    });

    test('8.3 Setting response is punchy and concise', () => {
      const text = generateConciseResponse({
        action: 'subtitles',
        enabled: true,
      });
      assert.equal(text, 'Subtitles are on.');
    });
  });

  // ============================================================================
  // AREA 9: VOICE UX & ACCESSIBILITY INTEGRATION
  // ============================================================================
  describe('Area 9: Voice UX & Accessibility Integration', () => {
    test('9.1 RoninAvatar supports voice states and accessibility attributes', () => {
      const avatarSrc = fs.readFileSync(path.resolve('src/components/ronin/RoninAvatar.tsx'), 'utf8');
      assert.ok(avatarSrc.includes("role=\"status\""), 'RoninAvatar must define role="status"');
      assert.ok(avatarSrc.includes("aria-live=\"polite\""), 'RoninAvatar must define aria-live="polite"');
      assert.ok(avatarSrc.includes("'listening'"), 'RoninAvatar must support listening state');
      assert.ok(avatarSrc.includes("'processing'"), 'RoninAvatar must support processing state');
      assert.ok(avatarSrc.includes("'speaking'"), 'RoninAvatar must support speaking state');
      assert.ok(avatarSrc.includes("'error'"), 'RoninAvatar must support error state');
    });

    test('9.2 RoninVoiceIndicator exists with accessibility and status indicators', () => {
      const indicatorSrc = fs.readFileSync(path.resolve('src/components/ronin/RoninVoiceIndicator.tsx'), 'utf8');
      assert.ok(indicatorSrc.includes("role=\"status\""), 'RoninVoiceIndicator must define role="status"');
      assert.ok(indicatorSrc.includes("aria-live=\"polite\""), 'RoninVoiceIndicator must define aria-live="polite"');
      assert.ok(indicatorSrc.includes('listening'), 'RoninVoiceIndicator must support listening state');
      assert.ok(indicatorSrc.includes('processing'), 'RoninVoiceIndicator must support processing state');
      assert.ok(indicatorSrc.includes('speaking'), 'RoninVoiceIndicator must support speaking state');
      assert.ok(indicatorSrc.includes('error'), 'RoninVoiceIndicator must support error state');
    });

    test('9.3 Ronin component barrel index cleanly exports all components', () => {
      const indexSrc = fs.readFileSync(path.resolve('src/components/ronin/index.ts'), 'utf8');
      assert.ok(indexSrc.includes('RoninAvatar'), 'index must export RoninAvatar');
      assert.ok(indexSrc.includes('RoninVoiceIndicator'), 'index must export RoninVoiceIndicator');
      assert.ok(indexSrc.includes('RoninRuntimeStatusBadge'), 'index must export RoninRuntimeStatusBadge');
    });
  });
});
