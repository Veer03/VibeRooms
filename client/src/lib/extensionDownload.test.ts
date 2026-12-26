import { describe, expect, it } from 'vitest';
import { EXTENSION_ZIP_FILENAME, extensionZipHref, publicHttpsUrl } from './extensionDownload';

describe('extensionDownload', () => {
  it('only accepts secure public distribution links', () => {
    expect(publicHttpsUrl('https://example.com/extension.zip')).toBe(
      'https://example.com/extension.zip',
    );
    expect(publicHttpsUrl('http://example.com/extension.zip')).toBeUndefined();
    expect(publicHttpsUrl('javascript:alert(1)')).toBeUndefined();
    expect(publicHttpsUrl(undefined)).toBeUndefined();
  });

  it('falls back to the bundled ZIP when there is no valid HTTPS override', () => {
    expect(EXTENSION_ZIP_FILENAME).toBe('viberooms-netflix-sync.zip');
    expect(extensionZipHref(undefined)).toBe('/viberooms-netflix-sync.zip');
    expect(extensionZipHref('   ')).toBe('/viberooms-netflix-sync.zip');
    expect(extensionZipHref('http://example.com/extension.zip')).toBe(
      '/viberooms-netflix-sync.zip',
    );
    expect(extensionZipHref('https://example.com/extension.zip')).toBe(
      'https://example.com/extension.zip',
    );
  });
});
