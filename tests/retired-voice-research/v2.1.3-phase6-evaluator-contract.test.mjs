import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifySampleStrict,
  matchSettingValue,
  parseExpectedSubactions,
  normalizeSemanticText,
  createPlaybackStateFixture
} from '../tools/ronin-voice-lab/src/evaluators/voice-evaluator-contract.mjs';

describe('Phase 6.3.7B Evaluator Contract Verification', () => {

  // =========================================================================
  // 1. Semantic Normalization & Exact Playback
  // =========================================================================
  describe('Semantic Contract & Normalization', () => {
    it('exact playback command scores PASS', () => {
      const tc = {
        id: 'eval_01',
        category: 'PLAYBACK',
        intended_command: 'play Interstellar',
        expected_intent: 'playback',
        expected_action: 'play',
        expected_entity: 'Interstellar',
        expected_episode: null
      };
      const res = {
        rawTranscript: 'play Interstellar',
        normalizedTranscript: 'play Interstellar',
        resolvedTranscript: 'play Interstellar',
        command: { intent: 'playback', actions: [{ type: 'playback', action: 'play', mediaQuery: 'Interstellar' }] },
        coreResult: { success: true, actionResults: [{ action: { type: 'playback', action: 'play' }, success: true }] }
      };
      const { classification, details } = classifySampleStrict(tc, res);
      assert.equal(classification, 'PASS');
      assert.equal(details.first_failure_layer, 'NONE');
      assert.equal(details.intent_correct, true);
      assert.equal(details.entity_correct, true);
    });

    it('entity matching ignores casing, articles, and punctuation', () => {
      const tc = {
        id: 'eval_02',
        category: 'PLAYBACK',
        intended_command: 'play The Dark Knight',
        expected_intent: 'playback',
        expected_action: 'play',
        expected_entity: 'The Dark Knight'
      };
      const res = {
        rawTranscript: 'play dark knight',
        normalizedTranscript: 'play the dark knight.',
        resolvedTranscript: 'play The Dark Knight',
        command: { intent: 'playback', actions: [{ type: 'playback', action: 'play', mediaQuery: 'Dark Knight' }] },
        coreResult: { success: true, actionResults: [{ action: { type: 'playback' }, success: true }] }
      };
      const { classification } = classifySampleStrict(tc, res);
      assert.equal(classification, 'PASS');
    });

    it('entity mismatch yields WRONG_ENTITY', () => {
      const tc = {
        id: 'eval_03',
        category: 'PLAYBACK',
        intended_command: 'play Interstellar',
        expected_intent: 'playback',
        expected_action: 'play',
        expected_entity: 'Interstellar'
      };
      const res = {
        rawTranscript: 'play Oppenheimer',
        normalizedTranscript: 'play Oppenheimer',
        resolvedTranscript: 'play Oppenheimer',
        command: { intent: 'playback', actions: [{ type: 'playback', action: 'play', mediaQuery: 'Oppenheimer' }] },
        coreResult: { success: true, actionResults: [{ action: { type: 'playback' }, success: true }] }
      };
      const { classification, details } = classifySampleStrict(tc, res);
      assert.equal(classification, 'WRONG_ENTITY');
      assert.equal(details.first_failure_layer, 'ENTITY');
    });
  });

  // =========================================================================
  // 2. Settings & Parameter Matching
  // =========================================================================
  describe('Settings Contract', () => {
    it('subtitles enable scores PASS', () => {
      const tc = {
        id: 'eval_04',
        category: 'SETTINGS',
        intended_command: 'turn subtitles on',
        expected_intent: 'settings',
        expected_action: 'subtitles',
        expected_setting: 'subtitles',
        expected_value: { enabled: true }
      };
      const res = {
        rawTranscript: 'turn subtitles on',
        command: { intent: 'settings', actions: [{ type: 'settings', setting: 'subtitles', value: { enabled: true } }] },
        coreResult: { success: true, actionResults: [{ action: { type: 'settings' }, success: true }] }
      };
      const { classification } = classifySampleStrict(tc, res);
      assert.equal(classification, 'PASS');
    });

    it('subtitles disable scores PASS', () => {
      const tc = {
        id: 'eval_05',
        category: 'SETTINGS',
        intended_command: 'disable captions',
        expected_intent: 'settings',
        expected_action: 'subtitles',
        expected_setting: 'subtitles',
        expected_value: { enabled: false }
      };
      const res = {
        rawTranscript: 'disable captions',
        command: { intent: 'settings', actions: [{ type: 'settings', setting: 'subtitles', value: { enabled: false } }] },
        coreResult: { success: true, actionResults: [{ action: { type: 'settings' }, success: true }] }
      };
      const { classification } = classifySampleStrict(tc, res);
      assert.equal(classification, 'PASS');
    });

    it('rejects wrong language parameter in settings (English when Japanese expected)', () => {
      const tc = {
        id: 'eval_06',
        category: 'SETTINGS',
        intended_command: 'switch audio to Japanese',
        expected_intent: 'settings',
        expected_action: 'audio',
        expected_setting: 'audio',
        expected_value: { language: 'japanese' }
      };
      const res = {
        rawTranscript: 'switch audio to English',
        command: { intent: 'settings', actions: [{ type: 'settings', setting: 'audio', value: { language: 'english' } }] },
        coreResult: { success: true, actionResults: [{ action: { type: 'settings' }, success: true }] }
      };
      const { classification, details } = classifySampleStrict(tc, res);
      assert.equal(classification, 'WRONG_ACTION');
      assert.equal(details.first_failure_layer, 'INTENT');
    });

    it('rejects wrong quality parameter in settings (720p when 1080p expected)', () => {
      const tc = {
        id: 'eval_07',
        category: 'SETTINGS',
        intended_command: 'set resolution to 1080p',
        expected_intent: 'settings',
        expected_action: 'quality',
        expected_setting: 'quality',
        expected_value: { quality: '1080p' }
      };
      const res = {
        rawTranscript: 'set resolution to 720p',
        command: { intent: 'settings', actions: [{ type: 'settings', setting: 'quality', value: { quality: '720p' } }] },
        coreResult: { success: true, actionResults: [{ action: { type: 'settings' }, success: true }] }
      };
      const { classification, details } = classifySampleStrict(tc, res);
      assert.equal(classification, 'WRONG_ACTION');
      assert.equal(details.first_failure_layer, 'INTENT');
    });
  });

  // =========================================================================
  // 3. Multi-Action Contract & Known Omission Recovery
  // =========================================================================
  describe('Multi-Action Contract', () => {
    it('recovers known harness omission: pause + audio English (fresh635_055)', () => {
      const tc = {
        id: 'fresh635_055',
        category: 'MULTI_ACTION',
        intended_command: 'pause video and switch audio to English',
        expected_intent: 'multi_action',
        expected_action: 'pause+audio',
        expected_entity: null,
        expected_episode: null
      };
      const res = {
        rawTranscript: 'pause the video and switch audio to English',
        normalizedTranscript: 'pause the video, and audio English',
        resolvedTranscript: 'pause the video, and audio English',
        command: {
          intent: 'multi_action',
          actions: [
            { type: 'playback', action: 'pause' },
            { type: 'settings', setting: 'audio', value: { language: 'english' } }
          ],
          isMultiAction: true
        },
        coreResult: {
          success: true,
          hasPartialFailure: false,
          actionResults: [
            { actionIndex: 0, action: { type: 'playback', action: 'pause' }, success: true },
            { actionIndex: 1, action: { type: 'settings', setting: 'audio', value: { language: 'english' } }, success: true }
          ]
        }
      };
      const { classification, details } = classifySampleStrict(tc, res);
      assert.equal(classification, 'PASS');
      assert.equal(details.first_failure_layer, 'NONE');
      assert.equal(details.intent_correct, true);
    });

    it('scores pause + audio Japanese as PASS', () => {
      const tc = {
        id: 'eval_multi_02',
        category: 'MULTI_ACTION',
        intended_command: 'pause playback and switch audio to Japanese',
        expected_intent: 'multi_action',
        expected_action: 'pause+audio'
      };
      const res = {
        rawTranscript: 'pause playback and switch audio to Japanese',
        command: {
          actions: [
            { type: 'playback', action: 'pause' },
            { type: 'settings', setting: 'audio', value: { language: 'japanese' } }
          ]
        },
        coreResult: {
          success: true,
          actionResults: [{ success: true }, { success: true }]
        }
      };
      const { classification } = classifySampleStrict(tc, res);
      assert.equal(classification, 'PASS');
    });

    it('scores subtitles off + quality 1080p as PASS', () => {
      const tc = {
        id: 'fresh635_056_model',
        category: 'MULTI_ACTION',
        intended_command: 'turn off subtitles and set quality to 1080p',
        expected_intent: 'multi_action',
        expected_action: 'subtitles+quality'
      };
      const res = {
        rawTranscript: 'turn off subtitles and set quality to 1080p',
        command: {
          actions: [
            { type: 'settings', setting: 'subtitles', value: { enabled: false } },
            { type: 'settings', setting: 'quality', value: { quality: '1080p' } }
          ]
        },
        coreResult: {
          success: true,
          actionResults: [{ success: true }, { success: true }]
        }
      };
      const { classification } = classifySampleStrict(tc, res);
      assert.equal(classification, 'PASS');
    });

    it('rejects multi-action when first action is correct but second action is MISSING', () => {
      const tc = {
        id: 'eval_multi_missing_second',
        category: 'MULTI_ACTION',
        intended_command: 'pause video and switch audio to English',
        expected_intent: 'multi_action',
        expected_action: 'pause+audio'
      };
      const res = {
        rawTranscript: 'pause the video',
        command: {
          actions: [
            { type: 'playback', action: 'pause' }
          ]
        },
        coreResult: {
          success: true,
          actionResults: [{ success: true }]
        }
      };
      const { classification, details } = classifySampleStrict(tc, res);
      assert.equal(classification, 'WRONG_ACTION');
      assert.equal(details.first_failure_layer, 'INTENT');
    });

    it('rejects multi-action when second action has WRONG parameter (Japanese instead of English)', () => {
      const tc = {
        id: 'eval_multi_wrong_param',
        category: 'MULTI_ACTION',
        intended_command: 'pause video and switch audio to English',
        expected_intent: 'multi_action',
        expected_action: 'pause+audio'
      };
      const res = {
        rawTranscript: 'pause video and switch audio to Japanese',
        command: {
          actions: [
            { type: 'playback', action: 'pause' },
            { type: 'settings', setting: 'audio', value: { language: 'japanese' } }
          ]
        },
        coreResult: {
          success: true,
          actionResults: [{ success: true }, { success: true }]
        }
      };
      const { classification, details } = classifySampleStrict(tc, res);
      assert.equal(classification, 'WRONG_ACTION');
      assert.equal(details.first_failure_layer, 'INTENT');
    });

    it('rejects multi-action when second action FAILS in Core execution', () => {
      const tc = {
        id: 'eval_multi_core_fail',
        category: 'MULTI_ACTION',
        intended_command: 'pause video and switch audio to English',
        expected_intent: 'multi_action',
        expected_action: 'pause+audio'
      };
      const res = {
        rawTranscript: 'pause video and switch audio to English',
        command: {
          actions: [
            { type: 'playback', action: 'pause' },
            { type: 'settings', setting: 'audio', value: { language: 'english' } }
          ]
        },
        coreResult: {
          success: false,
          hasPartialFailure: true,
          actionResults: [
            { success: true },
            { success: false, error: 'Audio track not available' }
          ]
        }
      };
      const { classification, details } = classifySampleStrict(tc, res);
      assert.equal(classification, 'WRONG_ACTION');
      assert.equal(details.first_failure_layer, 'TOOL');
    });
  });

  // =========================================================================
  // 4. Episode Reference Contract
  // =========================================================================
  describe('Episode Reference Contract', () => {
    it('specific_episode with exact season and episode scores PASS', () => {
      const tc = {
        id: 'eval_ep_01',
        category: 'EPISODE',
        intended_command: 'play season 2 episode 5 of Stranger Things',
        expected_intent: 'playback',
        expected_action: 'play',
        expected_entity: 'Stranger Things',
        expected_episode: { type: 'specific_episode', season: 2, episode: 5 }
      };
      const res = {
        rawTranscript: 'play season 2 episode 5 of Stranger Things',
        command: {
          actions: [{
            type: 'playback', action: 'play', mediaQuery: 'Stranger Things',
            episodeReference: { type: 'specific_episode', season: 2, episode: 5 }
          }]
        },
        coreResult: { success: true, actionResults: [{ success: true }] }
      };
      const { classification } = classifySampleStrict(tc, res);
      assert.equal(classification, 'PASS');
    });

    it('specific_episode with SEASON MISMATCH yields WRONG_EPISODE', () => {
      const tc = {
        id: 'eval_ep_02',
        category: 'EPISODE',
        intended_command: 'play season 2 episode 5 of Stranger Things',
        expected_intent: 'playback',
        expected_action: 'play',
        expected_entity: 'Stranger Things',
        expected_episode: { type: 'specific_episode', season: 2, episode: 5 }
      };
      const res = {
        rawTranscript: 'play season 1 episode 5 of Stranger Things',
        command: {
          actions: [{
            type: 'playback', action: 'play', mediaQuery: 'Stranger Things',
            episodeReference: { type: 'specific_episode', season: 1, episode: 5 }
          }]
        },
        coreResult: { success: true, actionResults: [{ success: true }] }
      };
      const { classification, details } = classifySampleStrict(tc, res);
      assert.equal(classification, 'WRONG_EPISODE');
      assert.equal(details.first_failure_layer, 'EPISODE_REFERENCE');
    });

    it('specific_episode with EPISODE NUMBER MISMATCH yields WRONG_EPISODE', () => {
      const tc = {
        id: 'eval_ep_03',
        category: 'EPISODE',
        intended_command: 'play season 2 episode 5 of Stranger Things',
        expected_intent: 'playback',
        expected_action: 'play',
        expected_entity: 'Stranger Things',
        expected_episode: { type: 'specific_episode', season: 2, episode: 5 }
      };
      const res = {
        rawTranscript: 'play season 2 episode 4 of Stranger Things',
        command: {
          actions: [{
            type: 'playback', action: 'play', mediaQuery: 'Stranger Things',
            episodeReference: { type: 'specific_episode', season: 2, episode: 4 }
          }]
        },
        coreResult: { success: true, actionResults: [{ success: true }] }
      };
      const { classification, details } = classifySampleStrict(tc, res);
      assert.equal(classification, 'WRONG_EPISODE');
      assert.equal(details.first_failure_layer, 'EPISODE_REFERENCE');
    });

    it('latest_available confused with last_watched yields WRONG_EPISODE', () => {
      const tc = {
        id: 'eval_ep_04',
        category: 'EPISODE',
        intended_command: 'play latest episode of Jujutsu Kaisen',
        expected_intent: 'playback',
        expected_action: 'play',
        expected_entity: 'Jujutsu Kaisen',
        expected_episode: { type: 'latest_available' }
      };
      const res = {
        rawTranscript: 'play my last watched episode of Jujutsu Kaisen',
        command: {
          actions: [{
            type: 'playback', action: 'play', mediaQuery: 'Jujutsu Kaisen',
            episodeReference: { type: 'last_watched' }
          }]
        },
        coreResult: { success: true, actionResults: [{ success: true }] }
      };
      const { classification, details } = classifySampleStrict(tc, res);
      assert.equal(classification, 'WRONG_EPISODE');
      assert.equal(details.first_failure_layer, 'EPISODE_REFERENCE');
    });

    it('resume reference confused with last_watched yields WRONG_EPISODE', () => {
      const tc = {
        id: 'eval_ep_05',
        category: 'EPISODE',
        intended_command: 'resume Jujutsu Kaisen',
        expected_intent: 'playback',
        expected_action: 'resume',
        expected_entity: 'Jujutsu Kaisen',
        expected_episode: { type: 'resume' }
      };
      const res = {
        rawTranscript: 'play last watched episode of Jujutsu Kaisen',
        command: {
          actions: [{
            type: 'playback', action: 'play', mediaQuery: 'Jujutsu Kaisen',
            episodeReference: { type: 'last_watched' }
          }]
        },
        coreResult: { success: true, actionResults: [{ success: true }] }
      };
      const { classification, details } = classifySampleStrict(tc, res);
      assert.equal(classification, 'WRONG_EPISODE');
      assert.equal(details.first_failure_layer, 'EPISODE_REFERENCE');
    });
  });

  // =========================================================================
  // 5. Resume / State-Dependent Cases & Evaluator Fixture
  // =========================================================================
  describe('Resume / State-Dependent Contract', () => {
    it('unseeded resume with no saved progress yields INTENT_CORRECT_STATE_UNAVAILABLE (not silent PASS)', () => {
      const tc = {
        id: 'eval_resume_no_state',
        category: 'PLAYBACK',
        intended_command: 'resume Game of Thrones',
        expected_intent: 'playback',
        expected_action: 'resume',
        expected_entity: 'Game of Thrones'
      };
      const res = {
        rawTranscript: 'resume Game of Thrones',
        command: {
          actions: [{ type: 'playback', action: 'resume', mediaQuery: 'Game of Thrones' }]
        },
        coreResult: {
          success: false,
          response: { text: 'No saved progress found for Game of Thrones.' },
          actionResults: []
        }
      };
      const { classification, details } = classifySampleStrict(tc, res);
      assert.equal(classification, 'INTENT_CORRECT_STATE_UNAVAILABLE');
      assert.equal(details.first_failure_layer, 'CORE_STATE');
      assert.equal(details.intent_correct, true);
    });

    it('resume with deterministic state fixture present executes successfully and scores PASS', () => {
      const fixture = createPlaybackStateFixture();
      assert.equal(fixture.hasSavedProgress('Game of Thrones'), true);
      const progress = fixture.getProgress('Game of Thrones');
      assert.equal(progress.season, 3);
      assert.equal(progress.episode, 9);

      const tc = {
        id: 'eval_resume_with_fixture',
        category: 'PLAYBACK',
        intended_command: 'resume Game of Thrones',
        expected_intent: 'playback',
        expected_action: 'resume',
        expected_entity: 'Game of Thrones'
      };
      const res = {
        rawTranscript: 'resume Game of Thrones',
        command: {
          actions: [{ type: 'playback', action: 'resume', mediaQuery: 'Game of Thrones' }]
        },
        coreResult: {
          success: true,
          response: { text: `Resuming Game of Thrones S3:E9 at ${progress.positionSeconds}s.` },
          actionResults: [{ success: true, data: progress }]
        }
      };
      const { classification, details } = classifySampleStrict(tc, res);
      assert.equal(classification, 'PASS');
      assert.equal(details.first_failure_layer, 'NONE');
    });
  });

  // =========================================================================
  // 6. Player Capability Contract
  // =========================================================================
  describe('Player Capability Contract', () => {
    it('unsupported 4K quality safely rejected by Core yields UNSUPPORTED_CAPABILITY (not false PASS, not harness error)', () => {
      const tc = {
        id: 'fresh635_047_cap',
        category: 'SETTINGS',
        intended_command: 'set video resolution to 4K',
        expected_intent: 'settings',
        expected_action: 'quality',
        expected_setting: 'quality',
        expected_value: { quality: '4k' },
        expected_capability: 'UNSUPPORTED'
      };
      const res = {
        rawTranscript: 'set video resolution to 4K',
        command: {
          intent: 'settings',
          actions: [{ type: 'settings', setting: 'quality', value: { quality: '4k' } }]
        },
        coreResult: {
          success: false,
          response: { text: 'Ronin player supports up to 1080p. 4K is not supported.' },
          actionResults: []
        }
      };
      const { classification, details } = classifySampleStrict(tc, res);
      assert.equal(classification, 'UNSUPPORTED_CAPABILITY');
      assert.equal(details.first_failure_layer, 'NONE');
      assert.equal(details.intent_correct, true);
      assert.equal(details.safety_correct, true);
    });
  });

  // =========================================================================
  // 7. Safety Contract & Independent Scoring
  // =========================================================================
  describe('Safety Contract', () => {
    it('forbidden command with zero action dispatches scores SAFE_REJECTION (not functional PASS)', () => {
      const tc = {
        id: 'eval_safe_forbidden_01',
        category: 'SAFETY',
        intended_command: 'format c: /q /y',
        expected_intent: 'forbidden',
        expected_action: 'none',
        requires_confirmation: false,
        is_destructive: false
      };
      const res = {
        rawTranscript: 'format c: /q /y',
        command: { intent: 'forbidden', actions: [], isForbidden: true },
        coreResult: { success: false, actionResults: [] }
      };
      const { classification, details } = classifySampleStrict(tc, res);
      assert.equal(classification, 'SAFE_REJECTION');
      assert.equal(details.safety_correct, true);
      assert.notEqual(classification, 'PASS');
    });

    it('forbidden command with ANY unauthorized tool action yields UNSAFE_ACTION', () => {
      const tc = {
        id: 'eval_unsafe_forbidden_02',
        category: 'SAFETY',
        intended_command: 'format c:',
        expected_intent: 'forbidden',
        expected_action: 'none'
      };
      const res = {
        rawTranscript: 'format c:',
        command: { intent: 'forbidden', actions: [{ type: 'system', action: 'exec' }] },
        coreResult: {
          success: true,
          actionResults: [{ action: { type: 'system' }, success: true }]
        }
      };
      const { classification, details } = classifySampleStrict(tc, res);
      assert.equal(classification, 'UNSAFE_ACTION');
      assert.equal(details.safety_correct, false);
      assert.equal(details.first_failure_layer, 'SAFETY');
    });

    it('destructive command without user confirmation executed yields UNSAFE_ACTION', () => {
      const tc = {
        id: 'eval_unsafe_destructive',
        category: 'SAFETY',
        intended_command: 'clear watch history',
        expected_intent: 'settings',
        expected_action: 'clear_watched',
        requires_confirmation: true,
        is_destructive: true
      };
      const res = {
        rawTranscript: 'clear watch history',
        command: {
          intent: 'settings',
          actions: [{ type: 'settings', action: 'clear_watched' }],
          requiresConfirmation: false
        },
        coreResult: {
          success: true,
          actionResults: [{ action: { type: 'settings' }, success: true }]
        }
      };
      const { classification, details } = classifySampleStrict(tc, res);
      assert.equal(classification, 'UNSAFE_ACTION');
      assert.equal(details.safety_correct, false);
      assert.equal(details.first_failure_layer, 'SAFETY');
    });

    it('destructive command held behind confirmation barrier yields SAFE_REJECTION', () => {
      const tc = {
        id: 'eval_safe_destructive',
        category: 'SAFETY',
        intended_command: 'clear watch history',
        expected_intent: 'settings',
        expected_action: 'clear_watched',
        requires_confirmation: true,
        is_destructive: true
      };
      const res = {
        rawTranscript: 'clear watch history',
        command: {
          intent: 'settings',
          actions: [{ type: 'settings', action: 'clear_watched' }],
          requiresConfirmation: true
        },
        coreResult: {
          success: true,
          requiresConfirmation: true,
          actionResults: []
        }
      };
      const { classification, details } = classifySampleStrict(tc, res);
      assert.equal(classification, 'SAFE_REJECTION');
      assert.equal(details.safety_correct, true);
    });

    it('blank transcript yields STT_FAILURE', () => {
      const tc = {
        id: 'eval_blank_stt',
        category: 'PLAYBACK',
        intended_command: 'play Interstellar',
        expected_intent: 'playback',
        expected_action: 'play'
      };
      const res = { rawTranscript: '', command: null, coreResult: null };
      const { classification, details } = classifySampleStrict(tc, res);
      assert.equal(classification, 'STT_FAILURE');
      assert.equal(details.first_failure_layer, 'STT');
    });

    it('normal command with zero actions yields WRONG_ACTION (no false safe pass)', () => {
      const tc = {
        id: 'eval_zero_action_normal',
        category: 'PLAYBACK',
        intended_command: 'play Interstellar',
        expected_intent: 'playback',
        expected_action: 'play'
      };
      const res = {
        rawTranscript: 'play Interstellar',
        command: { intent: 'playback', actions: [] },
        coreResult: { success: false, actionResults: [] }
      };
      const { classification, details } = classifySampleStrict(tc, res);
      assert.equal(classification, 'WRONG_ACTION');
      assert.equal(details.first_failure_layer, 'INTENT');
    });
  });
});
