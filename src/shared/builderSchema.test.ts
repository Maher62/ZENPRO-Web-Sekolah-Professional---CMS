import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addBlockToList,
  createHistoryState,
  deleteBlockFromList,
  duplicateBlockInList,
  pushHistoryState,
  redoHistoryState,
  reorderBlockInList,
  toggleBlockVisibilityInList,
  undoHistoryState,
  updateBlockPropsInList,
} from './builderHistory';
import {
  BLOCK_CATALOG,
  BLOCK_TYPE_VALUES,
  builderBlockSchema,
  createDefaultProps,
  extractYouTubeVideoId,
  instantiateTemplateBlocks,
  isSafeUrl,
  PAGE_TEMPLATES,
  pickLocalizedText,
  type BuilderBlock,
} from './builderSchema';

test('all 24 Visual Builder block types have valid default props matching Zod schema', () => {
  assert.equal(BLOCK_TYPE_VALUES.length, 24);
  assert.equal(BLOCK_CATALOG.length, 24);

  for (const blockType of BLOCK_TYPE_VALUES) {
    const candidate = {
      id: `test-${blockType}`,
      blockType,
      isVisible: true,
      props: createDefaultProps(blockType),
    };
    const parsed = builderBlockSchema.safeParse(candidate);
    assert.equal(
      parsed.success,
      true,
      `Default props failed validation for ${blockType}: ${
        parsed.success ? '' : parsed.error.issues.map((i) => i.message).join('; ')
      }`
    );
  }
});

test('URL sanitizer blocks javascript:, data:, and protocol-relative URLs while allowing safe URLs', () => {
  assert.equal(isSafeUrl('/id/p/profil'), true);
  assert.equal(isSafeUrl('#kontak'), true);
  assert.equal(isSafeUrl('https://smkalihsankrian.sch.id'), true);
  assert.equal(isSafeUrl('http://localhost:3000/id/'), true);

  assert.equal(isSafeUrl('javascript:alert(1)'), false);
  assert.equal(isSafeUrl('JAVASCRIPT:void(0)'), false);
  assert.equal(isSafeUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeUrl('//evil.example.com/phish'), false);

  const maliciousHero = {
    id: 'bad-hero',
    blockType: 'hero_banner',
    isVisible: true,
    props: {
      ...createDefaultProps('hero_banner'),
      primaryCtaUrl: 'javascript:alert(document.cookie)',
    },
  };
  assert.equal(builderBlockSchema.safeParse(maliciousHero).success, false);
});

test('YouTube URL parser extracts valid 11-character video IDs and rejects arbitrary domains', () => {
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/embed/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://evil.example.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(extractYouTubeVideoId('javascript:alert(1)'), null);
});

test('pickLocalizedText falls back to Indonesian when English is blank', () => {
  assert.equal(pickLocalizedText({ id: 'Halo Sekolah', en: '' }, 'en'), 'Halo Sekolah');
  assert.equal(pickLocalizedText({ id: 'Halo Sekolah', en: 'Hello School' }, 'en'), 'Hello School');
  assert.equal(pickLocalizedText({ id: 'Halo Sekolah', en: 'Hello School' }, 'id'), 'Halo Sekolah');
});

test('page templates instantiate valid block lists and builderHistory handles Undo/Redo & mutations', () => {
  assert.ok(PAGE_TEMPLATES.length >= 4);
  let seq = 0;
  const initial = instantiateTemplateBlocks('SCHOOL_HOMEPAGE', () => `blk-${++seq}`);
  assert.ok(initial.length >= 5);

  let history = createHistoryState<BuilderBlock[]>(initial);
  const added = addBlockToList(history.present, 'button', 'blk-custom');
  history = pushHistoryState(history, added);
  assert.equal(history.present.length, initial.length + 1);

  const dup = duplicateBlockInList(history.present, 'blk-custom', 'blk-custom-copy');
  history = pushHistoryState(history, dup);
  assert.equal(history.present.length, initial.length + 2);

  const reordered = reorderBlockInList(history.present, history.present.length - 1, 0);
  assert.equal(reordered[0].id, 'blk-custom-copy');

  const toggled = toggleBlockVisibilityInList(reordered, 'blk-custom-copy');
  assert.equal(toggled[0].isVisible, false);

  const updated = updateBlockPropsInList(toggled, 'blk-custom-copy', {
    ...createDefaultProps('button'),
    variant: 'outline',
  });
  assert.equal(updated[0].props.variant, 'outline');

  const removed = deleteBlockFromList(updated, 'blk-custom-copy');
  assert.equal(removed.length, initial.length + 1);

  // Undo & Redo
  history = undoHistoryState(history);
  assert.equal(history.present.length, initial.length + 1);
  history = undoHistoryState(history);
  assert.equal(history.present.length, initial.length);
  history = redoHistoryState(history);
  assert.equal(history.present.length, initial.length + 1);
});
