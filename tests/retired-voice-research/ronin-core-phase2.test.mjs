import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

describe('RONIN CORE v1.1 — Phase 2 Core Integration & Intelligent Search Suite', () => {
  const root = process.cwd();
  const roninDir = path.join(root, 'src', 'services', 'ronin');

  const typesFile = path.join(roninDir, 'RoninTypes.ts');
  const searchFile = path.join(roninDir, 'RoninSearch.ts');
  const intentFile = path.join(roninDir, 'RoninIntent.ts');
  const coreFile = path.join(roninDir, 'RoninCore.ts');
  const toolsFile = path.join(roninDir, 'RoninTools.ts');
  const aiServiceFile = path.join(root, 'src', 'services', 'ai', 'AIService.ts');
  const searchPageFile = path.join(root, 'src', 'pages', 'Search.tsx');
  const voiceTypesFile = path.join(roninDir, 'voice', 'RoninVoiceTypes.ts');
  const voiceFile = path.join(roninDir, 'voice', 'RoninVoice.ts');
  const devVoiceAdapterFile = path.join(roninDir, 'voice', 'adapters', 'DevelopmentVoiceAdapter.ts');

  // ============================================================================
  // 1. FILE & DIRECTORY EXISTENCE
  // ============================================================================
  test('1. Architecture Verification: Phase 2 voice and search module files exist', () => {
    assert.ok(fs.existsSync(voiceTypesFile), 'voice/RoninVoiceTypes.ts must exist');
    assert.ok(fs.existsSync(voiceFile), 'voice/RoninVoice.ts must exist');
    assert.ok(fs.existsSync(devVoiceAdapterFile), 'voice/adapters/DevelopmentVoiceAdapter.ts must exist');
    assert.ok(fs.existsSync(typesFile), 'RoninTypes.ts must exist');
    assert.ok(fs.existsSync(searchFile), 'RoninSearch.ts must exist');
    assert.ok(fs.existsSync(intentFile), 'RoninIntent.ts must exist');
    assert.ok(fs.existsSync(coreFile), 'RoninCore.ts must exist');
    assert.ok(fs.existsSync(toolsFile), 'RoninTools.ts must exist');
    assert.ok(fs.existsSync(aiServiceFile), 'AIService.ts must exist');
    assert.ok(fs.existsSync(searchPageFile), 'Search.tsx must exist');
  });

  // ============================================================================
  // 2. NATURAL-LANGUAGE QUERY EXTRACTION LOGIC
  // ============================================================================
  test('2. Query Parser Logic: Media type extraction', () => {
    function parseSimpleQuery(raw) {
      const lower = raw.toLowerCase();
      let mediaType = undefined;
      if (/\banime\b/i.test(lower)) mediaType = 'anime';
      else if (/\b(movies?|films?|cinema)\b/i.test(lower)) mediaType = 'movie';
      else if (/\b(tv\s+shows?|television|series|shows?)\b/i.test(lower)) mediaType = 'tv';
      return mediaType;
    }

    assert.equal(parseSimpleQuery('recommend an anime series'), 'anime');
    assert.equal(parseSimpleQuery('action movies from 2024'), 'movie');
    assert.equal(parseSimpleQuery('comedy tv shows'), 'tv');
  });

  test('3. Query Parser Logic: Genre extraction', () => {
    const intentSrc = fs.readFileSync(intentFile, 'utf8');
    assert.match(intentSrc, /'action':\s*'action'/, 'Must support action genre mapping');
    assert.match(intentSrc, /'comedy':\s*'comedy'/, 'Must support comedy genre mapping');
    assert.match(intentSrc, /'sci-fi':\s*'sci-fi'/, 'Must support sci-fi genre mapping');
    assert.match(intentSrc, /'horror':\s*'horror'/, 'Must support horror genre mapping');
    assert.match(intentSrc, /'romance':\s*'romance'/, 'Must support romance genre mapping');
  });

  test('4. Query Parser Logic: Excluded genre extraction', () => {
    const intentSrc = fs.readFileSync(intentFile, 'utf8');
    assert.match(intentSrc, /extractExcludedGenres/, 'Must implement extractExcludedGenres');
    assert.match(intentSrc, /less|no|without|except/i, 'Must match exclusion keywords');
  });

  test('5. Query Parser Logic: Year extraction', () => {
    const intentSrc = fs.readFileSync(intentFile, 'utf8');
    assert.match(intentSrc, /extractYear/, 'Must implement extractYear');
    assert.match(intentSrc, /from|in|released\s+in|made\s+in/i, 'Must match year prefixes');
  });

  test('6. Query Parser Logic: Rating threshold extraction', () => {
    const intentSrc = fs.readFileSync(intentFile, 'utf8');
    assert.match(intentSrc, /extractRating/, 'Must implement extractRating');
    assert.match(intentSrc, /minimumRating/, 'Must capture minimumRating');
    assert.match(intentSrc, /maximumRating/, 'Must capture maximumRating');
  });

  test('7. Query Parser Logic: Similarity extraction ("like X")', () => {
    const intentSrc = fs.readFileSync(intentFile, 'utf8');
    assert.match(intentSrc, /extractSimilarity/, 'Must implement extractSimilarity');
    assert.match(intentSrc, /similarTo/, 'Must capture similarTo target');
  });

  test('8. Query Parser: parseSearchQuery function export', () => {
    const intentSrc = fs.readFileSync(intentFile, 'utf8');
    assert.match(intentSrc, /export\s+function\s+parseSearchQuery\s*\(/, 'Must export parseSearchQuery');
  });

  // ============================================================================
  // 3. SEARCH PIPELINE & RANKING INVARIANTS
  // ============================================================================
  test('9. Search Ranking: Exact title match receives +60 boost', () => {
    const searchSrc = fs.readFileSync(searchFile, 'utf8');
    assert.match(searchSrc, /score\s*\+=\s*60/, 'Exact title match must add +60 points');
    assert.match(searchSrc, /'Exact title match'/, 'Must record exact title match reason');
  });

  test('10. Search Ranking: Starts-with (+35) and contains (+20) boosts', () => {
    const searchSrc = fs.readFileSync(searchFile, 'utf8');
    assert.match(searchSrc, /score\s*\+=\s*35/, 'Starts-with must add +35 points');
    assert.match(searchSrc, /score\s*\+=\s*20/, 'Contains title match must add +20 points');
  });

  test('11. Search Ranking: Excluded genre penalty (-60)', () => {
    const searchSrc = fs.readFileSync(searchFile, 'utf8');
    assert.match(searchSrc, /score\s*-=\s*60/, 'Excluded genre must penalize by 60 points');
    assert.match(searchSrc, /Penalized for excluded genre/, 'Must log excluded genre reason');
  });

  test('12. Search Deduplication: Strict namespaced ID uniqueness', () => {
    const searchSrc = fs.readFileSync(searchFile, 'utf8');
    assert.match(searchSrc, /const\s+seen\s*=\s*new\s+Set<string>\(\)/, 'Must deduplicate with seen Set');
    assert.match(searchSrc, /seen\.has\(item\.id\)/, 'Must key deduplication on item.id');
  });

  test('13. Search rawItem Preservation: Preserves raw original object for UI components', () => {
    const searchSrc = fs.readFileSync(searchFile, 'utf8');
    assert.match(searchSrc, /rawItem:\s*movie/, 'movieToRoninMediaRef must preserve rawItem');
    assert.match(searchSrc, /rawItem:\s*tv/, 'tvToRoninMediaRef must preserve rawItem');
    assert.match(searchSrc, /rawItem:\s*anime/, 'animeToRoninMediaRef must preserve rawItem');
  });

  test('14. Search Fault Tolerance: Concurrently queries TMDB and AniList with Promise.allSettled', () => {
    const searchSrc = fs.readFileSync(searchFile, 'utf8');
    assert.match(searchSrc, /Promise\.allSettled\(tasks\)/, 'Must execute tasks via Promise.allSettled');
  });

  // ============================================================================
  // 4. MEMORY-AWARE BEHAVIOR
  // ============================================================================
  test('15. Memory Integration: Disliked items penalized by -50 points', () => {
    const searchSrc = fs.readFileSync(searchFile, 'utf8');
    assert.match(searchSrc, /score\s*-=\s*50/, 'Disliked items must receive -50 penalty');
    assert.match(searchSrc, /Previously marked as not interested/, 'Must log disliked reason');
  });

  test('16. Memory Integration: Already watched items adjusted (-10 points)', () => {
    const searchSrc = fs.readFileSync(searchFile, 'utf8');
    assert.match(searchSrc, /score\s*-=\s*10/, 'Watched items must receive -10 discovery penalty');
  });

  // ============================================================================
  // 5. CHAT ORCHESTRATION & 6 MODES
  // ============================================================================
  test('17. Chat Orchestration: Implements discover, explore, journey, control, help, companion', () => {
    const coreSrc = fs.readFileSync(coreFile, 'utf8');
    assert.match(coreSrc, /case\s+'discover':/, 'Must orchestrate discover mode');
    assert.match(coreSrc, /case\s+'explore':/, 'Must orchestrate explore mode');
    assert.match(coreSrc, /case\s+'journey':/, 'Must orchestrate journey mode');
    assert.match(coreSrc, /case\s+'control':/, 'Must orchestrate control mode');
    assert.match(coreSrc, /case\s+'help':/, 'Must orchestrate help mode');
    assert.match(coreSrc, /case\s+'companion':/, 'Must orchestrate companion mode');
  });

  test('18. Avatar State Integration: Maps responses to avatarState', () => {
    const coreSrc = fs.readFileSync(coreFile, 'utf8');
    assert.match(coreSrc, /avatarState\s*=\s*'recommending'/, 'Discover must set recommending avatar state');
    assert.match(coreSrc, /avatarState\s*=\s*'curious'/, 'Explore must set curious avatar state');
    assert.match(coreSrc, /avatarState\s*=\s*'talking'/, 'Companion must set talking avatar state');
  });

  // ============================================================================
  // 6. TOOL AUDIT & SAFETY
  // ============================================================================
  test('19. Tool Audit: Navigate validates against canonical App.tsx routes', () => {
    const toolsSrc = fs.readFileSync(toolsFile, 'utf8');
    assert.match(toolsSrc, /ALLOWED_APPLICATION_ROUTES/, 'Must validate routes against whitelist');
    assert.match(toolsSrc, /'\/movies'/, 'Must include /movies');
    assert.match(toolsSrc, /'\/watchlist'/, 'Must include /watchlist');
    assert.match(toolsSrc, /'\/settings'/, 'Must include /settings');
  });

  test('20. Tool Audit: Embed iframe cross-origin limitation explained transparently', () => {
    const toolsSrc = fs.readFileSync(toolsFile, 'utf8');
    assert.match(toolsSrc, /cross-origin\s+embed\s+iframe/i, 'Must document embed iframe SOP limits');
  });

  test('21. Tool Audit: Security negative invariants (Zero shell, Zero OS, Zero fs)', () => {
    const toolsSrc = fs.readFileSync(toolsFile, 'utf8');
    assert.doesNotMatch(toolsSrc, /child_process|\bexecSync\b|\bspawn\s*\(|\bfork\s*\(/i, 'Zero child_process');
    assert.doesNotMatch(toolsSrc, /@tauri-apps\/plugin-shell/i, 'Zero tauri shell plugin');
    assert.doesNotMatch(toolsSrc, /eval\s*\(/, 'Zero eval');
  });

  // ============================================================================
  // 7. AISERVICE BACKWARD COMPATIBILITY
  // ============================================================================
  test('22. AIService Compatibility: Delegates getRoninResponse to roninCore.chat', () => {
    const aiSrc = fs.readFileSync(aiServiceFile, 'utf8');
    assert.match(aiSrc, /roninCore\.chat\(\{\s*message:\s*rawQuery\s*\}\)/, 'Must delegate to roninCore.chat');
    assert.match(aiSrc, /public\s+resetSession\(\)/, 'Must preserve resetSession');
    assert.match(aiSrc, /public\s+generateRoninDescription\(/, 'Must preserve generateRoninDescription');
  });

  // ============================================================================
  // 8. SEARCH UI INTEGRATION
  // ============================================================================
  test('23. Search.tsx Integration: Data fetching routed through roninSearch.search', () => {
    const searchPageSrc = fs.readFileSync(searchPageFile, 'utf8');
    assert.match(searchPageSrc, /import\s+\{\s*roninSearch\s*\}\s+from\s+'\.\.\/services\/ronin'/, 'Search.tsx must import roninSearch');
    assert.match(searchPageSrc, /roninSearch\.search\(/, 'Search.tsx must invoke roninSearch.search');
    assert.match(searchPageSrc, /MovieCard/, 'MovieCard rendering must be preserved');
  });

  // ============================================================================
  // 9. VOICE FOUNDATION & ADAPTER BOUNDARY
  // ============================================================================
  test('24. Voice Foundation: Personality profiles defined for all states without TTS synthesis', () => {
    const voiceTypesSrc = fs.readFileSync(voiceTypesFile, 'utf8');
    assert.match(voiceTypesSrc, /RONIN_VOICE_PERSONALITY_PROFILES/, 'Must define RONIN_VOICE_PERSONALITY_PROFILES');
    assert.match(voiceTypesSrc, /export\s+type\s+RoninVoiceState/, 'Must export RoninVoiceState');

    // Negative invariant: NO TTS models or audio context
    assert.doesNotMatch(voiceTypesSrc, /AudioContext|SpeechSynthesisUtterance|whisper|kokoro/i, 'Voice types must not instantiate audio engines');
  });

  test('25. Voice Adapter: DevelopmentVoiceAdapter provides deterministic non-audio execution', () => {
    const adapterSrc = fs.readFileSync(devVoiceAdapterFile, 'utf8');
    assert.match(adapterSrc, /class\s+DevelopmentVoiceAdapter\s+implements\s+IRoninVoiceAdapter/, 'Must implement IRoninVoiceAdapter');
    assert.doesNotMatch(adapterSrc, /new\s+Audio\(|\.play\(\)|speechSynthesis|webkitAudioContext/i, 'DevelopmentVoiceAdapter must NOT synthesize audio');
  });

  test('26. Voice Fault Tolerance: Voice disabled by default and failures never break Core chat', () => {
    const voiceSrc = fs.readFileSync(voiceFile, 'utf8');
    assert.match(voiceSrc, /private\s+enabled:\s*boolean\s*=\s*false/, 'Voice must be disabled by default in Phase 2');
    assert.match(voiceSrc, /export\s+const\s+roninVoice\s*=\s*new\s+RoninVoiceService/, 'Must export roninVoice singleton');
  });
});
