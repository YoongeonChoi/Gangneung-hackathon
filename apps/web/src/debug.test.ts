import { describe, expect, it } from 'vitest';
import { readEndingPreview } from './debug.js';

describe('readEndingPreview', () => {
  it('디버그일 때만 알려진 미리보기 값을 돌려준다', () => {
    expect(readEndingPreview('?preview=left', true)).toBe('left');
    expect(readEndingPreview('?preview=released', true)).toBe('released');
    expect(readEndingPreview('?preview=senior', true)).toBe('senior');
    expect(readEndingPreview('?preview=boss', true)).toBeNull();
    expect(readEndingPreview('', true)).toBeNull();
    expect(readEndingPreview('?preview=left', false)).toBeNull();
  });
});
