import { describe, expect, it } from 'vitest';
import { readPreview } from './debug.js';

describe('readPreview', () => {
  it('디버그일 때만 알려진 미리보기 값을 돌려준다', () => {
    expect(readPreview('?preview=left', true)).toBe('left');
    expect(readPreview('?preview=released', true)).toBe('released');
    expect(readPreview('?preview=senior', true)).toBe('senior');
    expect(readPreview('?preview=sound', true)).toBe('sound');
    expect(readPreview('?preview=boss', true)).toBeNull();
    expect(readPreview('', true)).toBeNull();
    expect(readPreview('?preview=left', false)).toBeNull();
    expect(readPreview('?preview=sound', false)).toBeNull();
  });
});
