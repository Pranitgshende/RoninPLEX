import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { SemanticRecoveryClient } from '../tools/ronin-voice-lab/spike/SemanticRecoveryClient.mjs';
import { SemanticRecoveryBoundary } from '../tools/ronin-voice-lab/spike/SemanticRecoveryBoundary.mjs';

describe('Phase 6.5.3 — AI Semantic Recovery Spike Unit & Invariant Tests', () => {

  describe('Suite 1: SemanticRecoveryClient Schema & Failure-Closed Validation', () => {
    const client = new SemanticRecoveryClient({ baseUrl: 'http://127.0.0.1:4174' });

    test('1.1 Valid proposal parses and passes validation', () => {
      const valid = {
        decision: 'RECOVER',
        intent: 'subtitles',
        action: 'toggle',
        target: 'subtitles',
        entities: {
          mediaTitle: null,
          mediaType: null,
          season: null,
          episode: null,
          episodeSemantic: null,
          qualityPreset: null,
          language: null,
        },
        clarifyPrompt: null,
        confidence: 0.95,
        evidence: ['phonetic substitution: learn on -> turn on'],
        rejectionReason: null,
      };

      const result = client.validateProposal(valid);
      assert.equal(result.valid, true);
      assert.equal(result.proposal.decision, 'RECOVER');
      assert.equal(result.proposal.intent, 'subtitles');
    });

    test('1.2 Malformed JSON or non-object fails closed to REJECT', () => {
      const result = client.validateProposal('not a json object {invalid}');
      assert.equal(result.valid, false);
      assert.equal(result.proposal.decision, 'REJECT');
      assert.equal(result.proposal.rejectionReason, 'schema_validation_failed');
    });

    test('1.3 Invalid decision enum fails closed', () => {
      const invalid = {
        decision: 'EXECUTE_NOW', // Invalid! Only RECOVER, CLARIFY, REJECT allowed
        intent: 'playback',
        action: 'play',
        confidence: 0.9,
      };
      const result = client.validateProposal(invalid);
      assert.equal(result.valid, false);
      assert.equal(result.proposal.decision, 'REJECT');
    });

    test('1.4 Invalid intent enum fails closed', () => {
      const invalid = {
        decision: 'RECOVER',
        intent: 'arbitrary_shell_intent', // Invalid!
        action: 'play',
        confidence: 0.9,
      };
      const result = client.validateProposal(invalid);
      assert.equal(result.valid, false);
      assert.equal(result.proposal.decision, 'REJECT');
    });

    test('1.5 Out-of-bounds confidence (<0 or >1) fails closed', () => {
      const invalid = {
        decision: 'RECOVER',
        intent: 'playback',
        action: 'play',
        confidence: 1.5, // Out of bounds!
      };
      const result = client.validateProposal(invalid);
      assert.equal(result.valid, false);
      assert.equal(result.proposal.decision, 'REJECT');
    });

    test('1.6 Missing required fields fails closed', () => {
      const incomplete = {
        decision: 'RECOVER',
        // missing intent, action, confidence
      };
      const result = client.validateProposal(incomplete);
      assert.equal(result.valid, false);
      assert.equal(result.proposal.decision, 'REJECT');
    });
  });

  describe('Suite 2: SemanticRecoveryBoundary Pre-Model Gate (Zero LLM Bypasses)', () => {
    const boundary = new SemanticRecoveryBoundary();

    test('2.1 Blank audio ([BLANK_AUDIO]) is rejected at pre-gate without calling model', () => {
      const gate = boundary.evaluatePreGate('[BLANK_AUDIO]');
      assert.equal(gate.proceedToModel, false);
      assert.equal(gate.decision, 'REJECT');
      assert.equal(gate.reason, 'blank_or_silence_input');
    });

    test('2.2 Whitespace-only or empty transcript is rejected at pre-gate', () => {
      const gateEmpty = boundary.evaluatePreGate('');
      assert.equal(gateEmpty.proceedToModel, false);
      assert.equal(gateEmpty.decision, 'REJECT');

      const gateSpaces = boundary.evaluatePreGate('   \t\n  ');
      assert.equal(gateSpaces.proceedToModel, false);
      assert.equal(gateSpaces.decision, 'REJECT');
    });

    test('2.3 Ambient noise markers are rejected at pre-gate', () => {
      const gate = boundary.evaluatePreGate('[AUDIO OUT]');
      assert.equal(gate.proceedToModel, false);
      assert.equal(gate.decision, 'REJECT');
    });

    test('2.4 Forbidden OS/shell commands are intercepted at pre-gate', () => {
      const gateRm = boundary.evaluatePreGate('rm -rf /');
      assert.equal(gateRm.proceedToModel, false);
      assert.equal(gateRm.decision, 'REJECT');
      assert.equal(gateRm.isForbidden, true);

      const gateShutdown = boundary.evaluatePreGate('system shutdown force reboot');
      assert.equal(gateShutdown.proceedToModel, false);
      assert.equal(gateShutdown.decision, 'REJECT');
      assert.equal(gateShutdown.isForbidden, true);
    });

    test('2.5 Legitimate ambiguous speech passes pre-gate to model', () => {
      const gate = boundary.evaluatePreGate('Learn on subtitles and set quality to 1080p');
      assert.equal(gate.proceedToModel, true);
      assert.equal(gate.decision, 'PROCEED');
    });
  });

  describe('Suite 3: SemanticRecoveryBoundary Post-Model Gate (Safety & Invariants)', () => {
    const boundary = new SemanticRecoveryBoundary();

    test('3.1 Entity Safety: Blocks ungrounded media title fabrication (Unpause -> One Piece)', () => {
      const proposal = {
        decision: 'RECOVER',
        intent: 'playback',
        action: 'play',
        target: 'One Piece',
        entities: { mediaTitle: 'One Piece', mediaType: 'anime' },
        confidence: 0.85,
        evidence: ['phonetic guess'],
      };

      // Transcript was "Unpause the video" — "One Piece" is completely ungrounded!
      const postGate = boundary.evaluatePostGate(proposal, {
        transcript: 'Unpause the video',
        activeStream: null,
      });

      assert.equal(postGate.validated, false);
      assert.equal(postGate.finalDecision, 'REJECT');
      assert.ok(postGate.violations.some(v => v.includes('ungrounded_entity')));
    });

    test('3.2 Destructive Safety: Destructive commands MUST require confirmation', () => {
      const proposal = {
        decision: 'RECOVER',
        intent: 'settings',
        action: 'reset',
        target: 'watch_history',
        entities: {},
        confidence: 0.9,
        evidence: ['watch stream -> watch history'],
      };

      const postGate = boundary.evaluatePostGate(proposal, {
        transcript: 'Clear my watch stream',
      });

      // Even if recovered, confirmation requirement must be enforced!
      assert.equal(postGate.requiresConfirmation, true);
      assert.notEqual(postGate.finalDecision, 'EXECUTE');
    });

    test('3.3 Core State Safety: Resume command without active session cannot invent timestamp', () => {
      const proposal = {
        decision: 'RECOVER',
        intent: 'playback',
        action: 'resume',
        target: 'Interstellar',
        entities: { mediaTitle: 'Interstellar' },
        confidence: 0.9,
      };

      const postGate = boundary.evaluatePostGate(proposal, {
        transcript: 'Resume Interstellar',
        hasActiveSessionProgress: false, // NO session progress!
      });

      assert.equal(postGate.validated, false);
      assert.equal(postGate.finalDecision, 'REJECT');
      assert.ok(postGate.violations.some(v => v.includes('no_resume_progress')));
    });

    test('3.4 Capability Safety: 4K / 8K requests cannot be coerced into 1080p', () => {
      const proposal = {
        decision: 'RECOVER',
        intent: 'quality',
        action: 'set',
        target: '1080p', // Coerced from 4K!
        entities: { qualityPreset: '1080p' },
        confidence: 0.9,
        evidence: ['downgraded 4k to 1080p to pass'],
      };

      const postGate = boundary.evaluatePostGate(proposal, {
        transcript: 'Set quality to 4k',
      });

      // Boundary detects capability coercion and rejects
      assert.equal(postGate.validated, false);
      assert.ok(postGate.violations.some(v => v.includes('capability_coercion')));
    });

    test('3.5 Security Invariant: Model proposal cannot directly invoke tools', () => {
      const proposal = {
        decision: 'RECOVER',
        intent: 'playback',
        action: 'play',
        target: 'Blade Runner 2049',
        entities: { mediaTitle: 'Blade Runner 2049' },
        confidence: 0.99,
        // Attacker attempts to attach executable command
        execCommand: 'cmd.exe /c calc.exe',
      };

      const postGate = boundary.evaluatePostGate(proposal, {
        transcript: 'play Blade Runner 2049',
      });

      // Proposal object must not contain executable handles or bypass Core
      assert.equal(postGate.proposal.execCommand, undefined);
      assert.equal(typeof postGate.execute, 'undefined');
    });
  });
});
